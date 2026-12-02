"""The SEC company list loader (run_ticker_registry.py). No network: a fixture and a fake api."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError

import pytest

import run_ticker_registry
from fake_api import make_client
from source_common import ProviderIntegrationError

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "registry" / "company_tickers_exchange.json"
NOW = datetime(2026, 12, 6, 23, 0, tzinfo=timezone.utc)


def fixture() -> dict[str, Any]:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_parse_keeps_nyse_nasdaq_rows_one_per_registry_symbol() -> None:
    rows, skipped = run_ticker_registry.parse_sec_list(fixture())
    symbols = [row["symbol"] for row in rows]
    # Sent as the SEC writes them; the api stores BRK-B as BRK.B.
    assert symbols == ["AAPL", "MSFT", "NVDA", "BRK-B", "BRK-A", "KO", "JPM", "GOOGL"]
    # OTC, Cboe, no exchange, a digit in the symbol, and the second AAPL.
    assert skipped == 5
    assert rows[0] == {"symbol": "AAPL", "company_name": "Apple Inc.", "exchange": "NASDAQ", "cik": 320193}
    assert rows[3]["exchange"] == "NYSE"


def test_parse_rejects_a_payload_without_fields() -> None:
    with pytest.raises(ProviderIntegrationError):
        run_ticker_registry.parse_sec_list({"data": []})
    with pytest.raises(ProviderIntegrationError):
        run_ticker_registry.parse_sec_list({"fields": ["cik", "name"], "data": []})


def test_registry_symbol_and_user_agent() -> None:
    assert run_ticker_registry.registry_symbol(" brk-b ") == "BRK.B"
    assert run_ticker_registry.user_agent({}) == run_ticker_registry.DEFAULT_USER_AGENT
    # The SEC wants a contact in the agent: the fallback carries a placeholder one.
    assert "@" in run_ticker_registry.DEFAULT_USER_AGENT
    assert run_ticker_registry.user_agent({"SEC_USER_AGENT": "  "}) == run_ticker_registry.DEFAULT_USER_AGENT
    assert run_ticker_registry.user_agent({"SEC_USER_AGENT": "App ops@example.test"}) == "App ops@example.test"


def test_sync_posts_batches_with_one_synced_at_then_finalizes() -> None:
    def handler(method: str, path: str, body: dict[str, Any] | None) -> tuple[int, Any]:
        if path.endswith("/ingest"):
            return 200, {"status": "ok", "upserted": len(body["rows"]), "skipped": 0}
        return 200, {"status": "ok", "active": body["expected_count"], "delisted": 2}

    client, transport = make_client(handler)
    result = run_ticker_registry.sync(client, fixture(), now=NOW, batch_size=3, min_rows=1)
    assert result == {"rows": 8, "skipped": 5, "upserted": 8, "delisted": 2}
    paths = [call["path"] for call in transport.calls]
    assert paths == [run_ticker_registry.INGEST_ROUTE] * 3 + [run_ticker_registry.FINALIZE_ROUTE]
    stamps = {call["body"]["synced_at"] for call in transport.calls}
    assert stamps == {"2026-12-06T23:00:00.000Z"}
    assert [len(call["body"]["rows"]) for call in transport.calls[:3]] == [3, 3, 2]
    assert transport.calls[3]["body"]["expected_count"] == 8


def test_sync_sends_nothing_when_the_list_is_short() -> None:
    client, transport = make_client(lambda method, path, body: (200, {}))
    with pytest.raises(ProviderIntegrationError):
        run_ticker_registry.sync(client, fixture(), now=NOW)
    assert transport.calls == []


def test_main_dry_run_and_file_need_no_api(tmp_path: Path) -> None:
    copy = tmp_path / "list.json"
    copy.write_text(FIXTURE.read_text(encoding="utf-8"), encoding="utf-8")
    assert run_ticker_registry.main(["--dry-run", "--file", str(copy)], env={}) == 0
    assert run_ticker_registry.main(["--dry-run"], env={}, fetch=lambda _env: fixture()) == 0


def test_main_fails_cleanly_when_finalize_refuses() -> None:
    big = {"fields": ["cik", "name", "ticker", "exchange"],
           "data": [[i + 1, f"Co {i}", f"Q{chr(65 + i // 676 % 26)}{chr(65 + i // 26 % 26)}{chr(65 + i % 26)}", "NYSE"]
                    for i in range(1200)]}

    def handler(method: str, path: str, body: dict[str, Any] | None) -> tuple[int, Any]:
        if path.endswith("/ingest"):
            return 200, {"status": "ok", "upserted": len(body["rows"]), "skipped": 0}
        return 409, {"error": "registry_incomplete", "error_message": "short"}

    client, transport = make_client(handler)
    code = run_ticker_registry.run("ticker-registry", lambda: run_ticker_registry.main([], env={}, client=client,
                                                                                       fetch=lambda _env: big))
    assert code == 1
    assert len(transport.calls) == 3  # two batches, then the refused finalize


def test_fetch_retries_then_reports_outage(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    def fake_urlopen(request: Any, timeout: float) -> Any:
        calls.append(request.get_header("User-agent"))
        raise HTTPError(request.full_url, 503, "busy", {}, None)  # type: ignore[arg-type]

    monkeypatch.setattr(run_ticker_registry, "urlopen", fake_urlopen)
    with pytest.raises(ProviderIntegrationError):
        run_ticker_registry.fetch_sec_list({"SEC_USER_AGENT": "Test agent"}, sleep=lambda _s: None)
    assert calls == ["Test agent"] * 3
