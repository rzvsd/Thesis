from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pytest

import _paths  # noqa: F401
import guard
import run_step
from daily_steps import DAILY_STEPS, pulse_cycle_window
from fake_api import make_client
from runner import PaginationError, Step, StepContext, post_paginated, run_step as run_one, summarize
from weekly_steps import WEEKLY_STEPS


def utc(*args: int) -> datetime:
    return datetime(*args, tzinfo=timezone.utc)


def ctx_for(tmp_path: Path, now: datetime | None = None) -> StepContext:
    return StepContext(now=now or utc(2026, 11, 23, 11, 30), state_dir=tmp_path)


# ------------------------------------------------------------------ pagination


def test_pagination_follows_cursor_until_done() -> None:
    pages = iter([{"evaluated": 2, "next_cursor": "c1"}, {"evaluated": 3, "next_cursor": "c2"}, {"evaluated": 1}])
    client, transport = make_client(lambda method, path, body: (200, next(pages)))
    result = post_paginated(client, "/internal/monitor/recompute", {"as_of": "2026-11-23"})
    assert len(result) == 3
    assert [call["body"] for call in transport.calls] == [
        {"as_of": "2026-11-23"},
        {"as_of": "2026-11-23", "cursor": "c1"},
        {"as_of": "2026-11-23", "cursor": "c2"},
    ]
    assert summarize(result)["evaluated"] == 6


def test_pagination_cap_stops_endless_routes() -> None:
    counter = {"n": 0}

    def handler(method: str, path: str, body: Any) -> tuple[int, dict[str, Any]]:
        counter["n"] += 1
        return 200, {"next_cursor": f"c{counter['n']}"}

    client, transport = make_client(handler)
    with pytest.raises(PaginationError):
        post_paginated(client, "/internal/x", {}, max_pages=5)
    assert len(transport.calls) == 5


def test_pagination_repeated_cursor_stops() -> None:
    client, transport = make_client(lambda method, path, body: (200, {"next_cursor": "same"}))
    with pytest.raises(PaginationError):
        post_paginated(client, "/internal/x", {}, max_pages=10)
    assert len(transport.calls) == 2


def test_empty_or_null_cursor_ends() -> None:
    client, transport = make_client(lambda method, path, body: (200, {"next_cursor": None}))
    assert len(post_paginated(client, "/internal/x", {})) == 1


def test_summarize_ignores_non_counts() -> None:
    summary = summarize([{"status": "ok", "attempted": 2, "user_ids": ["u1"], "flag": True, "failed": False}])
    assert summary == {"pages": 1, "status": "ok", "attempted": 2}


# ------------------------------------------------------------------ daily steps


def test_daily_order_and_bodies_match_old_scheduler() -> None:
    enabled = [name for name, step in DAILY_STEPS.items() if step.enabled]
    assert enabled == [
        "earnings-war-room",
        "kill-switch",
        "cross-name",
        "monitor-recompute",
        "freshness-decay",
        "earnings-preview",
        "contrarian",
        "research-state-refresh",
    ]
    # Pulse runs as jobs/data/run_pulse.py (it sends fetched inputs), not as a route step.
    assert "pulse-dispatch" not in DAILY_STEPS
    assert "deep-dive-precompute" not in DAILY_STEPS


def test_war_room_fallback_users_feed_earnings_preview(tmp_path: Path) -> None:
    pages = iter([{"phase": "auto", "fallback_user_ids": ["u1", "u2"], "next_cursor": "p2"},
                  {"fallback_user_ids": ["u2", "u3"]}])
    client, _ = make_client(lambda method, path, body: (200, next(pages)))
    ctx = ctx_for(tmp_path)
    run_one(DAILY_STEPS["earnings-war-room"], client, ctx)

    client2, transport2 = make_client(lambda method, path, body: (200, {"attempted": 0}))
    run_one(DAILY_STEPS["earnings-preview"], client2, ctx)
    assert transport2.calls[0]["body"] == {"user_ids": ["u1", "u2", "u3"]}


def test_earnings_preview_without_war_room_state_sends_empty(tmp_path: Path) -> None:
    client, transport = make_client(lambda method, path, body: (200, {}))
    run_one(DAILY_STEPS["earnings-preview"], client, ctx_for(tmp_path))
    assert transport.calls[0]["body"] == {"user_ids": []}


def test_signal_source_bodies(tmp_path: Path) -> None:
    client, transport = make_client(lambda method, path, body: (200, {}))
    for name in ("kill-switch", "cross-name"):
        run_one(DAILY_STEPS[name], client, ctx_for(tmp_path))
    assert [call["body"] for call in transport.calls] == [{"signal_source": "daily"}] * 2


def test_disabled_step_makes_no_call(tmp_path: Path) -> None:
    client, transport = make_client(lambda method, path, body: (200, {}))
    step = Step(name="off", route="/internal/x", enabled=False, disabled_reason="test")
    assert run_one(step, client, ctx_for(tmp_path)) == {"skipped": True}
    assert transport.calls == []


def test_pulse_cycle_window_across_dst_change() -> None:
    # Monday 2026-11-02 06:30 EST; the day before (Sunday) 06:30 was already EST (DST ended Nov 1 02:00).
    window = pulse_cycle_window(utc(2026, 11, 2, 11, 30))
    assert window == {"cycle_start": "2026-11-01T11:30:00.000Z", "cycle_end": "2026-11-02T11:30:00.000Z"}
    # Summer: 06:30 EDT is 10:30 UTC.
    assert pulse_cycle_window(utc(2026, 7, 15, 10, 30))["cycle_start"] == "2026-07-14T10:30:00.000Z"


# ------------------------------------------------------------------ weekly steps


def test_coherence_runs_only_in_first_week(tmp_path: Path) -> None:
    client, transport = make_client(lambda method, path, body: (200, {"status": "ok"}))
    second_week = ctx_for(tmp_path, utc(2026, 11, 8, 23, 0))
    assert run_one(WEEKLY_STEPS["conviction-coherence"], client, second_week) == {"skipped": True}
    first_week = ctx_for(tmp_path, utc(2026, 11, 1, 23, 0))
    run_one(WEEKLY_STEPS["conviction-coherence"], client, first_week)
    assert [call["path"] for call in transport.calls] == ["/internal/conviction/coherence/evaluate"]


def test_coherence_force_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FORCE_COHERENCE", "true")
    client, transport = make_client(lambda method, path, body: (200, {}))
    run_one(WEEKLY_STEPS["conviction-coherence"], client, ctx_for(tmp_path, utc(2026, 11, 15, 23, 0)))
    assert len(transport.calls) == 1


# ------------------------------------------------------------------ CLI exit codes


def test_cli_unknown_step_exits_2() -> None:
    assert run_step.main(["no-such-step"]) == 2
    assert run_step.main([]) == 2


def test_cli_failure_exits_1(tmp_path: Path) -> None:
    client, _ = make_client(lambda method, path, body: (500, {}))
    assert run_step.main(["contrarian"], client=client, ctx=ctx_for(tmp_path)) == 1


def test_cli_pagination_cap_exits_1(tmp_path: Path) -> None:
    counter = {"n": 0}

    def handler(method: str, path: str, body: Any) -> tuple[int, dict[str, Any]]:
        counter["n"] += 1
        return 200, {"next_cursor": str(counter["n"])}

    client, transport = make_client(handler)
    assert run_step.main(["monitor-recompute"], client=client, ctx=ctx_for(tmp_path)) == 1
    assert len(transport.calls) == 50


def test_cli_missing_secrets_exits_2(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("THESIS_API_URL", raising=False)
    monkeypatch.delenv("THESIS_INTERNAL_TOKEN", raising=False)
    assert run_step.main(["contrarian"]) == 2


def test_cli_success(tmp_path: Path) -> None:
    client, _ = make_client(lambda method, path, body: (200, {"status": "ok"}))
    assert run_step.main(["weekly-digest"], client=client, ctx=ctx_for(tmp_path)) == 0


# ------------------------------------------------------------------ time-window guard


@pytest.mark.parametrize(
    "now,expected",
    [
        (utc(2026, 7, 15, 10, 30), True),  # summer cron 10:30 UTC = 06:30 EDT
        (utc(2026, 7, 15, 11, 30), True),  # summer second cron = 07:30 EDT, still inside
        (utc(2026, 1, 14, 10, 30), False),  # winter first cron = 05:30 EST
        (utc(2026, 1, 14, 11, 30), True),  # winter second cron = 06:30 EST
        (utc(2026, 3, 9, 10, 30), True),  # day after DST starts (Mar 8): EDT
        (utc(2026, 11, 2, 10, 30), False),  # day after DST ends (Nov 1): EST
        (utc(2026, 11, 2, 11, 30), True),
    ],
)
def test_guard_scheduled_runs(now: datetime, expected: bool) -> None:
    assert guard.decide({"GITHUB_EVENT_NAME": "schedule"}, now)[0] is expected


SUMMER = "30 10 * * 1-5"
WINTER = "30 11 * * 1-5"


@pytest.mark.parametrize(
    "now,schedule,expected",
    [
        (utc(2026, 7, 15, 10, 30), SUMMER, True),
        (utc(2026, 7, 15, 11, 30), WINTER, False),  # 07:30 EDT, but the summer cron owns the day
        (utc(2026, 7, 15, 11, 50), SUMMER, True),  # summer cron delayed by 80 minutes
        (utc(2026, 1, 14, 10, 30), SUMMER, False),
        (utc(2026, 1, 14, 11, 30), WINTER, True),
        (utc(2026, 11, 2, 11, 30), WINTER, True),
        (utc(2026, 3, 9, 10, 30), SUMMER, True),
        (utc(2026, 3, 9, 11, 30), WINTER, False),
    ],
)
def test_guard_runs_only_the_season_cron(now: datetime, schedule: str, expected: bool) -> None:
    env = {"GITHUB_EVENT_NAME": "schedule", "SCHEDULE": schedule}
    assert guard.decide(env, now)[0] is expected


def test_guard_manual_force_skips_check() -> None:
    night = utc(2026, 1, 14, 3, 0)
    assert guard.decide({"GITHUB_EVENT_NAME": "workflow_dispatch", "FORCE": "true"}, night)[0] is True
    assert guard.decide({"GITHUB_EVENT_NAME": "workflow_dispatch", "FORCE": "false"}, night)[0] is False
    # force has no effect on a scheduled run
    assert guard.decide({"GITHUB_EVENT_NAME": "schedule", "FORCE": "true"}, night)[0] is False


def test_guard_writes_github_output(tmp_path: Path) -> None:
    output = tmp_path / "out.txt"
    guard.main({"GITHUB_EVENT_NAME": "schedule", "GITHUB_OUTPUT": str(output)}, utc(2026, 1, 14, 10, 30))
    guard.main({"GITHUB_EVENT_NAME": "schedule", "GITHUB_OUTPUT": str(output)}, utc(2026, 1, 14, 11, 30))
    assert output.read_text() == "run=false\nrun=true\n"


# ------------------------------------------------------------------ late scheduled runs
# GitHub started the 1 Dec runs at 08:11 and 09:17 UTC on 2 Dec (about 22 hours late), and the old
# start-time check skipped both. The guard now judges a scheduled run by when its cron was due.


@pytest.mark.parametrize(
    "now,schedule,expected,due",
    [
        # winter (EST): the 11:30 UTC cron owns the day, however late it starts
        (utc(2026, 12, 2, 9, 17), WINTER, True, utc(2026, 12, 1, 11, 30)),
        (utc(2026, 12, 2, 8, 11), SUMMER, False, None),
        (utc(2026, 11, 30, 23, 35), WINTER, True, utc(2026, 11, 30, 11, 30)),
        (utc(2026, 12, 1, 0, 13), SUMMER, False, None),
        (utc(2026, 11, 24, 20, 46), WINTER, True, utc(2026, 11, 24, 11, 30)),
        # summer (EDT): the 10:30 UTC cron owns the day
        (utc(2026, 7, 15, 22, 0), SUMMER, True, utc(2026, 7, 15, 10, 30)),
        (utc(2026, 7, 16, 9, 0), SUMMER, True, utc(2026, 7, 15, 10, 30)),
        (utc(2026, 7, 15, 22, 0), WINTER, False, None),
        # Friday's cron started on Saturday or Monday morning still belongs to Friday
        (utc(2026, 12, 5, 14, 0), WINTER, True, utc(2026, 12, 4, 11, 30)),
        (utc(2026, 12, 7, 6, 0), WINTER, True, utc(2026, 12, 4, 11, 30)),
        # DST change days: the due time decides the season
        (utc(2026, 3, 9, 20, 0), SUMMER, True, utc(2026, 3, 9, 10, 30)),
        (utc(2026, 3, 9, 20, 0), WINTER, False, None),
        (utc(2026, 11, 2, 20, 0), WINTER, True, utc(2026, 11, 2, 11, 30)),
        (utc(2026, 11, 2, 20, 0), SUMMER, False, None),
        # on time still works
        (utc(2026, 12, 2, 11, 30), WINTER, True, utc(2026, 12, 2, 11, 30)),
    ],
)
def test_guard_runs_late_season_cron(now: datetime, schedule: str, expected: bool, due: datetime | None) -> None:
    run, _reason, got_due = guard.decide_run({"GITHUB_EVENT_NAME": "schedule", "SCHEDULE": schedule}, now)
    assert run is expected
    assert got_due == due


def test_guard_one_working_run_per_due_day() -> None:
    """Each weekday's two crons, started at any delay under a day, give exactly one run per due day."""
    from datetime import timedelta

    for season_day, season in ((utc(2026, 12, 1), WINTER), (utc(2026, 7, 14), SUMMER)):
        due_days: list[datetime] = []
        for cron in (SUMMER, WINTER):
            hour = 10 if cron == SUMMER else 11
            for delay_minutes in range(0, 23 * 60, 37):
                start = season_day.replace(hour=hour, minute=30) + timedelta(minutes=delay_minutes)
                run, _reason, due = guard.decide_run({"GITHUB_EVENT_NAME": "schedule", "SCHEDULE": cron}, start)
                assert run is (cron == season)
                if run:
                    assert due is not None
                    due_days.append(due)
        assert {due.date() for due in due_days} == {season_day.date()}


def test_guard_unknown_schedule_falls_back_to_start_time() -> None:
    env = {"GITHUB_EVENT_NAME": "schedule", "SCHEDULE": "0 3 * * *"}
    assert guard.decide_run(env, utc(2026, 12, 2, 22, 0))[0] is False
    assert guard.decide_run(env, utc(2026, 12, 2, 12, 0))[0] is True


def test_guard_writes_due_time_to_github_env(tmp_path: Path) -> None:
    output = tmp_path / "out.txt"
    github_env = tmp_path / "env.txt"
    base = {"GITHUB_EVENT_NAME": "schedule", "GITHUB_OUTPUT": str(output), "GITHUB_ENV": str(github_env)}
    guard.main({**base, "SCHEDULE": SUMMER}, utc(2026, 12, 2, 8, 11))
    guard.main({**base, "SCHEDULE": WINTER}, utc(2026, 12, 2, 9, 17))
    assert output.read_text() == "run=false\nrun=true\n"
    assert github_env.read_text() == "THESIS_SCHEDULED_AT=2026-12-01T11:30:00Z\n"


def test_guard_manual_run_writes_no_due_time(tmp_path: Path) -> None:
    github_env = tmp_path / "env.txt"
    guard.main({"GITHUB_EVENT_NAME": "workflow_dispatch", "FORCE": "true", "GITHUB_ENV": str(github_env)},
               utc(2026, 12, 2, 20, 0))
    assert not github_env.exists()


def test_late_run_uses_due_day_dates(monkeypatch: pytest.MonkeyPatch) -> None:
    """A run due Tue 1 Dec 06:30 New York but started at 04:17 New York on 2 Dec fills the 1 Dec day."""
    import run_macro
    import run_pulse
    import run_prices
    from market_time import run_clock

    started = utc(2026, 12, 2, 9, 17)
    env = {"THESIS_SCHEDULED_AT": "2026-12-01T11:30:00Z", "DATA_OPENBB_FIXTURE_MODE": "true"}
    clock = run_clock(env, started)
    assert clock == utc(2026, 12, 1, 11, 30)
    assert run_macro.build_body(clock, env)["market_date"] == "2026-11-30"
    window = pulse_cycle_window(clock)
    assert window["cycle_start"] == "2026-11-30T11:30:00.000Z"
    assert window["cycle_end"] == "2026-12-01T11:30:00.000Z"
    # the entry points read the variable themselves when no time is passed in
    import market_time

    monkeypatch.setattr(market_time, "now_utc", lambda: started)
    pulse_bodies: list[Any] = []
    monkeypatch.setattr(run_pulse, "build_body", lambda now, _env: pulse_bodies.append(now) or 1 / 0)
    with pytest.raises(ZeroDivisionError):
        run_pulse.main(make_client(lambda *_: (200, {}))[0], None, env)
    assert pulse_bodies == [utc(2026, 12, 1, 11, 30)]
    macro_client, macro_calls = make_client(lambda *_: (200, {"status": "created"}))
    assert run_macro.main(macro_client, None, env) == 0
    assert macro_calls.calls[0]["body"]["market_date"] == "2026-11-30"
    # prices read live closes, so they keep the real clock: at 04:17 on 2 Dec the last close is 1 Dec

    def handler(method: str, path: str, body: Any) -> tuple[int, dict[str, Any]]:
        return (200, {"tickers": ["AAPL"]}) if method == "GET" else (200, {"status": "ok"})

    client, transport = make_client(handler)
    assert run_prices.main(client, None, env) == 0
    assert [call["body"]["market_date"] for call in transport.calls if call["method"] == "POST"] == ["2026-12-01"]


def test_guard_delay_of_a_day_or_more_is_filed_under_the_next_day() -> None:
    """Documented limit: with no record of past runs, a start after the next weekday's due time
    belongs to that next day. Seen delays are 9-22 hours."""
    env = {"GITHUB_EVENT_NAME": "schedule", "SCHEDULE": WINTER}
    assert guard.decide_run(env, utc(2026, 12, 2, 11, 29))[2] == utc(2026, 12, 1, 11, 30)
    assert guard.decide_run(env, utc(2026, 12, 2, 12, 0))[2] == utc(2026, 12, 2, 11, 30)
    # Friday's run started Monday before 11:30 UTC is still Friday's
    assert guard.decide_run(env, utc(2026, 12, 7, 11, 29))[2] == utc(2026, 12, 4, 11, 30)


def test_guard_skipped_run_writes_no_due_time(tmp_path: Path) -> None:
    github_env = tmp_path / "env.txt"
    guard.main({"GITHUB_EVENT_NAME": "schedule", "SCHEDULE": SUMMER, "GITHUB_ENV": str(github_env)},
               utc(2026, 12, 2, 8, 11))
    assert not github_env.exists()
