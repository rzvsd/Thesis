"""official_live.py and the live payloads built from it, with canned Treasury and BLS answers."""

from __future__ import annotations

import json

from market_tape import live_market_tape, market_tape_response
from official import official_macro_response
from official_live import consumer_prices, official_readings, treasury_yields, unemployment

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


def fetch(url: str) -> str:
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
    assert newest is not None and earlier is not None
    assert (newest.value, newest.period, earlier.value) == (4.4, "2026-11", 4.3)


def test_one_source_failing_does_not_cost_the_others() -> None:
    def flaky(url: str) -> str:
        if "treasury" in url:
            raise OSError("down")
        return bls([], status="REQUEST_NOT_PROCESSED") if "CUUR" in url else fetch(url)

    assert set(official_readings("2026-11-20", flaky)) == {"BLS_UNEMPLOYMENT_RATE"}


def test_live_macro_is_real_or_missing_never_the_test_numbers() -> None:
    macro = official_macro_response(as_of="2026-11-20", env=LIVE_ENV, fetch=fetch)["data"]
    values = {item["registry_id"]: item["value"] for item in macro["observations"]}
    assert values == {
        "TREASURY_DAILY_10Y": 4.08,
        "TREASURY_DAILY_2Y": 3.55,
        "BLS_CPI_U_ALL_ITEMS": 2.8,
        "BLS_UNEMPLOYMENT_RATE": 4.4,
        "BEA_REAL_GDP": None,
        "EIA_WTI_SPOT": None,
    }
    assert all(event["metadata"]["fixture"] is False for event in macro["canonical_events"])
    # Nothing was published for a number that is missing.
    assert {event["subject_id"] for event in macro["canonical_events"]} == {k for k, v in values.items() if v is not None}

    def down(_url: str) -> str:
        raise OSError("down")

    dark = official_macro_response(as_of="2026-11-20", env=LIVE_ENV, fetch=down)["data"]
    assert [item["value"] for item in dark["observations"]] == [None] * 6


def test_live_tape_names_what_has_no_licence() -> None:
    tape = market_tape_response(as_of="2026-11-20", env=LIVE_ENV, fetch_text=fetch)["data"]
    assert tape["indices"] == [] and tape["coverage_state"] == "limited"
    assert [(m["instrument_id"], m["value"], m["direction"]) for m in tape["cross_asset"]] == [
        ("DGS10", 4.08, "down"),
        ("DGS2", 3.55, "up"),
    ]
    assert tape["cross_asset"][0]["retrieval"]["source"]["source_family"] == "treasury"
    assert tape["summary"] == (
        "US government bond yields: Treasury 10Y at 4.08 percent, down 0.02 points; "
        "Treasury 2Y at 3.55 percent, up 0.05 points."
    )
    left_out = {entry.get("instrument_id") for entry in tape["omissions"]}
    assert {"SP500", "DJIA", "NASDAQCOM", "VIXCLS", "BAMLH0A0HYM2"} <= left_out
    assert "fred" not in json.dumps(tape).lower()


def test_live_tape_survives_a_dead_source() -> None:
    tape = live_market_tape(as_of="2026-11-20", fetch_text=lambda _url: "not xml")
    assert tape["cross_asset"] == []
    assert {"dgs10-missing", "dgs2-missing"} <= {entry["omission_id"] for entry in tape["omissions"]}
