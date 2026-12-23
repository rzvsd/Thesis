"""Daily market tape: the body of the old data-openbb GET /v1/market/tape?scope=daily&as_of=...

Copied from apps/data-openbb/src/service.py (keep tested logic): MARKET_TAPE_SERIES, _market_tape_move,
_market_tape_omission, _summarize_market_tape and _market_tape_default_fixture. The old fixture file
(data/golden/data-openbb/market-tape/daily.json) never existed, so fixture mode always used the default fixture.

Live mode shows only what is free to show (docs/rebuild/DECISIONS.md D8): the Treasury's own 2 and 10 year yields,
the Federal Reserve's broad dollar index and the Financial Stress Index of the Office of Financial Research (OFR).
The old live source, FRED, forbids storing its data and does not own the index, VIX and credit series, so nothing
is read from it any more. What we may not show is listed as an omission, never filled in.

US funds then stand in for the share indices, the sectors, gold and oil, when their closes are stored (fund_tape.py).

The live coverage_state is about the rows this tape plans to show: "full" when all were read, "partial" when some are
missing, "limited" when there are none. What is left out for want of a licence is always in the omissions.
"""

from __future__ import annotations

from datetime import date
from typing import Any, Callable, Mapping

from joblog import log
from official import official_retrieval_metadata, official_source_reference
from official_live import (
    DOLLAR_URL,
    TREASURY_FIELDS,
    Reading,
    dollar_index,
    fetch_text as fetch_official_text,
    stress_index,
    treasury_yields,
)
from schema_check import validate_schema
from source_common import (
    fixture_mode,
    iso_timestamp,
    normalize_iso_date,
    success_response,
)
from market_time import new_york_today

MARKET_TAPE_PROVIDER = "market_tape"

# Live rows: (instrument_id, label, registry id in official_live.py).
TREASURY_ROWS = [
    ("DGS10", "Treasury 10Y", "TREASURY_DAILY_10Y"),
    ("DGS2", "Treasury 2Y", "TREASURY_DAILY_2Y"),
]
# (instrument_id, label, family) of what the tape had and may not show without a licence or a key.
NOT_LICENSED = [
    ("SP500", "S&P 500", "core_index"),
    ("DJIA", "Dow Jones Industrial Average", "core_index"),
    ("NASDAQCOM", "Nasdaq Composite", "core_index"),
    ("RUSSELL2000", "Russell 2000", "core_index"),
    ("VIXCLS", "VIX", "volatility"),
    ("DCOILWTICO", "WTI", "commodity"),
    ("BAMLH0A0HYM2", "US High Yield OAS", "credit"),
]
DOLLAR_ID, DOLLAR_LABEL = "DTWEXBGS", "Nominal Broad Dollar Index"
STRESS_ID, STRESS_LABEL = "OFRFSI", "Financial stress index"
LICENCE_OMISSION_ID, SECTOR_OMISSION_ID = "prices-without-licence", "sector-basket-free-path-unavailable"
LEFT_OUT_NOTE = "Share indices, sectors, the VIX, oil and credit are left out, because Thesis has no licence to show them."

FetchText = Callable[[str], str]


def resolved_as_of_date(value: str | None) -> str:
    # The old service used the server's "today"; the job runs in New York time.
    return normalize_iso_date(value) or new_york_today().isoformat()


def _market_tape_retrieval(*, instrument_id: str, label: str, series_id: str, retrieved_at: str, period: str) -> dict[str, Any]:
    return official_retrieval_metadata(
        source=official_source_reference(
            source_id=f"FRED_{instrument_id}",
            source_family="fred",
            source_name=f"FRED {label}",
            source_url=f"https://fred.stlouisfed.org/series/{series_id}",
            agency="Federal Reserve Bank of St. Louis",
            agency_series_id=series_id,
        ),
        retrieved_at=retrieved_at,
        retrieval_status="fresh",
        source_period=period,
    )


def market_tape_move(
    *,
    instrument_id: str,
    label: str,
    family: str,
    period: str,
    retrieved_at: str,
    series_id: str,
    value: float,
    previous_value: float,
    unit: str,
    retrieval: dict[str, Any] | None = None,
    percent_change: bool = True,
) -> dict[str, Any]:
    """`percent_change=False` for a series around zero, where a change in percent means nothing."""
    daily_change = round(value - previous_value, 4)
    daily_change_pct = 0.0 if previous_value == 0 else round((daily_change / previous_value) * 100, 4)
    if abs(daily_change) < 0.0001:
        direction = "flat"
    else:
        direction = "up" if daily_change > 0 else "down"
    move = {
        "instrument_id": instrument_id,
        "label": label,
        "family": family,
        "period": period,
        "value": round(value, 4),
        "previous_value": round(previous_value, 4),
        "daily_change": daily_change,
        "daily_change_pct": daily_change_pct,
        "unit": unit,
        "direction": direction,
        "retrieval": retrieval
        or _market_tape_retrieval(
            instrument_id=instrument_id,
            label=label,
            series_id=series_id,
            retrieved_at=retrieved_at,
            period=period,
        ),
        "missing_fields": [],
    }
    if not percent_change:
        del move["daily_change_pct"]
    return move


def market_tape_omission(
    *,
    omission_id: str,
    family: str,
    reason_code: str,
    reason_text: str,
    blocking: bool,
    instrument_id: str | None = None,
) -> dict[str, Any]:
    payload = {
        "omission_id": omission_id,
        "family": family,
        "reason_code": reason_code,
        "reason_text": reason_text,
        "blocking": blocking,
    }
    if instrument_id:
        payload["instrument_id"] = instrument_id
    return payload


def summarize_market_tape(
    *,
    indices: list[dict[str, Any]],
    cross_asset: list[dict[str, Any]],
    sector_leadership: dict[str, Any] | None,
    omissions: list[dict[str, Any]],
) -> str:
    core_indices = [entry for entry in indices if str(entry.get("family")) == "core_index"]
    up_count = sum(1 for entry in core_indices if str(entry.get("direction")) == "up")
    down_count = sum(1 for entry in core_indices if str(entry.get("direction")) == "down")
    if core_indices and max(up_count, down_count) >= 3:
        broad_read = "broadly higher" if up_count > down_count else "broadly lower"
    elif core_indices:
        broad_read = "mixed"
    else:
        broad_read = "incomplete"

    quiet_day = all(abs(float(entry.get("daily_change_pct") or 0.0)) < 0.35 for entry in core_indices)
    if core_indices and quiet_day and not sector_leadership and len(cross_asset) == 0:
        return "There was no material tape shift across the available market-tape inputs."

    first_sentence = (
        f"US risk assets were {broad_read} on the day."
        if broad_read != "incomplete"
        else "Tape coverage was incomplete in this cycle."
    )

    leadership_sentence = "Sector leadership was unavailable in the approved free path for this run."
    if sector_leadership:
        leaders = ", ".join(entry["label"] for entry in sector_leadership.get("leaders", [])[:3])
        laggards = ", ".join(entry["label"] for entry in sector_leadership.get("laggards", [])[:3])
        leadership_sentence = f"Sector leaders were {leaders}; laggards were {laggards}."

    cross_asset_parts: list[str] = []
    for entry in cross_asset[:4]:
        label = str(entry.get("label") or entry.get("instrument_id") or "Cross asset")
        direction = str(entry.get("direction") or "flat")
        move = float(entry.get("daily_change") or 0.0)
        cross_asset_parts.append(f"{label} {direction} by {abs(move):.2f}")
    cross_asset_sentence = (
        f"Cross-asset context: {'; '.join(cross_asset_parts)}."
        if cross_asset_parts
        else "Cross-asset context was limited in this cycle."
    )

    omission_sentence = ""
    if omissions:
        omission_sentence = f"Coverage note: {omissions[0]['reason_text']}"

    return " ".join(
        sentence
        for sentence in [first_sentence, leadership_sentence, cross_asset_sentence, omission_sentence]
        if sentence
    )


# (instrument_id, label, family, series_id, value, previous_value, unit) of the old default fixture.
_FIXTURE_INDICES = [
    ("SP500", "S&P 500", "core_index", "SP500", 5484.77, 5375.86, "index"),
    ("DJIA", "Dow Jones Industrial Average", "core_index", "DJIA", 40143.89, 39606.57, "index"),
    ("NASDAQCOM", "Nasdaq Composite", "core_index", "NASDAQCOM", 17122.44, 16708.05, "index"),
    ("RUSSELL2000", "Russell 2000", "core_index", "RUSSELL2000", 2024.15, 1987.66, "index"),
]
_FIXTURE_CROSS_ASSET = [
    ("VIXCLS", "VIX", "volatility", "VIXCLS", 17.43, 18.21, "index"),
    ("DGS10", "Treasury 10Y", "rates", "DGS10", 4.29, 4.40, "percent"),
    ("DGS2", "Treasury 2Y", "rates", "DGS2", 4.74, 4.83, "percent"),
    ("DCOILWTICO", "WTI", "commodity", "DCOILWTICO", 79.42, 81.12, "usd_per_barrel"),
    ("DTWEXBGS", "Nominal Broad Dollar Index", "currency", "DTWEXBGS", 124.28, 123.74, "index"),
    ("BAMLH0A0HYM2", "US High Yield OAS", "credit", "BAMLH0A0HYM2", 3.64, 3.57, "percent"),
]
_FIXTURE_LEADERS = [
    ("XLE", "XLE", "sector", "XLE", 91.37, 88.63, "usd"),
    ("XLK", "XLK", "sector", "XLK", 214.55, 209.94, "usd"),
    ("XLY", "XLY", "sector", "XLY", 183.41, 180.82, "usd"),
]
_FIXTURE_LAGGARDS = [
    ("XLU", "XLU", "sector", "XLU", 66.12, 66.55, "usd"),
    ("XLP", "XLP", "sector", "XLP", 79.02, 79.44, "usd"),
    ("XLV", "XLV", "sector", "XLV", 145.73, 146.52, "usd"),
]


def market_tape_default_fixture(*, as_of: str | None = None) -> dict[str, Any]:
    replay_as_of = resolved_as_of_date(as_of)
    retrieved_at = iso_timestamp()

    def moves(rows: list[tuple[str, str, str, str, float, float, str]]) -> list[dict[str, Any]]:
        return [
            market_tape_move(
                instrument_id=instrument_id,
                label=label,
                family=family,
                period=replay_as_of,
                retrieved_at=retrieved_at,
                series_id=series_id,
                value=value,
                previous_value=previous_value,
                unit=unit,
            )
            for instrument_id, label, family, series_id, value, previous_value, unit in rows
        ]

    indices = moves(_FIXTURE_INDICES)
    cross_asset = moves(_FIXTURE_CROSS_ASSET)
    leaders = moves(_FIXTURE_LEADERS)
    laggards = moves(_FIXTURE_LAGGARDS)
    sector_leadership = {
        "basket_id": "spdr_sector_etfs",
        "leaders": leaders,
        "laggards": laggards,
        "spread_pct": round(float(leaders[0]["daily_change_pct"]) - float(laggards[-1]["daily_change_pct"]), 4),
        "notable": True,
        "note": "Leadership derived from the reviewed sector ETF basket.",
    }
    payload = {
        "as_of": replay_as_of,
        "coverage_state": "full",
        "summary": summarize_market_tape(
            indices=indices,
            cross_asset=cross_asset,
            sector_leadership=sector_leadership,
            omissions=[],
        ),
        "indices": indices,
        "sector_leadership": sector_leadership,
        "cross_asset": cross_asset,
        "retrievals": [entry["retrieval"] for entry in indices + cross_asset + leaders + laggards],
        "omissions": [],
    }
    validate_schema("market-tape", payload)
    return payload


def _treasury_retrieval(registry_id: str, label: str, retrieved_at: str, period: str) -> dict[str, Any]:
    return official_retrieval_metadata(
        source=official_source_reference(
            source_id=registry_id,
            source_family="treasury",
            source_name=f"U.S. Treasury {label.removeprefix('Treasury ')} yield",
            source_url="https://home.treasury.gov/policy-issues/financing-the-government/interest-rate-statistics",
            agency="U.S. Department of the Treasury",
            agency_series_id=TREASURY_FIELDS[registry_id],
        ),
        retrieved_at=retrieved_at,
        retrieval_status="fresh",
        source_period=period,
    )


def agency_retrieval(
    *, source_id: str, family: str, name: str, url: str, agency: str, series: str, retrieved_at: str, period: str
) -> dict[str, Any]:
    return official_retrieval_metadata(
        source=official_source_reference(
            source_id=source_id, source_family=family, source_name=name, source_url=url, agency=agency,
            agency_series_id=series,
        ),
        retrieved_at=retrieved_at,
        retrieval_status="fresh",
        source_period=period,
    )


def day_words(iso: str) -> str:
    day = date.fromisoformat(iso)
    return f"{day.day} {day:%B}"


def _yield_words(move: dict[str, Any]) -> str:
    change = abs(float(move["daily_change"]))
    step = "unchanged" if move["direction"] == "flat" else f"{move['direction']} {change:.2f} points"
    return f"{move['value']:.2f}%, {step}"


def _live_summary(moves: list[dict[str, Any]]) -> str:
    """Whole sentences: the app shows the first one as a headline and the others under it."""
    by_id = {move["instrument_id"]: move for move in moves}
    sentences = []
    ten, two = by_id.get("DGS10"), by_id.get("DGS2")
    if ten and two:
        sentences.append(f"The 10-year US government yield is {_yield_words(ten)}; the 2-year is {_yield_words(two)}.")
    elif ten or two:
        name, move = ("10-year", ten) if ten else ("2-year", two)
        sentences.append(f"The {name} US government yield is {_yield_words(move)}.")  # type: ignore[arg-type]
    dollar = by_id.get(DOLLAR_ID)
    if dollar:
        percent = float(dollar["daily_change_pct"])
        moved = "barely moved" if abs(percent) < 0.05 else f"{'rose' if percent > 0 else 'fell'} {abs(percent):.1f}%"
        sentences.append(
            f"The dollar {moved} on {day_words(dollar['period'])} against the currencies the US trades with most."
        )
    stress = by_id.get(STRESS_ID)
    if stress:
        value, before = float(stress["value"]), float(stress["previous_value"])
        level = "close to normal" if abs(value) < 0.5 else "higher than normal" if value > 0 else "lower than normal"
        since = "the same as the day before" if stress["direction"] == "flat" else f"after {before:.2f} the day before"
        sentences.append(
            f"Stress in financial markets was {level} on {day_words(stress['period'])}: "
            f"the index is {value:.2f}, {since}, and 0 is normal."
        )
    return " ".join(sentences) or "The official market numbers could not be read for this issue."


def missing_row(instrument_id: str, label: str, family: str, as_of: str) -> dict[str, Any]:
    return market_tape_omission(
        omission_id=f"{instrument_id.lower()}-missing",
        family=family,
        instrument_id=instrument_id,
        reason_code="not_reported",
        reason_text=f"No usable {label} for {as_of}.",
        blocking=False,
    )


def live_market_tape(*, as_of: str | None = None, fetch_text: FetchText = fetch_official_text) -> dict[str, Any]:
    replay_as_of = resolved_as_of_date(as_of)
    retrieved_at = iso_timestamp()
    moves: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []

    def read(name: str, source: Callable[[], Any]) -> Any:
        try:
            return source()
        except Exception as error:  # network or format: the rows are listed as missing, the Pulse goes on
            log("WARN", "Market tape source unavailable", source=name, error_type=type(error).__name__)
            return None

    yields: dict[str, Reading] = read("treasury", lambda: treasury_yields(replay_as_of, fetch_text)) or {}
    for instrument_id, label, registry_id in TREASURY_ROWS:
        reading = yields.get(registry_id)
        if reading is None or reading.previous is None:
            missing.append(missing_row(instrument_id, f"{label} yield", "rates", replay_as_of))
            continue
        moves.append(
            market_tape_move(
                instrument_id=instrument_id,
                label=label,
                family="rates",
                period=reading.period,
                retrieved_at=retrieved_at,
                series_id=registry_id,
                value=reading.value,
                previous_value=reading.previous,
                unit="percent",
                retrieval=_treasury_retrieval(registry_id, label, retrieved_at, reading.period),
            )
        )

    dollar: Reading | None = read("federal_reserve", lambda: dollar_index(replay_as_of, fetch_text))
    if dollar is None or dollar.previous is None:
        missing.append(missing_row(DOLLAR_ID, "dollar index", "currency", replay_as_of))
    else:
        moves.append(
            market_tape_move(
                instrument_id=DOLLAR_ID,
                label=DOLLAR_LABEL,
                family="currency",
                period=dollar.period,
                retrieved_at=retrieved_at,
                series_id=DOLLAR_ID,
                value=dollar.value,
                previous_value=dollar.previous,
                unit="index",
                retrieval=agency_retrieval(
                    source_id="FED_H10_BROAD_DOLLAR", family="federal_reserve",
                    name="Federal Reserve Board, H.10 broad dollar index", url=DOLLAR_URL,
                    agency="Board of Governors of the Federal Reserve System", series="H10 Broad",
                    retrieved_at=retrieved_at, period=dollar.period,
                ),
            )
        )

    stress: Reading | None = read("ofr", lambda: stress_index(replay_as_of, fetch_text))
    if stress is None or stress.previous is None:
        missing.append(missing_row(STRESS_ID, "financial stress index", "stress", replay_as_of))
    else:
        moves.append(
            market_tape_move(
                instrument_id=STRESS_ID,
                label=STRESS_LABEL,
                family="stress",
                period=stress.period,
                retrieved_at=retrieved_at,
                series_id=STRESS_ID,
                value=stress.value,
                previous_value=stress.previous,
                unit="index",
                percent_change=False,
                retrieval=agency_retrieval(
                    source_id="OFR_FSI", family="ofr", name="Office of Financial Research, OFR Financial Stress Index",
                    url="https://www.financialresearch.gov/financial-stress-index/",
                    agency="Office of Financial Research", series="OFR FSI",
                    retrieved_at=retrieved_at, period=stress.period,
                ),
            )
        )

    omissions = [
        market_tape_omission(
            omission_id=LICENCE_OMISSION_ID,
            family="registry",
            reason_code="source_unavailable",
            reason_text=LEFT_OUT_NOTE,
            blocking=False,
        ),
        *missing,
        *(
            market_tape_omission(
                omission_id=f"{instrument_id.lower()}-omitted",
                family=family,
                instrument_id=instrument_id,
                reason_code="source_unavailable",
                reason_text=f"{label} is left out: Thesis has no licence to show it.",
                blocking=False,
            )
            for instrument_id, label, family in NOT_LICENSED
        ),
        market_tape_omission(
            omission_id=SECTOR_OMISSION_ID,
            family="sector",
            reason_code="source_unavailable",
            reason_text="Sector moves are left out: Thesis has no licence to show them.",
            blocking=False,
        ),
    ]
    payload = {
        "as_of": replay_as_of,
        "coverage_state": "limited" if not moves else "partial" if missing else "full",
        "summary": _live_summary(moves),
        "indices": [],
        "cross_asset": moves,
        "retrievals": [entry["retrieval"] for entry in moves],
        "omissions": omissions,
    }
    validate_schema("market-tape", payload)
    return payload


def market_tape_response(
    *, as_of: str | None = None, env: Mapping[str, str] | None = None, fetch_text: FetchText = fetch_official_text
) -> dict[str, Any]:
    """The body of the old GET /v1/market/tape?scope=daily&as_of=..."""
    normalized_as_of = normalize_iso_date(as_of)
    if fixture_mode(env):
        payload = market_tape_default_fixture(as_of=normalized_as_of)
    else:
        payload = live_market_tape(as_of=normalized_as_of, fetch_text=fetch_text)
    return success_response(data=payload, provider=MARKET_TAPE_PROVIDER, retrieved_at=iso_timestamp())
