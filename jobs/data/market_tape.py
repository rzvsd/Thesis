"""Daily market tape: the body of the old data-openbb GET /v1/market/tape?scope=daily&as_of=...

Copied from apps/data-openbb/src/service.py (keep tested logic): MARKET_TAPE_SERIES, _market_tape_move,
_market_tape_omission, _summarize_market_tape and _market_tape_default_fixture. The old fixture file
(data/golden/data-openbb/market-tape/daily.json) never existed, so fixture mode always used the default fixture.

Live mode shows only what is free to show (docs/rebuild/DECISIONS.md D8): the Treasury's own 2 and 10 year yields.
The old live source, FRED, forbids storing its data and does not own the index, VIX and credit series, so nothing
is read from it any more. What we may not show is listed as an omission, never filled in.
"""

from __future__ import annotations

from typing import Any, Callable, Mapping

from joblog import log
from official import official_retrieval_metadata, official_source_reference
from official_live import TREASURY_FIELDS, fetch_text as fetch_official_text, treasury_yields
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
    ("DTWEXBGS", "Nominal Broad Dollar Index", "currency"),
    ("BAMLH0A0HYM2", "US High Yield OAS", "credit"),
]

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
) -> dict[str, Any]:
    daily_change = round(value - previous_value, 4)
    daily_change_pct = 0.0 if previous_value == 0 else round((daily_change / previous_value) * 100, 4)
    if abs(daily_change) < 0.0001:
        direction = "flat"
    else:
        direction = "up" if daily_change > 0 else "down"
    return {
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


def _live_summary(moves: list[dict[str, Any]]) -> str:
    if not moves:
        return "Treasury yields could not be read in this cycle."
    parts = []
    for move in moves:
        change = float(move["daily_change"])
        step = "unchanged" if move["direction"] == "flat" else f"{move['direction']} {abs(change):.2f} points"
        parts.append(f"{move['label']} at {move['value']:.2f} percent, {step}")
    return f"US government bond yields: {'; '.join(parts)}."


def live_market_tape(*, as_of: str | None = None, fetch_text: FetchText = fetch_official_text) -> dict[str, Any]:
    replay_as_of = resolved_as_of_date(as_of)
    retrieved_at = iso_timestamp()
    moves: list[dict[str, Any]] = []
    omissions: list[dict[str, Any]] = []
    try:
        yields = treasury_yields(replay_as_of, fetch_text)
    except Exception as error:  # network or format: the rows are listed as missing, the Pulse goes on
        yields = {}
        log("WARN", "Treasury yields retrieval failed", error_type=type(error).__name__)

    for instrument_id, label, registry_id in TREASURY_ROWS:
        reading = yields.get(registry_id)
        if reading is None or reading.previous is None:
            omissions.append(
                market_tape_omission(
                    omission_id=f"{instrument_id.lower()}-missing",
                    family="rates",
                    instrument_id=instrument_id,
                    reason_code="not_reported",
                    reason_text=f"No usable {label} yield for {replay_as_of}.",
                    blocking=False,
                )
            )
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

    for instrument_id, label, family in NOT_LICENSED:
        omissions.append(
            market_tape_omission(
                omission_id=f"{instrument_id.lower()}-omitted",
                family=family,
                instrument_id=instrument_id,
                reason_code="source_unavailable",
                reason_text=f"{label} is left out: Thesis has no licence to show it.",
                blocking=False,
            )
        )
    omissions.append(
        market_tape_omission(
            omission_id="sector-basket-free-path-unavailable",
            family="sector",
            reason_code="source_unavailable",
            reason_text="Sector moves are left out: Thesis has no licence to show them.",
            blocking=False,
        )
    )
    payload = {
        "as_of": replay_as_of,
        "coverage_state": "limited",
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
