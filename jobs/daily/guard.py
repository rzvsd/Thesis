"""Time-window guard for the daily workflow (rebuild audit N6).

The workflow has two UTC crons, 10:30 and 11:30, so one of them is due at 06:30 New York in
summer and the other in winter. On a scheduled run the guard looks at when the cron was due,
not when GitHub started the run: GitHub often starts these runs many hours late (up to about
22 hours seen), and a check on the start time skipped every late run. So the season's cron
runs however late it starts, once per due time, and the other cron always skips.

On a run that does work, the guard writes the due time to $GITHUB_ENV as THESIS_SCHEDULED_AT,
so the later steps take their market dates from it (market_time.run_clock) and a late run
covers the same day an on-time run would. A manual run with force=true skips the check; a
manual run without force runs only when New York time is 06:00-08:59 now.
It writes `run=true|false` to $GITHUB_OUTPUT when that is set. Standard library only.
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from typing import Mapping

import _paths  # noqa: F401
from market_time import (
    DAILY_WINDOW_END_HOUR,
    DAILY_WINDOW_START_HOUR,
    MAX_SCHEDULE_DELAY,
    SCHEDULED_AT_ENV,
    in_daily_window,
    new_york_now,
    now_utc,
)


SUMMER_CRON = "30 10 * * 1-5"
WINTER_CRON = "30 11 * * 1-5"
KNOWN_CRONS = {SUMMER_CRON: (10, 30), WINTER_CRON: (11, 30)}


def is_daylight_time(local: datetime) -> bool:
    offset = local.utcoffset()
    return offset is not None and offset.total_seconds() == -4 * 3600


def due_time(schedule: str, current: datetime) -> datetime | None:
    """The latest weekday (UTC) time at or before `current` when this cron was due.

    GitHub never starts a scheduled run early, so this is the occurrence the run belongs to.
    Returns None for a cron string this workflow does not use.
    """
    hour_minute = KNOWN_CRONS.get(schedule)
    if hour_minute is None:
        return None
    hour, minute = hour_minute
    candidate = current.astimezone(timezone.utc).replace(hour=hour, minute=minute, second=0, microsecond=0)
    if candidate > current:
        candidate -= timedelta(days=1)
    while candidate.weekday() >= 5:  # the crons run Monday-Friday (1-5)
        candidate -= timedelta(days=1)
    return candidate


def in_window(local: datetime) -> bool:
    return DAILY_WINDOW_START_HOUR <= local.hour <= DAILY_WINDOW_END_HOUR


def decide_run(env: Mapping[str, str], now: datetime | None = None) -> tuple[bool, str, datetime | None]:
    """(run, reason, due time). The due time is set only for a scheduled run that does work."""
    current = now or now_utc()
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    event = env.get("GITHUB_EVENT_NAME", "")
    manual = event == "workflow_dispatch"
    force = env.get("FORCE", "").strip().lower() == "true"
    if manual and force:
        return True, "manual run with force", None
    schedule = env.get("SCHEDULE", "").strip()
    due = due_time(schedule, current) if event == "schedule" else None
    if due is None:
        # A manual run without force, or a schedule this guard does not know: check the time now.
        local = new_york_now(current)
        if not in_daily_window(current):
            return False, f"outside 06:00-08:59 New York (local hour {local.hour:02d})", None
        return True, "inside 06:00-08:59 New York", None
    due_local = new_york_now(due)
    expected = SUMMER_CRON if is_daylight_time(due_local) else WINTER_CRON
    if schedule != expected:
        return False, "the other season's cron does this day's run", None
    if not in_window(due_local):
        return False, f"cron due outside 06:00-08:59 New York (local {due_local:%H:%M})", None
    delay = current - due
    if delay > MAX_SCHEDULE_DELAY:
        return False, f"started {delay} after the cron was due; too late to catch up", None
    late = int(delay.total_seconds() // 60)
    return True, f"cron due {due_local:%Y-%m-%d %H:%M} New York, started {late} min late", due


def decide(env: Mapping[str, str], now: datetime | None = None) -> tuple[bool, str]:
    run, reason, _ = decide_run(env, now)
    return run, reason


def _append(path: str, line: str) -> None:
    with open(path, "a", encoding="utf-8") as handle:
        handle.write(line + "\n")


def main(env: Mapping[str, str] | None = None, now: datetime | None = None) -> int:
    values = os.environ if env is None else env
    run, reason, due = decide_run(values, now)
    print(f"Time-window guard: {'run' if run else 'skip'} ({reason})")
    output = values.get("GITHUB_OUTPUT")
    if output:
        _append(output, f"run={'true' if run else 'false'}")
    github_env = values.get("GITHUB_ENV")
    if github_env and run and due is not None:
        stamp = due.isoformat().replace("+00:00", "Z")
        _append(github_env, f"{SCHEDULED_AT_ENV}={stamp}")
        print(f"Steps use the due time {stamp} for their dates.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
