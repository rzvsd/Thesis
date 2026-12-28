"""official_live.py and the live payloads built from it, with canned Treasury and BLS answers."""

from __future__ import annotations

import io
import json
from email.message import Message
from urllib.error import HTTPError

import pytest

import official_live
from market_tape import live_market_tape, market_tape_response
from official import official_macro_response
from official_live import (
    DOLLAR_URL,
    consumer_prices,
    dollar_index,
    dollar_over_a_year,
    official_readings,
    rise_from_low,
    stress_index,
    treasury_yields,
    unemployment,
)

LIVE_ENV = {"DATA_OPENBB_FIXTURE_MODE": "false"}


def yields_xml(rows: list[tuple[str, str, str]]) -> str:
    entries = "".join(
        f"""<entry><content type="application/xml"><m:properties>
        <d:NEW_DATE m:type="Edm.DateTime">{day}T00:00:00</d:NEW_DATE>
        <d:BC_2YEAR m:type="Edm.Double">{two}</d:BC_2YEAR><d:BC_10YEAR m:type="Edm.Double">{ten}</d:BC_10YEAR>
        </m:properties></content></entry>"""
        for day, two, ten in rows
    )
    return (
        '<?xml version="1.0" encoding="utf-8" standalone="yes"?><feed xmlns="http://www.w3.org/2005/Atom" '
        'xmlns:d="http://schemas.microsoft.com/ado/2007/08/dataservices" '
        f'xmlns:m="http://schemas.microsoft.com/ado/2007/08/dataservices/metadata">{entries}</feed>'
    )


def bls(rows: list[tuple[str, str, str]], status: str = "REQUEST_SUCCEEDED") -> str:
    data = [{"year": y, "period": p, "value": v} for y, p, v in rows]
    return json.dumps({"status": status, "Results": {"series": [{"data": data}]}})


CPI = [("2026", "M11", "330.0"), ("2026", "M10", "329.0"), ("2025", "M13", "322.0"), ("2025", "M11", "-"), ("2025", "M10", "320.0")]
JOBS = [("2026", "M11", "4.4"), ("2026", "M10", "4.3")]


# The first lines and columns as the OFR publishes them (December 2026).
FSI = """Date,OFR FSI,Credit,Equity valuation,Safe assets,Funding,Volatility,United States,Other advanced economies,Emerging markets
2000-01-03,2.14,0.54,-0.051,0.67,0.472,0.509,1.769,0.521,-0.15
2026-11-17,-1.755,-0.729,-0.316,-0.305,-0.171,-0.234,-0.848,-0.475,-0.432
2026-11-18,-2.015,-0.752,-0.344,-0.305,-0.173,-0.441,-0.995,-0.583,-0.437
2026-11-19,,,,,,,,,
2026-11-23,9,9,9,9,9,9,9,9,9
"""


def h10(rows: list[tuple[str, str]]) -> str:
    """The table of the Federal Reserve's H.10 page, with its spaces and holidays."""
    cells = "".join(
        f"""<tr>
<th id="r1" headers="a1">{day:>9} </th>
<td headers="a2 a1 r1">            {value}                                                  </td>
</tr>
"""
        for day, value in rows
    )
    return f"""<title>Federal Reserve Board - Foreign Exchange Rates</title>
<table class="pubtables" title="Nominal Broad Dollar Index - Daily Index       ">
<thead><th scope=col>Date</th><th scope=col>Rate</th></thead>
{cells}</table>"""


H10 = [("2-JAN-06", "101.4155"), ("9-NOV-26", "125.5730"), ("10-NOV-26", "126.1337"), ("11-NOV-26", "ND"),
       ("13-NOV-26", "125.7824"), ("23-NOV-26", "999.0")]


def fetch(url: str) -> str:
    if "financialresearch.gov" in url:
        return FSI
    if "federalreserve.gov" in url:
        return h10(H10)
    if "202611" in url:
        return yields_xml([("2026-11-19", "3.50", "4.10"), ("2026-11-20", "3.55", "4.08"), ("2026-11-23", "9", "9")])
    if "202610" in url:
        return yields_xml([("2026-10-30", "3.40", "4.00")])
    if "CUUR0000SA0" in url:
        return bls(CPI)
    if "LNS14000000" in url:
        return bls(JOBS)
    raise AssertionError(url)


def test_treasury_reads_the_newest_day_up_to_the_date() -> None:
    found = treasury_yields("2026-11-20", fetch)
    ten = found["TREASURY_DAILY_10Y"]
    assert (ten.value, ten.previous, ten.period) == (4.08, 4.10, "2026-11-20")
    assert found["TREASURY_DAILY_2Y"].value == 3.55
    # On the first of a month the day before comes from the month before; an old feed is not "the latest".
    assert treasury_yields("2026-11-01", fetch)["TREASURY_DAILY_10Y"].period == "2026-10-30"
    assert treasury_yields("2026-11-20", lambda _url: yields_xml([("2026-10-30", "3", "4")])) == {}


def test_consumer_prices_are_the_change_over_a_year() -> None:
    # November has no number a year earlier ("-"), so October is the newest that can be compared.
    reading = consumer_prices("2026-12-22", fetch)
    assert reading is not None
    assert (reading.value, reading.period, reading.unit) == (2.8, "2026-10", "percent_yoy")
    assert consumer_prices("2026-12-22", lambda _url: bls([("2026", "M10", "329.0")])) is None


def test_unemployment_ignores_months_after_the_date() -> None:
    newest, earlier = unemployment("2026-12-22", fetch), unemployment("2026-10-31", fetch)
    rate = newest["BLS_UNEMPLOYMENT_RATE"]
    assert (rate.value, rate.period, earlier["BLS_UNEMPLOYMENT_RATE"].value) == (4.4, "2026-11", 4.3)
    assert newest["UNEMPLOYMENT_RISE"].value == 0.1
    assert set(earlier) == {"BLS_UNEMPLOYMENT_RATE"}  # one month: nothing to compare it with


def test_unemployment_rise_looks_at_twelve_months_and_no_further() -> None:
    months = {"2025-10": 3.0, "2025-11": 3.9, "2026-05": 4.2, "2026-10": 4.3, "2026-11": 4.4}
    assert rise_from_low(months) == 0.5
    assert rise_from_low({"2026-10": 4.3, "2026-11": 4.1}) == -0.2
    assert rise_from_low({"2026-11": 4.1}) is None


def test_dollar_over_a_year_compares_the_same_day() -> None:
    page = h10([("7-NOV-25", "120.0000"), ("10-NOV-25", "ND"), ("13-NOV-25", "999.0"), ("10-NOV-26", "126.0000")])
    reading = dollar_over_a_year("2026-11-20", lambda _url: page)
    assert reading is not None
    assert (reading.value, reading.period, reading.unit) == (5.0, "2026-11-10", "percent_yoy")
    assert dollar_over_a_year("2026-11-20", fetch) is None  # no day a year earlier on the page


def test_one_source_failing_does_not_cost_the_others() -> None:
    def flaky(url: str) -> str:
        if "treasury" in url:
            raise OSError("down")
        return bls([], status="REQUEST_NOT_PROCESSED") if "CUUR" in url else fetch(url)

    assert set(official_readings("2026-11-20", flaky)) == {"BLS_UNEMPLOYMENT_RATE", "UNEMPLOYMENT_RISE", "MARKET_STRESS"}


def test_live_macro_is_real_or_missing_never_the_test_numbers() -> None:
    macro = official_macro_response(as_of="2026-11-20", env=LIVE_ENV, fetch=fetch)["data"]
    values = {item["registry_id"]: item["value"] for item in macro["observations"]}
    assert values == {
        "TREASURY_DAILY_10Y": 4.08,
        "TREASURY_DAILY_2Y": 3.55,
        "BLS_CPI_U_ALL_ITEMS": 2.8,
        "BLS_UNEMPLOYMENT_RATE": 4.4,
        "UNEMPLOYMENT_RISE": 0.1,
        "MARKET_STRESS": -2.015,
        "DOLLAR_OVER_A_YEAR": None,
    }
    assert all(event["metadata"]["fixture"] is False for event in macro["canonical_events"])
    # Nothing was published for a number that is missing.
    assert {event["subject_id"] for event in macro["canonical_events"]} == {k for k, v in values.items() if v is not None}

    def down(_url: str) -> str:
        raise OSError("down")

    dark = official_macro_response(as_of="2026-11-20", env=LIVE_ENV, fetch=down)["data"]
    assert [item["value"] for item in dark["observations"]] == [None] * 7


def test_stress_index_is_the_newest_day_up_to_the_date() -> None:
    reading = stress_index("2026-11-20", fetch)
    assert reading is not None
    assert (reading.value, reading.previous, reading.period) == (-2.015, -1.755, "2026-11-18")
    # Too old to be "the latest", and a file with other columns is not guessed at.
    assert stress_index("2026-10-20", fetch) is None
    assert stress_index("2026-11-20", lambda _url: "Date,Other\n2026-11-18,1") is None


def test_dollar_index_skips_holidays_and_later_days() -> None:
    reading = dollar_index("2026-11-20", fetch)
    assert reading is not None
    assert (reading.value, reading.previous, reading.period) == (125.7824, 126.1337, "2026-11-13")
    assert dollar_index("2026-12-10", lambda _url: h10(H10[:-1])) is None
    with pytest.raises(ValueError):
        dollar_index("2026-11-20", lambda _url: "<html>Page not found</html>")


def test_live_tape_names_what_has_no_licence() -> None:
    tape = market_tape_response(as_of="2026-11-20", env=LIVE_ENV, fetch_text=fetch)["data"]
    assert tape["indices"] == [] and tape["coverage_state"] == "full"
    assert [(m["instrument_id"], m["value"], m["direction"]) for m in tape["cross_asset"]] == [
        ("DGS10", 4.08, "down"),
        ("DGS2", 3.55, "up"),
        ("DTWEXBGS", 125.7824, "down"),
        ("OFRFSI", -2.015, "down"),
    ]
    assert [m["retrieval"]["source"]["source_family"] for m in tape["cross_asset"]] == [
        "treasury", "treasury", "federal_reserve", "ofr",
    ]
    # A percent change of an index around zero means nothing, so it is not sent.
    assert "daily_change_pct" not in tape["cross_asset"][3]
    assert tape["cross_asset"][3]["daily_change"] == -0.26
    assert tape["summary"] == (
        "The 10-year US government yield is 4.08%, down 0.02 points; the 2-year is 3.55%, up 0.05 points. "
        "The dollar fell 0.3% on 13 November against the currencies the US trades with most. "
        "Stress in financial markets was lower than normal on 18 November: "
        "the index is -2.02, after -1.75 the day before, and 0 is normal."
    )
    assert tape["omissions"][0]["reason_text"].startswith("Share indices, sectors, the VIX")
    left_out = {entry.get("instrument_id") for entry in tape["omissions"]}
    assert {"SP500", "DJIA", "NASDAQCOM", "VIXCLS", "BAMLH0A0HYM2"} <= left_out
    assert "DTWEXBGS" not in left_out
    assert "fred" not in json.dumps(tape).lower()


def test_live_tape_survives_a_dead_source() -> None:
    tape = live_market_tape(as_of="2026-11-20", fetch_text=lambda _url: "not xml")
    assert tape["cross_asset"] == [] and tape["coverage_state"] == "limited"
    missing = {"dgs10-missing", "dgs2-missing", "dtwexbgs-missing", "ofrfsi-missing"}
    assert missing <= {entry["omission_id"] for entry in tape["omissions"]}

    def only_the_stress_index(url: str) -> str:
        if "financialresearch.gov" in url:
            return FSI
        raise OSError("down")

    alone = live_market_tape(as_of="2026-11-20", fetch_text=only_the_stress_index)
    assert [m["instrument_id"] for m in alone["cross_asset"]] == ["OFRFSI"]
    assert alone["coverage_state"] == "partial"
    assert alone["summary"].startswith("Stress in financial markets was lower than normal")


@pytest.mark.parametrize(("status", "tries"), [(503, 2), (403, 1)])
def test_a_busy_site_gets_one_more_try_and_a_refusal_none(monkeypatch, status: int, tries: int) -> None:
    calls: list[str] = []

    def answer(request, timeout):
        calls.append(request.full_url)
        if len(calls) == 1:
            raise HTTPError(request.full_url, status, "no", Message(), None)
        return io.BytesIO(b"page")

    monkeypatch.setattr(official_live, "urlopen", answer)
    monkeypatch.setattr(official_live.time, "sleep", lambda _seconds: None)
    if tries == 2:
        assert official_live.fetch_text(DOLLAR_URL) == "page"
    else:
        with pytest.raises(HTTPError):
            official_live.fetch_text(DOLLAR_URL)
    assert calls == [DOLLAR_URL] * tries


def test_the_request_asks_for_every_kind_of_file_read_here(monkeypatch) -> None:
    """The Fed's web page answers 406 to a request that names only XML and JSON."""
    asked: list[str] = []

    def answer(request, timeout):
        asked.append(request.get_header("Accept"))
        return io.BytesIO(b"page")

    monkeypatch.setattr(official_live, "urlopen", answer)
    official_live.fetch_text(DOLLAR_URL)
    assert set(asked[0].split(",")) == {"application/xml", "application/json", "text/csv", "text/html"}
