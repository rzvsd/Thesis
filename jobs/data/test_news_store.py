"""The news store calls: run_news.py, and the Pulse job reading its window back (audit NG8). No network."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import json
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request

import pytest

import news_ingest
import news_store
import run_news
import run_pulse
from api_client import ApiClient
from fake_api import make_client
from retry import RetryPolicy

LIVE_ENV = {
    "DATA_OPENBB_FIXTURE_MODE": "false",
    "MARKET_PULSE_TICKERS": "AAPL",
    "NEWS_PUBLISHER_HEADLINES": "licensed",
}
NOW = datetime(2026, 3, 13, 12, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def fresh_news_limiters() -> None:
    news_ingest._LIMITERS.clear()


def article(link: str, title: str, published_at: str) -> dict[str, Any]:
    return news_ingest.build_article(
        source_key="fed-press", source_name="Federal Reserve", rights="official_public", url=link, title=title,
        published_at=published_at, retrieved_at="2026-03-13T12:00:00Z",
    )


def feed_loader(source: news_ingest.ApprovedSource, requested_date: str) -> str:
    if source.key != "fed-press":
        raise news_ingest.SourceFetchError("down")
    return (
        '<rss version="2.0"><channel>'
        "<item><title>Fed holds rates</title><link>https://example.test/a</link>"
        "<pubDate>Fri, 13 Mar 2026 08:15:00 GMT</pubDate></item>"
        "<item><title>Too old</title><link>https://example.test/old</link>"
        "<pubDate>Sun, 01 Mar 2026 08:15:00 GMT</pubDate></item>"
        "</channel></rss>"
    )


def no_filings(url: str, *, headers: dict[str, str]) -> dict[str, Any]:
    return {"name": "Apple Inc.", "filings": {"recent": {"form": []}}}


def test_run_news_reads_followed_tickers_and_stores_items_and_source_results(monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[list[str]] = []

    def fake_reader(tickers: list[str], env: Any = None, **kwargs: Any) -> Any:
        asked.append(list(tickers))
        return lambda keep, retrieved_at: ([], {"source": "sec-edgar-filings", "ok": True, "article_count": 0})

    monkeypatch.setattr(run_news, "filings_reader", fake_reader)

    def handler(method: str, path: str, body: Any) -> tuple[int, Any]:
        if path == "/internal/data/price-tickers":
            return 200, {"tickers": ["MSFT", "bad ticker", "NVDA"]}
        return 200, {"status": "ok", "stored": len(body["items"])}

    client, transport = make_client(handler)
    assert run_news.main(client, NOW, LIVE_ENV, source_loader=feed_loader) == 0
    assert asked == [["MSFT", "NVDA", "AAPL"]]
    assert [call["path"] for call in transport.calls] == ["/internal/data/price-tickers", "/internal/news/ingest"]
    posted = transport.calls[1]["body"]
    # Three days back from now: the item of 1 March is outside.
    assert [item["title"] for item in posted["items"]] == ["Fed holds rates"]
    assert len(posted["sources"]) == 8
    assert posted["sources"][0] == {
        "source": "fed-press", "ok": True, "article_count": 1, "newest_item_at": "2026-03-13T08:15:00Z",
    }
    assert posted["sources"][1]["error_code"] == "PROVIDER_OUTAGE"


def test_run_news_fails_when_nothing_could_be_read_but_still_reports_the_sources(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(run_news, "filings_reader", lambda tickers, env=None, **kw: (
        lambda keep, retrieved_at: ([], {"source": "sec-edgar-filings", "ok": False, "article_count": 0,
                                         "error_code": "PROVIDER_OUTAGE"})
    ))

    def down(source: news_ingest.ApprovedSource, requested_date: str) -> str:
        raise news_ingest.SourceFetchError("down")

    client, transport = make_client(lambda method, path, body: (200, {"tickers": [], "stored": 0}))
    assert run_news.main(client, NOW, LIVE_ENV, source_loader=down) == 1
    posted = transport.calls[1]["body"]
    assert posted["items"] == [] and len(posted["sources"]) == 8


def test_run_news_does_nothing_in_fixture_mode() -> None:
    client, transport = make_client(lambda method, path, body: (500, {}))
    assert run_news.main(client, NOW, {}) == 0
    assert transport.calls == []


def test_stale_source_is_one_that_answers_with_only_old_items() -> None:
    sources = [
        {"source": "fresh", "ok": True, "article_count": 0, "newest_item_at": "2026-03-10T00:00:00Z"},
        {"source": "old", "ok": True, "article_count": 0, "newest_item_at": "2026-02-20T00:00:00Z"},
        {"source": "down", "ok": False, "article_count": 0, "error_code": "PROVIDER_OUTAGE"},
        {"source": "empty", "ok": True, "article_count": 0},
    ]
    assert run_news.stale_sources(sources, NOW) == ["old"]
    assert run_news.lookback_days({"NEWS_LOOKBACK_DAYS": "7"}) == 7
    assert run_news.lookback_days({"NEWS_LOOKBACK_DAYS": "99"}) == 3


def test_post_news_sends_chunks_and_the_sources_once() -> None:
    client, transport = make_client(lambda method, path, body: (200, {"stored": len(body["items"])}))
    items = [article(f"https://example.test/{index}", f"Item {index}", "2026-03-13T08:00:00Z") for index in range(501)]
    assert news_store.post_news(client, items, [{"source": "fed-press", "ok": True, "article_count": 501}]) == 501
    bodies = [call["body"] for call in transport.calls]
    assert [len(body["items"]) for body in bodies] == [500, 1]
    assert "sources" in bodies[0] and "sources" not in bodies[1]


def test_pulse_window_is_fresh_headlines_plus_what_the_store_holds() -> None:
    fresh_item = article("https://example.test/a", "Fed holds rates", "2026-03-13T08:15:00Z")
    earlier = article("https://example.test/b", "Seen at noon yesterday", "2026-03-12T16:00:00Z")
    fresh = {"ok": True, "data": [fresh_item], "error_flag": False, "provider": "approved-sources",
             "sources": [{"source": "fed-press", "ok": True, "article_count": 1}]}

    def handler(method: str, path: str, body: Any) -> tuple[int, Any]:
        if method == "POST":
            return 200, {"stored": len(body["items"])}
        return 200, {"items": [fresh_item, earlier]}

    client, transport = make_client(handler)
    merged = news_store.with_stored_news(client, fresh, "2026-03-12T10:30:00.000Z", "2026-03-13T10:31:00.000Z")
    assert merged["ok"] is True and [item["title"] for item in merged["data"]] == ["Fed holds rates", "Seen at noon yesterday"]
    assert transport.calls[0]["body"] == {"items": [fresh_item], "sources": fresh["sources"]}
    assert transport.calls[1]["path"] == (
        "/internal/news?since=2026-03-06T10%3A31%3A00Z&until=2026-03-13T10%3A31%3A00.000Z&limit=500"
    )
    merged.pop("week")  # ours, beside the service response
    news_ingest.validate_response(merged)


def test_the_week_has_the_official_headlines_before_the_window_and_no_filings() -> None:
    on_monday = article("https://example.test/mon", "Fed news of Monday", "2026-03-09T16:00:00Z")
    filing = {**article("https://example.test/f", "Apple filed", "2026-03-10T16:00:00Z"), "source_key": "sec-edgar-filings"}
    client, transport = make_client(lambda *_: (200, {"stored": 0, "items": [filing, on_monday]}))
    fresh = {"ok": True, "data": [], "error_flag": False, "sources": []}
    result = news_store.with_stored_news(client, fresh, "2026-03-12T10:30:00.000Z", "2026-03-13T10:31:00.000Z")
    assert result["data"] == []
    assert [item["title"] for item in result["week"]] == ["Fed news of Monday"]
    assert "since=2026-03-06T10%3A31%3A00Z" in transport.calls[-1]["path"]


def test_a_busy_week_of_filings_does_not_push_the_official_headlines_out(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(news_store, "LIST_LIMIT", 3)
    filings = [
        {**article(f"https://example.test/f{hour}", f"Filing {hour}", f"2026-03-12T{hour:02d}:00:00Z"), "source_key": "sec-edgar-filings"}
        for hour in range(9, 16)
    ]
    release = article("https://example.test/fed", "Fed holds rates", "2026-03-10T18:00:00Z")
    stored = sorted([*filings, release], key=lambda item: item["published_at"], reverse=True)

    def handler(method: str, path: str, body: Any) -> tuple[int, Any]:
        query = {key: values[0] for key, values in parse_qs(urlsplit(path).query).items()}
        rows = [item for item in stored if query["since"] <= item["published_at"] <= query["until"]]
        return 200, {"items": rows[: int(query["limit"])]}

    client, transport = make_client(handler)
    items = news_store.read_news(client, "2026-03-06T12:00:00Z", "2026-03-13T12:00:00Z")
    assert items == stored
    assert len(transport.calls) == 4


def test_stored_publisher_headlines_stay_out_of_the_pulse_without_a_licence() -> None:
    official = article("https://example.test/a", "Fed holds rates", "2026-03-13T08:15:00Z")
    publisher = {**article("https://example.test/w", "Stocks slip", "2026-03-12T16:00:00Z"), "source_key": "wsj-markets"}
    fresh = {"ok": True, "data": [], "error_flag": False, "provider": "approved-sources", "sources": []}
    window = ("2026-03-12T10:30:00.000Z", "2026-03-13T10:31:00.000Z")

    def titles(env: dict[str, str]) -> list[str]:
        client, _ = make_client(lambda method, path, body: (200, {"stored": 0, "items": [official, publisher]}))
        return [item["title"] for item in news_store.with_stored_news(client, fresh, *window, env=env)["data"]]

    assert titles({}) == ["Fed holds rates"]
    assert titles({"NEWS_PUBLISHER_HEADLINES": "licensed"}) == ["Fed holds rates", "Stocks slip"]


def test_pulse_uses_stored_headlines_when_the_fresh_read_was_an_outage() -> None:
    earlier = article("https://example.test/b", "Seen at noon yesterday", "2026-03-12T16:00:00Z")
    outage = {"ok": False, "data": [], "error_flag": True, "error_code": "PROVIDER_OUTAGE",
              "error_message": "Approved source unavailable; returning empty list.",
              "sources": [{"source": "fed-press", "ok": False, "article_count": 0, "error_code": "PROVIDER_OUTAGE"}]}

    client, transport = make_client(lambda method, path, body: (200, {"stored": 0, "items": [earlier]}))
    merged = news_store.with_stored_news(client, outage, "2026-03-12T10:30:00.000Z", "2026-03-13T10:31:00.000Z")
    assert merged["ok"] is True and merged["error_flag"] is False and "error_code" not in merged
    assert [item["title"] for item in merged["data"]] == ["Seen at noon yesterday"]
    # The failed source results are still stored, so the store knows the feed was down.
    assert transport.calls[0]["body"] == {"items": [], "sources": outage["sources"]}

    # Nothing stored either: the outage stays an outage.
    client, _ = make_client(lambda method, path, body: (200, {"stored": 0, "items": []}))
    assert news_store.with_stored_news(client, outage, "2026-03-12T10:30:00.000Z", "2026-03-13T10:31:00.000Z") == outage


def test_pulse_keeps_the_fresh_headlines_when_the_store_cannot_be_reached() -> None:
    fresh = {"ok": True, "data": [article("https://example.test/a", "Fed holds rates", "2026-03-13T08:15:00Z")],
             "error_flag": False, "sources": []}
    client, _ = make_client(lambda method, path, body: (404, {"error": "not_found"}))
    assert news_store.with_stored_news(client, fresh, "2026-03-12T10:30:00.000Z", "2026-03-13T10:31:00.000Z") == fresh


def test_pulse_main_goes_through_the_store_in_live_mode_only(monkeypatch: pytest.MonkeyPatch) -> None:
    fresh_item = article("https://example.test/a", "Fed holds rates", "2026-03-13T08:15:00Z")

    def fake_build_body(now: Any = None, env: Any = None, early: bool = False) -> dict[str, Any]:
        return {"cycle_start": "2026-03-12T10:30:00.000Z", "cycle_end": "2026-03-13T10:31:00.000Z",
                "inputs": {"companies": {}, "first_party": {},
                           "news": {"ok": True, "data": [fresh_item], "error_flag": False, "sources": []}}}

    monkeypatch.setattr(run_pulse, "build_body", fake_build_body)
    earlier = article("https://example.test/b", "Seen earlier", "2026-03-12T16:00:00Z")

    def handler(method: str, path: str, body: Any) -> tuple[int, Any]:
        if path == "/internal/pulse/dispatch":
            return 202, {"job": {"job_id": "j1", "status": "complete"}}
        return 200, {"stored": 1, "items": [earlier]}

    client, transport = make_client(handler)
    assert run_pulse.main(client, None, LIVE_ENV) == 0
    paths = [call["path"].split("?")[0] for call in transport.calls]
    assert paths == ["/internal/news/ingest", "/internal/news", "/internal/pulse/dispatch"]
    sent = transport.calls[2]["body"]["inputs"]["news"]["data"]
    assert [item["title"] for item in sent] == ["Fed holds rates", "Seen earlier"]

    client, transport = make_client(handler)
    assert run_pulse.main(client, None, {}) == 0  # fixture mode
    assert [call["path"] for call in transport.calls] == ["/internal/pulse/dispatch"]


class StallingStore:
    """A transport on a fake clock: the news store never answers, the Pulse dispatch does."""

    def __init__(self) -> None:
        self.now = 0.0
        self.calls: list[tuple[str, float]] = []
        self.bodies: list[Any] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds

    def __call__(self, request: Request, timeout: float) -> tuple[int, dict[str, str], bytes]:
        path = request.full_url.split("/api", 1)[1].split("?")[0]
        self.calls.append((path, timeout))
        if path.startswith("/internal/news"):
            self.now += timeout
            raise TimeoutError("stalled")
        self.bodies.append(json.loads(request.data.decode("utf-8")))
        return 202, {}, json.dumps({"job": {"job_id": "j1", "status": "complete"}}).encode("utf-8")

    def client(self) -> ApiClient:
        return ApiClient(
            base_url="https://example.invalid/functions/v1/api", token="test-token-value", transport=self,
            clock=self.clock, sleep=self.sleep, step_timeout=240.0,
            policy=RetryPolicy(max_attempts=4, base_delay_seconds=1.0, jitter=0),
        )


def test_a_stalled_news_store_leaves_the_pulse_dispatch_its_full_time(monkeypatch: pytest.MonkeyPatch) -> None:
    fresh_item = article("https://example.test/a", "Fed holds rates", "2026-03-13T08:15:00Z")

    def fake_build_body(now: Any = None, env: Any = None, early: bool = False) -> dict[str, Any]:
        return {"cycle_start": "2026-03-12T10:30:00.000Z", "cycle_end": "2026-03-13T10:31:00.000Z",
                "inputs": {"companies": {}, "first_party": {},
                           "news": {"ok": True, "data": [fresh_item], "error_flag": False, "sources": []}}}

    monkeypatch.setattr(run_pulse, "build_body", fake_build_body)
    store = StallingStore()
    assert run_pulse.main(store.client(), None, LIVE_ENV) == 0
    # The store got its own short budget and no more.
    store_time = sum(timeout for path, timeout in store.calls if path.startswith("/internal/news"))
    assert store_time <= news_store.STORE_BUDGET_SECONDS + 1
    assert store.now <= news_store.STORE_BUDGET_SECONDS + 5
    # The dispatch still went out, with the fresh headlines and a full request timeout.
    path, timeout = store.calls[-1]
    assert path == "/internal/pulse/dispatch" and timeout == 160.0
    assert [item["title"] for item in store.bodies[0]["inputs"]["news"]["data"]] == ["Fed holds rates"]


def test_run_news_stores_what_it_read_even_when_reading_used_up_the_step_time(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = {"now": 0.0}

    def handler(method: str, path: str, body: Any) -> tuple[int, Any]:
        if path == "/internal/data/price-tickers":
            return 200, {"tickers": ["AAPL"]}
        return 200, {"stored": len(body["items"])}

    def slow_feeds(source: news_ingest.ApprovedSource, requested_date: str) -> str:
        clock["now"] += 100.0  # seven feeds: far past the 240 second step budget
        return feed_loader(source, requested_date)

    client, transport = make_client(handler, clock=lambda: clock["now"], step_timeout=240.0)
    monkeypatch.setattr(run_news, "filings_reader", lambda tickers, env=None: news_ingest_reader_none)
    assert run_news.main(client, NOW, LIVE_ENV, source_loader=slow_feeds) == 0
    assert clock["now"] > 240.0
    ingest = [call for call in transport.calls if call["path"] == "/internal/news/ingest"]
    assert len(ingest) == 1 and [item["title"] for item in ingest[0]["body"]["items"]] == ["Fed holds rates"]


def news_ingest_reader_none(keep: Any, retrieved_at: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    return [], {"source": "sec-edgar-filings", "ok": True, "article_count": 0}


def test_the_news_job_makes_the_early_issue_only_in_the_morning_and_not_with_test_data(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[Any] = []
    monkeypatch.setattr(run_pulse, "main", lambda **kwargs: calls.append(kwargs) or 0)
    morning = datetime(2026, 12, 29, 4, 31, tzinfo=timezone.utc)
    assert run_news.early_pulse(morning, LIVE_ENV) == 0
    assert [call["early"] for call in calls] == [True]
    run_news.early_pulse(datetime(2026, 12, 29, 16, 15, tzinfo=timezone.utc), LIVE_ENV)
    run_news.early_pulse(morning, {**LIVE_ENV, "DATA_OPENBB_FIXTURE_MODE": "true"})
    assert len(calls) == 1
