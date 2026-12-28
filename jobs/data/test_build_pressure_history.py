from __future__ import annotations

from datetime import date

from build_pressure_history import _a_year_before


def test_a_year_before_is_the_same_day_but_for_29_february() -> None:
    assert _a_year_before(date(2026, 3, 31)) == date(2025, 3, 31)
    assert _a_year_before(date(2024, 2, 29)) == date(2023, 2, 28)
