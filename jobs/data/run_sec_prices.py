"""Share prices, one a month for ten years, from the SEC's "fails to deliver" files (rules in sec_prices.py).

1. GET /internal/data/month-prices -> {enabled, file, companies: [{symbol, cik}]}. Switched off (api secret
   SEC_PRICES=off), or nothing newer at the SEC than `file`: nothing is downloaded.
2. Read ten years of files (about 240, 300 MB) and the splits the companies reported. Everything is worked out again
   each time, so a mistake never stays and no security number has to be kept.
3. POST /internal/data/month-prices/ingest in batches.

Runs twice a month. SEC_USER_AGENT must hold an app name and a real contact address: the SEC asks for it.
`--dry-run` reads and works out, sends nothing and needs --companies FILE.
"""

from __future__ import annotations

import argparse
import io
import json
import os
import sys
import threading
import time
import zipfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, Mapping
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from api_client import ApiClient, ConfigError
from joblog import log
from script_main import EXIT_OK, run
from sec_prices import (
    LIST_URL, CompanyPrices, Rows, SplitEvidence, company_prices, file_links, file_symbols, read_rows,
)
from source_common import ProviderIntegrationError, fixture_mode

READ_ROUTE = "/internal/data/month-prices"
INGEST_ROUTE = "/internal/data/month-prices/ingest"
BATCH_SIZE = 250
# The server takes 1 MB at once.
BATCH_BYTES = 800_000
# Add one when the rules in sec_prices.py change: the next run then loads everything again, without a new SEC file.
RULES = 3
FILES = 242  # ten years and a month
# The newest files tell which security number each symbol has now.
CURRENT_FILES = 4
# Fewer companies than this from a full read means that it was not read right.
MIN_COMPANIES = 1000
MIN_SHARE_OF_FILES = 0.95
FRAMES = "https://data.sec.gov/api/xbrl/frames"
COUNTS = "dei/EntityCommonStockSharesOutstanding/shares"
NAMED = "us-gaap/StockholdersEquityNoteStockSplitConversionRatio1/pure"
MAX_BYTES = 60_000_000


def outage(message: str) -> ProviderIntegrationError:
    return ProviderIntegrationError("sec", error_code="PROVIDER_OUTAGE", message=message)


class Sec:
    """Downloads from sec.gov, at most eight requests a second (the SEC allows ten)."""

    def __init__(self, agent: str, gap: float = 0.125) -> None:
        self._agent, self._gap, self._next, self._lock = agent, gap, 0.0, threading.Lock()

    def _wait(self) -> None:
        with self._lock:
            now = time.monotonic()
            at = max(now, self._next)
            self._next = at + self._gap
        time.sleep(max(0.0, at - now))

    def get(self, url: str, attempts: int = 3) -> bytes | None:
        """None: it is not there (404)."""
        for attempt in range(attempts):
            self._wait()
            try:
                request = Request(url, headers={"User-Agent": self._agent})
                with urlopen(request, timeout=60) as response:  # noqa: S310 - fixed SEC hosts
                    return response.read(MAX_BYTES)
            except HTTPError as error:
                if error.code == 404:
                    return None
                if error.code not in {429, 500, 502, 503, 504}:
                    log("WARN", "SEC refused a download; is SEC_USER_AGENT right?", status=error.code)
                    raise outage("The SEC refused a download.") from error
            except (URLError, TimeoutError, OSError):
                pass
            time.sleep(2.0 * (attempt + 1))
        raise outage("The SEC did not answer.")


def user_agent(env: Mapping[str, str]) -> str:
    agent = str(env.get("SEC_USER_AGENT", "")).strip()
    if "@" not in agent:
        raise ConfigError("SEC_USER_AGENT must hold an app name and a contact address.")
    return agent


def stored_name(file: str) -> str:
    """The name the server keeps for a finished load: the newest file and the rules, such as 202611b.02."""
    return f"{file}.{RULES:02d}"


def _read(args: tuple[str, frozenset[str], frozenset[str]]) -> Rows:
    path, symbols, numbers = args
    with zipfile.ZipFile(path) as archive, archive.open(archive.namelist()[0]) as lines:
        return read_rows(io.BufferedReader(lines), symbols, numbers)  # type: ignore[type-var]


def read_files(paths: list[Path], symbols: frozenset[str]) -> Rows:
    with ProcessPoolExecutor() as pool:
        newest = Rows()
        for rows in pool.map(_read, [(str(p), symbols, frozenset()) for p in paths[-CURRENT_FILES:]]):
            newest.add(rows)
        numbers = frozenset(newest.by_number)
        out = Rows()
        for rows in pool.map(_read, [(str(p), symbols, numbers) for p in paths], chunksize=4):
            out.add(rows)
    # A symbol that is not in the newest files has no price now: its older rows may be another company's.
    for symbol in set(out.numbers) - set(newest.numbers):
        del out.numbers[symbol]
    return out


def download(sec: Sec, links: Mapping[str, str], folder: Path) -> list[Path]:
    def one(item: tuple[str, str]) -> Path | None:
        name, url = item
        path = folder / f"{name}.zip"
        if not path.exists():
            body = sec.get(url)
            if body is None or not zipfile.is_zipfile(io.BytesIO(body)):
                log("WARN", "An SEC price file is missing", file=name)
                return None
            path.write_bytes(body)
        return path

    with ThreadPoolExecutor(4) as pool:
        paths = [path for path in pool.map(one, links.items()) if path]
    if len(paths) < MIN_SHARE_OF_FILES * len(links) or not paths or paths[-1].stem != list(links)[-1]:
        raise outage("Too many SEC price files are missing.")
    return paths


def split_evidence(sec: Sec, first: str, last: str) -> SplitEvidence:
    """Every company's share count and named splits, by quarter, from the quarter of `first` (YYYYMM) to that of `last`."""
    index = [int(m[:4]) * 4 + (int(m[4:6]) - 1) // 3 for m in (first, last)]
    quarters = [(i // 4, i % 4 + 1) for i in range(index[0] - 1, index[1] + 1)]
    wanted = [(f"{y}Q{q}", COUNTS, f"CY{y}Q{q}I") for y, q in quarters]
    wanted += [(f"{y}Q{q}", NAMED, f"CY{y}Q{q}{kind}") for y, q in quarters for kind in ("", "I")]

    def rows(item: tuple[str, str, str]) -> list[dict[str, Any]]:
        body = sec.get(f"{FRAMES}/{item[1]}/{item[2]}.json")
        data = json.loads(body).get("data") if body else None
        return data if isinstance(data, list) else []

    out = SplitEvidence()
    with ThreadPoolExecutor(4) as pool:
        for (quarter, kind, _), found in zip(wanted, pool.map(rows, wanted)):
            (out.add_counts if kind == COUNTS else out.add_named)(quarter, found)
    return out


def work_out(sec: Sec, links: Mapping[str, str], companies: list[tuple[str, int]], folder: Path) -> list[CompanyPrices]:
    paths = download(sec, links, folder)
    log("INFO", "SEC price files read", files=len(paths))
    evidence = split_evidence(sec, paths[0].stem, paths[-1].stem)
    names = file_symbols(symbol for symbol, _ in companies)
    rows = read_files(paths, frozenset(names.values()))
    return [
        found for symbol, cik in companies
        if symbol in names and (found := company_prices(rows, symbol, names[symbol], cik, evidence))
    ]


def batches(rows: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    """The companies in parts that the server takes."""
    out: list[list[dict[str, Any]]] = []
    size = 0
    for row in rows:
        length = len(json.dumps(row)) + 2
        if not out or len(out[-1]) >= BATCH_SIZE or size + length > BATCH_BYTES:
            out.append([])
            size = 0
        out[-1].append(row)
        size += length
    return out


def main(argv: list[str] | None = None, env: Mapping[str, str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--companies", type=Path, help="with --dry-run: a JSON list of {symbol, cik}")
    parser.add_argument("--folder", type=Path, help="keep the downloads here")
    parser.add_argument("--out", type=Path, help="with --dry-run: write the result here")
    args = parser.parse_args(argv)
    values = os.environ if env is None else env
    api = None
    stored = None
    if args.dry_run:
        listed = json.loads(args.companies.read_text())
    else:
        if fixture_mode(values):
            log("INFO", "Test mode: no share prices are read")
            return EXIT_OK
        api = ApiClient.from_env(values)
        answer = api.get(READ_ROUTE).body
        if answer.get("enabled") is not True:
            log("INFO", "Share prices are switched off")
            return EXIT_OK
        listed, stored = answer.get("companies") or [], answer.get("file")
    companies = [(row["symbol"], int(row["cik"])) for row in listed]

    sec = Sec(user_agent(values))
    links = file_links((sec.get(LIST_URL) or b"").decode("utf-8", "replace"))
    if len(links) < FILES:
        raise outage("The SEC's list of price files could not be read.")
    links = dict(list(links.items())[-FILES:])
    newest = stored_name(list(links)[-1])
    if stored == newest:
        log("INFO", "Share prices are up to date", file=newest)
        return EXIT_OK

    with TemporaryDirectory() as temporary:
        found = work_out(sec, links, companies, args.folder or Path(temporary))
    log("INFO", "Share prices worked out", file=newest, companies=len(found), asked=len(companies))
    if len(found) < min(MIN_COMPANIES, len(companies) // 2):
        raise outage("Too few companies have a price.")
    rows = [{"symbol": c.symbol, "points": c.points, "splits": c.splits, "days": c.days} for c in found]
    if api is None:
        if args.out:
            args.out.write_text(json.dumps(rows))
        return EXIT_OK
    api.start_step()  # the downloads took minutes, which must not count against these calls
    parts = batches(rows)
    for i, part in enumerate(parts, 1):
        # The last batch says that the file is done; until then the next run starts again.
        api.post(INGEST_ROUTE, {"file": newest, "last": i == len(parts), "companies": part})
    log("INFO", "Share prices sent", file=newest, companies=len(rows))
    return EXIT_OK


if __name__ == "__main__":
    sys.exit(run("sec-prices", main))
