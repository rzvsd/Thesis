"""The news tests read every feed, publisher feeds included. Live they are off (news_ingest.publisher_headlines_enabled)."""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _publisher_feeds_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("NEWS_PUBLISHER_HEADLINES", "licensed")
