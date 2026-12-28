"""run_pulse payload building and the ported tape, structural, news and first-party sources. No network."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest

import first_party
import news_ingest
import run_pulse
from fake_api import make_client
from market_tape import live_market_tape, market_tape_response
from schema_check import validate_schema
from source_common import ProviderIntegrationError
from structural import live_structural_context, structural_response

FIXTURE_ENV: dict[str, str] = {}
LIVE_ENV = {"DATA_OPENBB_FIXTURE_MODE": "false"}
# Friday 06:30 New York (winter): the window is Thursday 06:30 to now.
FRIDAY_MORNING = datetime(2026, 11, 20, 11, 30, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def fresh_news_limiters() -> None:
    # The per-source limiter allows 5 calls a minute in one run; each test is a new run.
    news_ingest._LIMITERS.clear()


def test_body_has_cycle_window_and_every_input() -> None:
    body = run_pulse.build_body(FRIDAY_MORNING, FIXTURE_ENV)
    assert body["cycle_start"] == "2026-11-19T11:30:00.000Z"
    assert body["cycle_end"] == "2026-11-20T11:30:00.000Z"
    inputs = body["inputs"]
    assert set(inputs) == {"market_tape", "macro", "structural", "companies", "first_party", "news", "calendar_events"}
    for name in ("market_tape", "macro", "structural"):
        assert inputs[name]["ok"] is True, name
        validate_schema("service-response", inputs[name])
    assert inputs["market_tape"]["data"]["as_of"] == "2026-11-20"
    assert inputs["structural"]["data"]["subject_type"] == "market_pulse"
    assert inputs["macro"]["data"]["observations"]
    assert sorted(inputs["companies"]) == ["AAPL", "MSFT", "TSLA"]
    assert all(envelope["ok"] for envelope in inputs["companies"].values())
    assert sorted(inputs["first_party"]) == ["AAPL", "MSFT", "TSLA"]
    assert inputs["first_party"]["AAPL"]["data"]["context_items"][0]["ticker"] == "AAPL"
    # Old fixture behaviour: news fixtures exist only for 2026-03-13, so other days are an outage envelope.
    assert inputs["news"]["ok"] is False
    assert inputs["news"]["error_code"] == "PROVIDER_OUTAGE"
    assert isinstance(inputs["calendar_events"], list)


def test_tickers_follow_market_pulse_tickers() -> None:
    body = run_pulse.build_body(FRIDAY_MORNING, {"MARKET_PULSE_TICKERS": "msft, nvda"})
    assert sorted(body["inputs"]["companies"]) == ["MSFT", "NVDA"]
    assert sorted(body["inputs"]["first_party"]) == ["MSFT"]


def test_calendar_window_is_as_of_plus_seven_days() -> None:
    inputs = run_pulse.build_inputs("2026-03-27", ["AAPL", "MSFT"], FIXTURE_ENV)
    assert [(e["ticker"], e["event_date"]) for e in inputs["calendar_events"]] == [
        ("AAPL", "2026-03-31"),
        ("MSFT", "2026-04-02"),
    ]


def test_failed_source_becomes_old_error_envelope() -> None:
    def boom() -> dict[str, Any]:
        raise ProviderIntegrationError("market_tape", error_code="PROVIDER_OUTAGE", message="down", status_code=503)

    assert run_pulse.guarded("market_tape", boom) == {
        "ok": False,
        "data": None,
        "error_flag": True,
        "error_message": "HTTP 503",
    }
    assert run_pulse.guarded("x", lambda: 1 / 0)["error_message"] == "HTTP 500"  # type: ignore[arg-type,return-value]
    assert run_pulse.http_envelope("news", (422, {"ok": False}))["error_message"] == "HTTP 422"


def test_market_tape_fixture_matches_old_default() -> None:
    tape = market_tape_response(as_of="2026-11-20", env=FIXTURE_ENV)["data"]
    validate_schema("market-tape", tape)
    assert tape["coverage_state"] == "full"
    assert [entry["instrument_id"] for entry in tape["indices"]] == ["SP500", "DJIA", "NASDAQCOM", "RUSSELL2000"]
    assert tape["summary"].startswith("US risk assets were broadly higher on the day.")
    assert tape["sector_leadership"]["leaders"][0]["instrument_id"] == "XLE"


def test_market_tape_live_reads_treasury_pairs() -> None:
    # The live source was FRED until D8 (2026-12-22). A day without a value (10Y on the 20th) falls back a day.
    def treasury(url: str) -> str:
        if "202611" not in url:
            return "<feed/>"
        days = [("2026-11-18", "99.0", "100.0"), ("2026-11-19", "98.0", "101.0"), ("2026-11-20", "97.0", ""), ("2026-11-21", "9", "999")]
        return "<feed>" + "".join(
            f"<properties><NEW_DATE>{day}T00:00:00</NEW_DATE><BC_2YEAR>{two}</BC_2YEAR><BC_10YEAR>{ten}</BC_10YEAR></properties>"
            for day, two, ten in days
        ) + "</feed>"

    tape = live_market_tape(as_of="2026-11-20", fetch_text=treasury)
    assert len(tape["cross_asset"]) == 2
    ten = tape["cross_asset"][0]
    assert (ten["value"], ten["previous_value"], ten["period"], ten["direction"]) == (101.0, 100.0, "2026-11-19", "up")
    omission_ids = {entry["omission_id"] for entry in tape["omissions"]}
    assert {"russell2000-omitted", "sp500-omitted", "sector-basket-free-path-unavailable"} <= omission_ids
    # Two of the four planned rows were read; the dollar and the stress index are named as missing.
    assert tape["coverage_state"] == "partial"
    assert {"dtwexbgs-missing", "ofrfsi-missing"} <= omission_ids


def test_structural_fixture_and_live() -> None:
    fixture = structural_response(as_of="2026-11-20", env=FIXTURE_ENV)["data"]
    assert fixture["subject_id"] == "US" and fixture["coverage_state"] == "partial"
    assert len(fixture["observations"]) == 11

    def world_bank(url: str) -> list[Any]:
        if "SP.POP.TOTL" in url:
            return [{}, [{"date": "2027", "value": 1}, {"date": "2024", "value": None}]]
        return [{}, [{"date": "2025", "value": 12.5, "country": {"value": "United States"}}]]

    live = live_structural_context(country="US", subject_type="market_pulse", as_of="2026-11-20", fetch_json_list=world_bank)
    assert len(live["observations"]) == 10
    assert "world-bank-population-missing" in {entry["omission_id"] for entry in live["omissions"]}


def test_structural_live_reads_as_words_and_survives_one_bad_indicator() -> None:
    asked: list[str] = []

    def one_down(url: str) -> list[Any]:
        asked.append(url)
        if "NY.GDP.PCAP.CD" in url:
            raise OSError("timed out")
        return [{}, [{"date": "2025", "value": 30_769_700_000_000 if "NY.GDP.MKTP.CD" in url else 12.5}]]

    live = live_structural_context(country="US", subject_type="market_pulse", as_of="2026-11-20", fetch_json_list=one_down)
    words = {item["family"]: item["summary"] for item in live["observations"]}
    assert words["gdp_level"] == "30.8 trillion dollars in 2025."
    assert words["trade_openness"] == "12.5% of GDP in 2025."
    assert "gdp_per_capita" not in words and len(words) == 10

    asked.clear()

    def down(url: str) -> list[Any]:
        asked.append(url)
        raise OSError("down")

    with pytest.raises(ProviderIntegrationError):
        live_structural_context(country="US", subject_type="market_pulse", as_of="2026-11-20", fetch_json_list=down)
    assert len(asked) == 2  # a World Bank that is down costs two waits, not eleven


def test_news_reads_the_fixture_day_and_refuses_a_bad_date() -> None:
    status, body = news_ingest.news_response("2026-03-13")
    assert status == 200 and body["ok"] is True
    assert sorted({article["source"] for article in body["data"]}) == ["ECB", "EIA", "Federal Reserve", "SEC", "WSJ"]
    assert all(article["published_at"].startswith("2026-03-13") for article in body["data"])

    status, body = news_ingest.news_response("2026-13-40")
    assert status == 400 and body["error_code"] == "INTERNAL_ERROR"


def test_first_party_fixture_live_and_rejection() -> None:
    status, body = first_party.first_party_context_response("AAPL", "https://investor.apple.com/investor-relations/")
    assert status == 200 and body["ok"] is True
    assert body["data"]["context_items"][0]["metadata"]["fixture"] is True

    status, body = first_party.first_party_context_response("AAPL", "https://evil.example/x")
    assert status == 422 and body["error_code"] == "SOURCE_REJECTED"

    status, body = first_party.first_party_context_response("TSLA", "https://ir.tesla.com/", env=LIVE_ENV)
    assert status == 200 and body["data"]["context_items"][0]["metadata"]["live_metadata_only"] is True


def test_main_posts_once_and_fails_on_failed_job() -> None:
    client, transport = make_client(
        lambda method, path, body: (202, {"deduplicated": False, "job": {"job_id": "j1", "status": "complete"}})
    )
    assert run_pulse.main(client, FRIDAY_MORNING, FIXTURE_ENV) == 0
    assert [call["path"] for call in transport.calls] == ["/internal/pulse/dispatch"]
    assert set(transport.calls[0]["body"]) == {"cycle_start", "cycle_end", "refresh", "inputs"}

    failed, _ = make_client(lambda method, path, body: (202, {"job": {"job_id": "j2", "status": "failed"}}))
    assert run_pulse.main(failed, FRIDAY_MORNING, FIXTURE_ENV) == 1

    dedup, _ = make_client(lambda method, path, body: (200, {"deduplicated": True, "job": {"status": "complete"}}))
    assert run_pulse.main(dedup, FRIDAY_MORNING, FIXTURE_ENV) == 0


def test_the_early_issue_belongs_to_the_cycle_that_the_daily_job_updates() -> None:
    for early, daily in (
        ("2026-12-29T04:31:00Z", "2026-12-29T11:31:00Z"),  # winter, still Monday evening in New York
        ("2027-07-06T03:31:00Z", "2027-07-06T10:31:00Z"),  # summer
        ("2026-12-28T04:31:00Z", "2026-12-28T11:31:00Z"),  # Monday
        ("2027-03-15T04:31:00Z", "2027-03-15T10:31:00Z"),  # the clocks changed in New York the day before
    ):
        news_ingest._LIMITERS.clear()  # four mornings, not eight reads in one minute
        first = run_pulse.build_body(datetime.fromisoformat(early), FIXTURE_ENV, early=True)
        last = run_pulse.build_body(datetime.fromisoformat(daily), FIXTURE_ENV)
        assert first["cycle_start"] == last["cycle_start"]
        assert first["cycle_end"] < last["cycle_end"]
        assert (first["early"], first["refresh"], last["refresh"], "early" in last) == (True, True, True, False)
        assert first["inputs"]["market_tape"]["data"]["as_of"] == early[:10]


@pytest.mark.parametrize(("moment", "due"), [
    ("2026-12-29T03:59:00Z", False),  # 05:59 in Bucharest
    ("2026-12-29T04:30:00Z", True),
    ("2026-12-29T09:30:00Z", True),
    ("2026-12-29T11:30:00Z", False),  # the daily job
    ("2027-07-06T03:30:00Z", True),
    ("2027-07-06T10:30:00Z", False),
    ("2027-01-02T07:18:00Z", False),  # Saturday
])
def test_the_early_issue_is_made_between_six_in_the_morning_and_the_daily_job(moment: str, due: bool) -> None:
    assert run_pulse.early_issue_due(datetime.fromisoformat(moment)) is due
