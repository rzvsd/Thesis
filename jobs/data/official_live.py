"""Live official macro numbers from sources that are free to show and need no key (docs/rebuild/DECISIONS.md D8).

- U.S. Treasury: daily par yield curve, 2 and 10 year, as an XML feed per month.
- BLS public API v1: consumer prices (shown as the change over 12 months) and the unemployment rate.

A number that cannot be read is None and the caller reports it as missing. Nothing is ever made up. Real GDP (BEA)
and the oil price (EIA) need a free key each, so they are missing until the owner adds one.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Callable, Iterable
from urllib.request import Request, urlopen
from xml.etree import ElementTree

from joblog import log

FetchText = Callable[[str], str]

TREASURY_URL = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml"
    "?data=daily_treasury_yield_curve&field_tdr_date_value_month={month}"
)
BLS_URL = "https://api.bls.gov/publicAPI/v1/timeseries/data/{series}"
CPI_SERIES = "CUUR0000SA0"
UNEMPLOYMENT_SERIES = "LNS14000000"
TREASURY_FIELDS = {"TREASURY_DAILY_2Y": "BC_2YEAR", "TREASURY_DAILY_10Y": "BC_10YEAR"}
MAX_BYTES = 5_000_000
# An older yield than this is not "the latest": the feed moved or stopped.
MAX_YIELD_AGE_DAYS = 10


@dataclass(frozen=True)
class Reading:
    value: float
    period: str
    unit: str
    # The reading before it (yields only), for the change on the day.
    previous: float | None = None


def fetch_text(url: str) -> str:
    request = Request(url, headers={"user-agent": "Thesis data job", "accept": "application/xml,application/json"})
    with urlopen(request, timeout=20) as response:  # noqa: S310 - fixed https government URLs
        return response.read(MAX_BYTES).decode("utf-8", errors="replace")


def _months(as_of: date) -> Iterable[str]:
    """The month of `as_of` and the one before it: on the 1st the current month has at most one day."""
    yield as_of.strftime("%Y%m")
    yield (as_of.replace(day=1) - timedelta(days=1)).strftime("%Y%m")


def _yield_days(xml: str) -> list[dict[str, str]]:
    days = []
    for element in ElementTree.fromstring(xml).iter():
        if element.tag.rsplit("}", 1)[-1] == "properties":
            days.append({child.tag.rsplit("}", 1)[-1]: (child.text or "").strip() for child in element})
    return days


def treasury_yields(as_of: str, fetch: FetchText = fetch_text) -> dict[str, Reading]:
    """The newest yields on or before `as_of`, keyed by registry id."""
    day = date.fromisoformat(as_of)
    rows: dict[str, dict[str, str]] = {}
    for month in _months(day):
        for row in _yield_days(fetch(TREASURY_URL.format(month=month))):
            when = row.get("NEW_DATE", "")[:10]
            if len(when) == 10 and when <= as_of:
                rows[when] = row
    oldest = (day - timedelta(days=MAX_YIELD_AGE_DAYS)).isoformat()
    out: dict[str, Reading] = {}
    for registry_id, field in TREASURY_FIELDS.items():
        points = []
        for when in sorted(rows, reverse=True):
            try:
                points.append((when, float(rows[when].get(field, ""))))
            except ValueError:
                continue
        if points and points[0][0] >= oldest:
            previous = points[1][1] if len(points) > 1 else None
            out[registry_id] = Reading(points[0][1], points[0][0], "percent", previous)
    return out


def _bls_months(series: str, as_of: str, fetch: FetchText) -> dict[str, float]:
    payload: Any = json.loads(fetch(BLS_URL.format(series=series)))
    if payload.get("status") != "REQUEST_SUCCEEDED":
        raise ValueError("BLS refused the request")
    out: dict[str, float] = {}
    for row in payload["Results"]["series"][0]["data"]:
        month = str(row.get("period", ""))
        # M13 is the yearly average. A month without a number (a skipped survey) reads "-".
        if not month.startswith("M") or month == "M13":
            continue
        key = f"{row['year']}-{month[1:]}"
        try:
            value = float(row["value"])
        except ValueError:
            continue
        if key <= as_of[:7]:
            out[key] = value
    return out


def consumer_prices(as_of: str, fetch: FetchText = fetch_text) -> Reading | None:
    """Consumer prices against the same month a year earlier, in percent, as the BLS itself reports it."""
    months = _bls_months(CPI_SERIES, as_of, fetch)
    for key in sorted(months, reverse=True):
        year_ago = months.get(f"{int(key[:4]) - 1}{key[4:]}")
        if year_ago:
            return Reading(round((months[key] / year_ago - 1) * 100, 1), key, "percent_yoy")
    return None


def unemployment(as_of: str, fetch: FetchText = fetch_text) -> Reading | None:
    months = _bls_months(UNEMPLOYMENT_SERIES, as_of, fetch)
    if not months:
        return None
    newest = max(months)
    return Reading(months[newest], newest, "percent")


def official_readings(as_of: str, fetch: FetchText = fetch_text) -> dict[str, Reading]:
    """Every number that could be read. One source failing does not cost the others."""
    out: dict[str, Reading] = {}

    def attempt(name: str, read: Callable[[], None]) -> None:
        try:
            read()
        except Exception as error:  # network, format or refusal: the number is missing, the job goes on
            log("WARN", "Official source unavailable", source=name, error_type=type(error).__name__)

    def keep(registry_id: str, reading: Reading | None) -> None:
        if reading is not None:
            out[registry_id] = reading

    attempt("treasury", lambda: out.update(treasury_yields(as_of, fetch)))
    attempt("bls_cpi", lambda: keep("BLS_CPI_U_ALL_ITEMS", consumer_prices(as_of, fetch)))
    attempt("bls_unemployment", lambda: keep("BLS_UNEMPLOYMENT_RATE", unemployment(as_of, fetch)))
    return out
