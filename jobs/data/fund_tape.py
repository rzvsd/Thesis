"""US funds as stand-ins for the share indices, gold, oil and the sectors in the Pulse (docs/rebuild/DECISIONS.md D8).

Thesis has no licence to show index levels, but IEX lets others show the prices of its own exchange for free, with its
credit line and a link to its terms. A fund like SPY holds the shares of an index, so its price tells the same story.
Each fund is shown by itself, under its own symbol: never as the index, and never mixed into a number of our own.

run_iex.py stores the closes each night. This module picks the day, works out the changes and writes the sentences.
Every sentence about a fund names its symbol: the api takes such sentences out again when fund prices are switched off
(supabase/functions/_lib/reports/fund_rows.ts).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Any, Iterable, Mapping

from api_client import ApiClient
from iex_hist import IEX_ATTRIBUTION, IEX_TERMS_URL
from joblog import log
from market_tape import (
    LICENCE_OMISSION_ID,
    SECTOR_OMISSION_ID,
    agency_retrieval,
    day_words,
    market_tape_move,
    missing_row,
)
from market_time import NEW_YORK, is_us_trading_day, last_closed_trading_day
from schema_check import validate_schema

# symbol -> (label of the row, family, what a sentence calls it)
SHARE_FUNDS = {
    "SPY": ("SPY, 500 large US companies", "core_index", "a fund of 500 large US companies"),
    "QQQ": ("QQQ, mostly technology", "core_index", "mostly large technology companies"),
    "DIA": ("DIA, 30 large US companies", "core_index", "30 large US companies"),
    "IWM": ("IWM, small US companies", "core_index", "small US companies"),
}
GOODS_FUNDS = {
    "GLD": ("GLD, gold", "commodity", "gold"),
    "USO": ("USO, oil", "commodity", "oil"),
}
SECTOR_FUNDS = {
    "XLB": "materials",
    "XLC": "media and telecom",
    "XLE": "energy",
    "XLF": "finance",
    "XLI": "industry",
    "XLK": "technology",
    "XLP": "everyday goods",
    "XLRE": "real estate",
    "XLU": "utilities",
    "XLV": "health care",
    "XLY": "consumer spending",
}
FUND_SYMBOLS = (*SHARE_FUNDS, *GOODS_FUNDS, *SECTOR_FUNDS)
LEFT_OUT_NOTE = (
    "The levels of the share indices, the VIX and credit are left out, because Thesis has no licence to show them. "
    "Funds stand in for the share indices, the sectors, gold and oil, with prices that IEX gives out for free."
)

READ_ROUTE = "/internal/data/fund-closes"
READ_BUDGET_SECONDS = 30.0
# A bigger step than this in one day is a split or a wrong number, not a move of a broad fund.
MAX_DAY_CHANGE = 0.20
# Fewer sectors than this say nothing about which one led.
MIN_SECTORS = 8
# In percent. Below it a fund "barely moved": it reads 0.0%.
STILL = 0.05


@dataclass(frozen=True)
class FundDay:
    day: str  # YYYY-MM-DD, the trading day of the closes
    closes: dict[str, tuple[float, float]]  # symbol -> (close, close of the trading day before)

    def percent(self, symbol: str) -> float | None:
        pair = self.closes.get(symbol)
        return None if pair is None else round((pair[0] / pair[1] - 1) * 100, 4)


def trading_day_before(day: date) -> date:
    current = day - timedelta(days=1)
    while not is_us_trading_day(current):
        current -= timedelta(days=1)
    return current


def newest_fund_day(rows: Iterable[Mapping[str, Any]], as_of: str) -> FundDay | None:
    """The newest stored day that has the trading day before it as well, or None when that is too long ago.

    `as_of` is the day of the issue. In the morning the newest close is the day before; the one before that is still
    shown (with its date) when IEX is late with a file. Anything older is not news.
    """
    by_day: dict[str, dict[str, float]] = {}
    for row in rows:
        by_day.setdefault(str(row["market_date"]), {})[str(row["symbol"])] = float(row["close"])
    morning = datetime.combine(date.fromisoformat(as_of), time(6, 30), NEW_YORK)
    oldest = trading_day_before(last_closed_trading_day(morning)).isoformat()
    for day in sorted((day for day in by_day if oldest <= day <= as_of), reverse=True):
        before = by_day.get(trading_day_before(date.fromisoformat(day)).isoformat(), {})
        closes = {}
        for symbol, close in by_day[day].items():
            previous = before.get(symbol)
            if symbol not in FUND_SYMBOLS or not previous:
                continue
            if abs(close / previous - 1) > MAX_DAY_CHANGE:
                log("WARN", "Fund left out: the step is too big for one day", symbol=symbol, market_date=day)
                continue
            closes[symbol] = (close, previous)
        if closes:
            return FundDay(day, closes)
    return None


def _moved(percent: float) -> str:
    if abs(percent) < STILL:
        return "barely moved"
    return f"{'rose' if percent > 0 else 'fell'} {abs(percent):.1f}%"


def sectors_by_change(funds: FundDay) -> list[tuple[str, float]]:
    """The sector funds, best first. Empty when too many are missing."""
    changes = [(symbol, change) for symbol in SECTOR_FUNDS if (change := funds.percent(symbol)) is not None]
    return sorted(changes, key=lambda item: -item[1]) if len(changes) >= MIN_SECTORS else []


def _sector_sentence(funds: FundDay) -> str | None:
    ranked = sectors_by_change(funds)
    if not ranked:
        return None
    (best, up), (worst, down) = ranked[0], ranked[-1]
    names = f"{SECTOR_FUNDS[best]} ({best})", f"{SECTOR_FUNDS[worst]} ({worst})"
    if up < STILL and down > -STILL:
        return f"None of the {len(ranked)} sector funds moved much, from {names[0]} to {names[1]}."
    if down >= STILL:
        return f"All {len(ranked)} sector funds rose, {names[0]} most, by {up:.1f}%, and {names[1]} least, by {down:.1f}%."
    if up <= -STILL:
        return (
            f"All {len(ranked)} sector funds fell, {names[1]} most, by {-down:.1f}%, "
            f"and {names[0]} least, by {-up:.1f}%."
        )
    return f"Of the {len(ranked)} sector funds, {names[0]} did best and {_moved(up)}; {names[1]} did worst and {_moved(down)}."


def fund_sentences(funds: FundDay) -> list[str]:
    """The share fund first, because the app shows the first sentence of the market summary as a headline."""
    sentences = []
    shares = next((symbol for symbol in SHARE_FUNDS if symbol in funds.closes), None)
    if shares:
        name, percent = SHARE_FUNDS[shares][2], funds.percent(shares) or 0.0
        sentences.append(f"{shares}, {name}, {_moved(percent)} on {day_words(funds.day)}.")
    sectors = _sector_sentence(funds)
    if sectors:
        sentences.append(sectors)
    goods = [f"{name} ({symbol}) {_moved(percent)}" for symbol, (_, _, name) in GOODS_FUNDS.items()
             if (percent := funds.percent(symbol)) is not None]
    if goods:
        text = " and ".join(goods)
        sentences.append(f"{text[0].upper()}{text[1:]}.")
    return sentences


def _move(symbol: str, label: str, family: str, funds: FundDay, retrieved_at: str) -> dict[str, Any]:
    close, previous = funds.closes[symbol]
    return market_tape_move(
        instrument_id=symbol,
        label=label,
        family=family,
        period=funds.day,
        retrieved_at=retrieved_at,
        series_id=symbol,
        value=close,
        previous_value=previous,
        unit="usd",
        # IEX asks for its credit line and a link to its terms wherever its prices are shown.
        retrieval=agency_retrieval(
            source_id="IEX_HIST", family="iex", name=IEX_ATTRIBUTION, url=IEX_TERMS_URL,
            agency="Investors Exchange (IEX)", series=symbol, retrieved_at=retrieved_at, period=funds.day,
        ),
    )


def _sector_leadership(funds: FundDay, retrieved_at: str) -> dict[str, Any] | None:
    ranked = sectors_by_change(funds)
    if not ranked:
        return None
    moves = [_move(symbol, f"{symbol}, {SECTOR_FUNDS[symbol]}", "sector", funds, retrieved_at) for symbol, _ in ranked]
    spread = round(ranked[0][1] - ranked[-1][1], 4)
    return {
        "basket_id": "sector_funds",
        "leaders": moves[:3],
        "laggards": moves[-3:][::-1],
        "spread_pct": spread,
        "notable": spread >= 2,
        "note": "The three sector funds that did best and the three that did worst.",
    }


def with_funds(envelope: Mapping[str, Any], rows: list[Mapping[str, Any]]) -> dict[str, Any]:
    """The live market tape (market_tape.py) with the funds added. `rows`: what GET /internal/data/fund-closes answers.

    Without any stored closes (switched off, or never read) the tape stays as it is. With closes that are too old the
    funds are named as missing.
    """
    if envelope.get("ok") is not True or not rows:
        return dict(envelope)
    tape = dict(envelope["data"])
    funds = newest_fund_day(rows, tape["as_of"])
    if funds is None or not any(symbol in funds.closes for symbol in SHARE_FUNDS):
        tape["omissions"] = [*tape["omissions"], missing_row("SPY", "fund prices", "core_index", tape["as_of"])]
        tape["coverage_state"] = "partial" if tape["cross_asset"] else "limited"
        return {**envelope, "data": tape}

    retrieved_at = str(envelope["retrieved_at"])
    shares, goods = (
        [_move(symbol, label, family, funds, retrieved_at)
         for symbol, (label, family, _) in table.items() if symbol in funds.closes]
        for table in (SHARE_FUNDS, GOODS_FUNDS)
    )
    sectors = _sector_leadership(funds, retrieved_at)
    official = tape["cross_asset"]
    omissions = []
    for omission in tape["omissions"]:
        if omission["omission_id"] == LICENCE_OMISSION_ID:
            omission = {**omission, "reason_text": LEFT_OUT_NOTE}
        if not (sectors and omission["omission_id"] == SECTOR_OMISSION_ID):
            omissions.append(omission)
    tape.update(
        summary=" ".join([*fund_sentences(funds), *([tape["summary"]] if official else [])]),
        coverage_state="full" if tape["coverage_state"] == "full" else "partial",
        indices=shares,
        cross_asset=[*official, *goods],
        retrievals=[move["retrieval"] for move in [*shares, *official, *goods]],
        omissions=omissions,
        **({"sector_leadership": sectors} if sectors else {}),
    )
    validate_schema("market-tape", tape)
    return {**envelope, "data": tape}


def with_stored_funds(api: ApiClient, envelope: Mapping[str, Any]) -> dict[str, Any]:
    """with_funds, with the closes read from the api on a short time budget. An issue never fails for its funds."""
    if envelope.get("ok") is not True:
        return dict(envelope)
    api.start_step(READ_BUDGET_SECONDS)
    try:
        closes = api.get(f"{READ_ROUTE}?as_of={envelope['data']['as_of']}").body.get("closes")
        return with_funds(envelope, closes if isinstance(closes, list) else [])
    except Exception as error:  # the store, a row or the schema: the official numbers go on without the funds
        log("WARN", "Funds left out of the market numbers", error_type=type(error).__name__)
        return dict(envelope)
    finally:
        api.start_step()
