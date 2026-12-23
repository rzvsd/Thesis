"""fund_tape.py: the funds in the market numbers of a live Pulse. No network."""

from __future__ import annotations

from typing import Any

import pytest

from fake_api import make_client
from fund_tape import (
    FUND_SYMBOLS,
    LEFT_OUT_NOTE,
    SECTOR_FUNDS,
    FundDay,
    fund_sentences,
    newest_fund_day,
    with_funds,
    with_stored_funds,
)
from market_tape import market_tape_response
from schema_check import validate_schema

AS_OF = "2026-12-24"  # a Thursday
TREASURY = """<feed xmlns:m="m" xmlns:d="d"><entry><m:properties><d:NEW_DATE>2026-12-{day}T00:00:00</d:NEW_DATE>
<d:BC_2YEAR>4.85</d:BC_2YEAR><d:BC_10YEAR>5.0{day}</d:BC_10YEAR></m:properties></entry></feed>"""


def official(as_of: str = AS_OF) -> dict[str, Any]:
    pages = iter([TREASURY.format(day=23), TREASURY.format(day=22)])

    def fetch(url: str) -> str:
        if "treasury" in url:
            return next(pages)
        raise OSError("down")

    return market_tape_response(as_of=as_of, env={"DATA_OPENBB_FIXTURE_MODE": "false"}, fetch_text=fetch)


def rows(day: str, step: float = 0.0, symbols: tuple[str, ...] = FUND_SYMBOLS) -> list[dict[str, Any]]:
    """Every fund at 100 plus `step` percent, and each next one 0.1 percent more."""
    return [{"symbol": symbol, "market_date": day, "close": round(100 + (step + index / 10 if step else 0), 4)}
            for index, symbol in enumerate(symbols)]


def test_the_newest_day_needs_the_trading_day_before_it() -> None:
    both = [*rows("2026-12-22"), *rows("2026-12-23", 1)]
    day = newest_fund_day(both, AS_OF)
    assert day and day.day == "2026-12-23" and day.closes["SPY"] == (101.0, 100.0)
    # IEX is late with the file of the 23rd: the day before is shown, with its date.
    late = newest_fund_day([*rows("2026-12-21"), *rows("2026-12-22", 1)], AS_OF)
    assert late and late.day == "2026-12-22"
    # A gap in the middle, a day that is too old and a day after the issue do not count.
    assert newest_fund_day([*rows("2026-12-21"), *rows("2026-12-23", 1)], AS_OF) is None
    assert newest_fund_day([*rows("2026-12-18"), *rows("2026-12-21", 1)], AS_OF) is None
    assert newest_fund_day(both, "2026-12-22") is None
    # Over Christmas and a weekend: Monday morning shows Thursday against Wednesday.
    monday = newest_fund_day([*rows("2026-12-23"), *rows("2026-12-24", 1)], "2026-12-28")
    assert monday and monday.day == "2026-12-24"


def test_a_split_is_not_a_move() -> None:
    split = [{"symbol": "XLK", "market_date": "2026-12-22", "close": 200.0},
             {"symbol": "XLK", "market_date": "2026-12-23", "close": 100.0}]
    day = newest_fund_day([*rows("2026-12-22", symbols=("SPY",)), *rows("2026-12-23", 1, ("SPY",)), *split], AS_OF)
    assert day and set(day.closes) == {"SPY"}


def test_the_tape_shows_each_fund_by_itself_with_the_iex_credit() -> None:
    envelope = with_funds(official(), [*rows("2026-12-22"), *rows("2026-12-23", 1)])
    validate_schema("service-response", envelope)
    tape = envelope["data"]
    assert [move["label"] for move in tape["indices"]] == [
        "SPY, 500 large US companies", "QQQ, mostly technology", "DIA, 30 large US companies",
        "IWM, small US companies",
    ]
    assert [move["instrument_id"] for move in tape["cross_asset"]] == ["DGS10", "DGS2", "GLD", "USO"]
    spy = tape["indices"][0]
    assert (spy["value"], spy["daily_change_pct"], spy["unit"], spy["period"]) == (101.0, 1.0, "usd", "2026-12-23")
    assert spy["retrieval"]["source"]["source_name"] == "Data provided for free by IEX"
    assert spy["retrieval"]["source"]["source_url"] == "https://www.iex.io/legal/hist-data-terms"
    sectors = tape["sector_leadership"]
    assert [move["label"] for move in sectors["leaders"]] == [
        "XLY, consumer spending", "XLV, health care", "XLU, utilities",
    ]
    assert [move["instrument_id"] for move in sectors["laggards"]] == ["XLB", "XLC", "XLE"]
    assert tape["summary"].startswith(
        "SPY, a fund of 500 large US companies, rose 1.0% on 23 December. "
        "All 11 sector funds rose, consumer spending (XLY) most, by 2.6%, and materials (XLB) least, by 1.6%. "
        "Gold (GLD) rose 1.4% and oil (USO) rose 1.5%. The 10-year US government yield is 5.02%"
    )
    notes = {omission["omission_id"]: omission["reason_text"] for omission in tape["omissions"]}
    assert notes["prices-without-licence"] == LEFT_OUT_NOTE
    assert "sector-basket-free-path-unavailable" not in notes
    # The stress index and the dollar could not be read, and that still shows.
    assert tape["coverage_state"] == "partial"


def test_without_stored_closes_the_tape_stays_as_it_is() -> None:
    tape = official()
    assert with_funds(tape, []) == tape
    assert with_funds({"ok": False, "data": None}, rows("2026-12-23")) == {"ok": False, "data": None}


def test_closes_that_are_too_old_are_named_as_missing() -> None:
    tape = with_funds(official(), [*rows("2026-12-17"), *rows("2026-12-18", 1)])["data"]
    assert tape["indices"] == [] and tape["coverage_state"] == "partial"
    assert tape["omissions"][-1]["reason_text"] == "No usable fund prices for 2026-12-24."


@pytest.mark.parametrize(
    ("changes", "sentence"),
    [
        ((1.2, -0.8), "Of the 11 sector funds, materials (XLB) did best and rose 1.2%; consumer spending (XLY) did worst and fell 0.8%."),
        ((-0.2, -1.8), "All 11 sector funds fell, consumer spending (XLY) most, by 1.8%, and materials (XLB) least, by 0.2%."),
        ((0.0, 0.0), "None of the 11 sector funds moved much, from materials (XLB) to consumer spending (XLY)."),
        ((0.0, -1.8), "Of the 11 sector funds, materials (XLB) did best and barely moved; consumer spending (XLY) did worst and fell 1.8%."),
    ],
)
def test_sector_sentence(changes: tuple[float, float], sentence: str) -> None:
    best, worst = changes
    closes = {symbol: (100 + (best + worst) / 2, 100.0) for symbol in SECTOR_FUNDS}
    closes["XLB"], closes["XLY"] = (100 + best, 100.0), (100 + worst, 100.0)
    assert fund_sentences(FundDay("2026-12-23", closes)) == [sentence]


def test_every_fund_sentence_names_a_symbol() -> None:
    day = newest_fund_day([*rows("2026-12-22"), *rows("2026-12-23", 1)], AS_OF)
    assert day and all(any(symbol in text for symbol in FUND_SYMBOLS) for text in fund_sentences(day))


def test_stored_funds_never_stop_an_issue() -> None:
    closes = [*rows("2026-12-22"), *rows("2026-12-23", 1)]
    client, transport = make_client(lambda *_: (200, {"enabled": True, "closes": closes}))
    assert with_stored_funds(client, official())["data"]["indices"]
    assert transport.calls[0]["path"] == "/internal/data/fund-closes?as_of=2026-12-24"
    for answer in ((500, {}), (200, {"enabled": False, "closes": []}), (200, {"closes": [{"symbol": "SPY"}]})):
        tape = official()
        assert with_stored_funds(make_client(lambda *_, answer=answer: answer)[0], tape) == tape
