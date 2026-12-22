"""The filing sweep calls (filings_sweep.py). No network."""

from __future__ import annotations

from typing import Any

import filings_sweep
from fake_api import make_client
from script_main import EXIT_FAILED, EXIT_OK


def answers(*bodies: dict[str, Any]) -> Any:
    queue = list(bodies)

    def handler(method: str, path: str, body: Any) -> tuple[int, Any]:
        assert (method, path) == ("POST", "/internal/filings/sweep")
        return 200, queue.pop(0) if len(queue) > 1 else queue[0]

    return handler


def test_sweep_calls_until_nothing_is_left() -> None:
    client, transport = make_client(answers(
        {"companies": 40, "unavailable": 0, "alerts": 2, "more": True},
        {"companies": 3, "unavailable": 1, "alerts": 0, "more": False},
    ))
    assert filings_sweep.main(client) == EXIT_OK
    assert len(transport.calls) == 2


def test_sweep_stops_after_the_call_limit() -> None:
    client, transport = make_client(answers({"companies": 40, "unavailable": 0, "alerts": 0, "more": True}))
    assert filings_sweep.main(client) == EXIT_OK
    assert len(transport.calls) == filings_sweep.MAX_CALLS


def test_sweep_fails_only_when_no_company_could_be_read() -> None:
    client, _ = make_client(answers({"companies": 0, "unavailable": 5, "alerts": 0, "more": False}))
    assert filings_sweep.main(client) == EXIT_FAILED
    client, _ = make_client(answers({"companies": 0, "unavailable": 0, "alerts": 0, "more": False}))
    assert filings_sweep.main(client) == EXIT_OK
