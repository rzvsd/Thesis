"""New-filing alerts and key numbers for followed companies (docs/rebuild/DECISIONS.md D8).

The api reads the SEC itself (POST /internal/filings/sweep) and tells followers about new filings. It works through
the followed companies in small batches, so this calls it until nothing is left. Runs with the news job, also in
fixture mode: the SEC is official, free and needs no key, and no test data is involved.
"""

from __future__ import annotations

from typing import Mapping

from api_client import ApiClient
from joblog import log
from script_main import EXIT_FAILED, EXIT_OK

ROUTE = "/internal/filings/sweep"
# At most 40 companies or 30 seconds a call. What is left goes first in the next run.
MAX_CALLS = 6
# No new call after this long: the news fetch shares the workflow step's five minutes.
SWEEP_SECONDS = 60.0
CALL_BUDGET_SECONDS = 60.0


def _count(body: Mapping[str, object], key: str) -> int:
    value = body.get(key)
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def main(client: ApiClient | None = None, env: Mapping[str, str] | None = None) -> int:
    api = client or ApiClient.from_env(env)
    companies = unavailable = alerts = calls = 0
    more = True
    started = api.clock()
    while more and calls < MAX_CALLS and api.clock() - started < SWEEP_SECONDS:
        api.start_step(CALL_BUDGET_SECONDS)
        body = api.post(ROUTE, {}).body
        calls += 1
        companies += _count(body, "companies")
        unavailable += _count(body, "unavailable")
        alerts += _count(body, "alerts")
        more = body.get("more") is True
    log("WARN" if unavailable else "INFO", "Company filings swept", companies=companies, unavailable=unavailable,
        alerts=alerts, calls=calls, more=more)
    if unavailable and not companies:
        log("ERROR", "No company could be read from the SEC")
        return EXIT_FAILED
    return EXIT_OK
