"""Fund prices: read the newest closes from IEX's free file of the day and store them (docs/rebuild/DECISIONS.md D8).

1. GET /internal/data/fund-closes -> {enabled, closes}. Switched off (api secret IEX_FUNDS=off): nothing is downloaded.
2. For each of the last two trading days that is not stored yet: read the day's file from IEX (iex_hist.py), about
   10 GB and two to five minutes, and keep the last trade of each fund.
3. POST /internal/data/fund-closes/ingest {market_date, closes}.

IEX publishes a day's file the next morning, usually before 07:30 UTC. The workflow therefore runs a few times; a run
that finds everything stored, or no file yet, ends at once. A file that is still missing a trading day later is a
failure, so that somebody hears about it.
"""

from __future__ import annotations

import sys
from datetime import date, datetime
from typing import Callable, Mapping

from api_client import ApiClient
from fund_tape import FUND_SYMBOLS, READ_ROUTE, trading_day_before
from iex_hist import Close, HistFile, IexFileError, read_closes, tops_file
from joblog import log
from market_time import last_closed_trading_day
from script_main import EXIT_FAILED, EXIT_OK, run
from source_common import fixture_mode

INGEST_ROUTE = "/internal/data/fund-closes/ingest"
# Fewer funds than this in a day's file means that it was not read right.
MIN_FUNDS = 14

FindFile = Callable[[date], "HistFile | None"]
ReadCloses = Callable[[HistFile, "tuple[str, ...]"], "list[Close]"]


def main(
    client: ApiClient | None = None,
    now: datetime | None = None,
    env: Mapping[str, str] | None = None,
    find_file: FindFile = tops_file,
    read: ReadCloses = read_closes,
) -> int:
    if fixture_mode(env):
        log("INFO", "Test mode: no fund prices are read")
        return EXIT_OK
    api = client or ApiClient.from_env(env)
    newest = last_closed_trading_day(now)
    answer = api.get(READ_ROUTE).body
    if answer.get("enabled") is not True:
        log("INFO", "Fund prices are switched off")
        return EXIT_OK
    stored = {row.get("market_date") for row in answer.get("closes", []) if isinstance(row, dict)}

    code = EXIT_OK
    for day in (trading_day_before(newest), newest):
        if day.isoformat() in stored:
            log("INFO", "Fund closes already stored", market_date=day.isoformat())
            continue
        file = find_file(day)
        if file is None:
            late = day != newest
            log("ERROR" if late else "INFO", "IEX has not published the file yet", market_date=day.isoformat())
            code = EXIT_FAILED if late else code
            continue
        closes = read(file, FUND_SYMBOLS)
        if len(closes) < MIN_FUNDS:
            raise IexFileError("too few funds in the file")
        api.start_step()  # reading the file took minutes, which must not count against this call
        api.post(INGEST_ROUTE, {
            "market_date": day.isoformat(),
            "closes": [{"symbol": c.symbol, "close": c.price, "traded_at": c.traded_at} for c in closes],
        })
        log("INFO", "Fund closes sent", market_date=day.isoformat(), funds=len(closes),
            megabytes=file.size // 1_000_000)
    return code


if __name__ == "__main__":
    sys.exit(run("iex", main))
