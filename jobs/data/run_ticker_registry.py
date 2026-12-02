"""Fill app.ticker_registry (the companies people can search and follow) from the SEC's public company list.

Reads https://www.sec.gov/files/company_tickers_exchange.json (free, no key) and keeps the NYSE and NASDAQ
rows. Symbols are sent as the SEC writes them (BRK-B); the api stores class shares with a dot (BRK.B), keeps
the SEC spelling in raw_payload and resolves both spellings. Rows go to POST /internal/tickers/registry/ingest in batches of BATCH_SIZE, all with
the same synced_at; then POST /internal/tickers/registry/finalize marks the rows that left the list as
delisted. The api refuses to delist anything when fewer rows arrived than were sent, and this script sends
nothing when the list has fewer than MIN_ROWS rows, so a broken download never empties the registry.
Running it twice is safe. It never starts a report build or any paid work.

Runs weekly as part of the official-source step (jobs/data/run_official_refresh.py). By hand:

    THESIS_API_URL=... THESIS_INTERNAL_TOKEN=... SEC_USER_AGENT="<app name> <contact>" \\
        python jobs/data/run_ticker_registry.py
    python jobs/data/run_ticker_registry.py --dry-run          # download and count only, no api call
    python jobs/data/run_ticker_registry.py --file list.json   # use a saved copy of the SEC file

The SEC asks automated clients for a User-Agent with an app name and a contact: SEC_USER_AGENT, else an app name
with a placeholder contact (DEFAULT_USER_AGENT). A 403 from the SEC means it refused that User-Agent. The list
is always read live: DATA_OPENBB_FIXTURE_MODE does not apply (tests pass the payload in).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Mapping
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from api_client import ApiClient
from joblog import log
from script_main import run
from source_common import ProviderIntegrationError

SEC_LIST_URL = "https://www.sec.gov/files/company_tickers_exchange.json"
INGEST_ROUTE = "/internal/tickers/registry/ingest"
FINALIZE_ROUTE = "/internal/tickers/registry/finalize"
# The SEC refuses (403) automated requests without a contact in the User-Agent. Same fallback style as official.py:
# an app name plus a placeholder contact. Set SEC_USER_AGENT (repo secret or variable) to the real one.
DEFAULT_USER_AGENT = "Thesis ticker-registry contact@example.com"
BATCH_SIZE = 1000
# The api refuses to delist below the same floor (MIN_REGISTRY_ROWS in ticker_registry.ts).
MIN_ROWS = 1000
EXCHANGES = {"NASDAQ": "NASDAQ", "NYSE": "NYSE"}
SYMBOL_RE = re.compile(r"^[A-Z][A-Z.]{0,11}$")
MAX_COMPANY_NAME = 200

FetchList = Callable[[Mapping[str, str]], dict[str, Any]]


def registry_symbol(value: str) -> str:
    """BRK-B and brk.b both become BRK.B, the registry spelling."""
    return str(value).strip().upper().replace("-", ".")


def user_agent(env: Mapping[str, str] | None = None) -> str:
    values = os.environ if env is None else env
    return str(values.get("SEC_USER_AGENT", "")).strip() or DEFAULT_USER_AGENT


def parse_sec_list(payload: Mapping[str, Any]) -> tuple[list[dict[str, Any]], int]:
    """The NYSE/NASDAQ rows of the SEC list, one per symbol (the first wins), and how many rows were skipped."""
    fields = payload.get("fields")
    data = payload.get("data")
    if not isinstance(fields, list) or not isinstance(data, list):
        raise ProviderIntegrationError("sec", error_code="INVALID_PAYLOAD", message="SEC list has no fields/data.")
    try:
        index = {name: fields.index(name) for name in ("cik", "name", "ticker", "exchange")}
    except ValueError as error:
        raise ProviderIntegrationError("sec", error_code="INVALID_PAYLOAD", message="SEC list field missing.") from error

    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    skipped = 0
    for item in data:
        if not isinstance(item, list) or len(item) < len(fields):
            skipped += 1
            continue
        exchange = EXCHANGES.get(str(item[index["exchange"]] or "").strip().upper())
        source_symbol = str(item[index["ticker"]] or "").strip().upper()
        symbol = registry_symbol(source_symbol)
        name = str(item[index["name"]] or "").strip()
        cik = item[index["cik"]]
        if not exchange or not SYMBOL_RE.match(symbol) or not name or len(name) > MAX_COMPANY_NAME or symbol in seen:
            skipped += 1
            continue
        seen.add(symbol)
        # One row per registry symbol: BRK-B and BRK.B would be the same row.
        row: dict[str, Any] = {"symbol": source_symbol, "company_name": name, "exchange": exchange}
        if isinstance(cik, int) and not isinstance(cik, bool) and cik > 0:
            row["cik"] = cik
        rows.append(row)
    return rows, skipped


def fetch_sec_list(env: Mapping[str, str], *, attempts: int = 3, sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    request = Request(SEC_LIST_URL, headers={"User-Agent": user_agent(env), "Accept": "application/json"})
    last: Exception | None = None
    for attempt in range(attempts):
        try:
            with urlopen(request, timeout=30) as response:  # noqa: S310 - fixed SEC host
                payload = json.loads(response.read().decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("SEC list is not a JSON object")
            return payload
        except HTTPError as error:
            last = error
            if error.code not in {429, 500, 502, 503, 504}:
                break
        except (URLError, TimeoutError, OSError, ValueError) as error:
            last = error
        if attempt + 1 < attempts:
            sleep(2.0 * (attempt + 1))
    status = getattr(last, "code", None)
    if status == 403:
        log("WARN", "SEC refused the User-Agent; set SEC_USER_AGENT to '<app name> <contact>'", status=status)
    log("WARN", "SEC company list unavailable", error_type=type(last).__name__, status=status)
    raise ProviderIntegrationError("sec", error_code="PROVIDER_OUTAGE", message="SEC company list unavailable.")


def sync(
    client: ApiClient,
    payload: Mapping[str, Any],
    *,
    now: datetime | None = None,
    batch_size: int = BATCH_SIZE,
    min_rows: int = MIN_ROWS,
) -> dict[str, int]:
    rows, skipped = parse_sec_list(payload)
    if len(rows) < min_rows:
        raise ProviderIntegrationError(
            "sec", error_code="LIST_TOO_SHORT", message=f"SEC list has {len(rows)} NYSE/NASDAQ rows; expected {min_rows}+."
        )
    synced_at = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).isoformat(timespec="milliseconds")
    synced_at = synced_at.replace("+00:00", "Z")
    upserted = 0
    for start in range(0, len(rows), batch_size):
        response = client.post(INGEST_ROUTE, {"synced_at": synced_at, "rows": rows[start:start + batch_size]})
        value = response.body.get("upserted")
        upserted += value if isinstance(value, int) else 0
    response = client.post(FINALIZE_ROUTE, {"synced_at": synced_at, "expected_count": len(rows)})
    delisted = response.body.get("delisted")
    result = {
        "rows": len(rows),
        "skipped": skipped,
        "upserted": upserted,
        "delisted": delisted if isinstance(delisted, int) else 0,
    }
    log("INFO", "Ticker registry synced", **result)
    return result


def main(
    argv: list[str] | None = None,
    env: Mapping[str, str] | None = None,
    client: ApiClient | None = None,
    fetch: FetchList | None = None,
) -> int:
    parser = argparse.ArgumentParser(description="Load the SEC company list into the ticker registry.")
    parser.add_argument("--dry-run", action="store_true", help="download and count only; no api call")
    parser.add_argument("--file", help="read a saved copy of company_tickers_exchange.json instead of downloading")
    args = parser.parse_args([] if argv is None else argv)
    values = os.environ if env is None else env

    if args.file:
        payload = json.loads(Path(args.file).read_text(encoding="utf-8"))
    else:
        payload = (fetch or fetch_sec_list)(values)
    if args.dry_run:
        rows, skipped = parse_sec_list(payload)
        log("INFO", "Ticker registry dry run", rows=len(rows), skipped=skipped)
        return 0
    sync(client or ApiClient.from_env(env), payload)
    return 0


def run_registry_sync(argv: list[str] | None = None) -> int:
    return run("ticker-registry", lambda: main(argv))


if __name__ == "__main__":
    sys.exit(run_registry_sync(sys.argv[1:]))
