# Copied from apps/data-openbb/src/prices.py (keep tested logic). The provider sits behind PRICE_PROVIDER.
"""Provider-agnostic end-of-day (EOD) price interface.

Every Thesis price consumer (Pulse followed-name rows, contrarian alerts,
kill-switch price rules, Deep Dive valuation ratios and DCF spot) reads prices
through GET /v1/market/eod-prices on this service. No other path may fetch prices.

PRICE_PROVIDER selects the adapter. The default is "none": every ticker comes
back unavailable, so consumers keep their hide-when-missing behavior.

The licensed provider is pending an owner decision
(Decisions/ph7/ph7_ADR-001-licensed-eod-price-provider.md). To add one:

1. Write an adapter class with a ``name`` and a ``fetch_eod(tickers)`` method
   that returns ``{ticker: EodPrice}`` for the tickers it found. Leave out
   tickers it has no close for. Raise on transport or auth failure.
2. Read the vendor key from PRICE_PROVIDER_API_KEY. Never commit keys.
3. Register the class in ``ADAPTERS`` under the PRICE_PROVIDER value.

Template::

    class ExampleVendorAdapter:
        name = "example_vendor"

        def __init__(self) -> None:
            self.api_key = os.environ["PRICE_PROVIDER_API_KEY"]

        def fetch_eod(self, tickers: list[str]) -> dict[str, EodPrice]:
            rows = ...  # one batched call to the vendor's EOD endpoint
            return {
                row["symbol"]: EodPrice(
                    close=row["close"],
                    previous_close=row.get("prev_close"),
                    as_of=row["date"],
                    currency=row.get("currency"),
                )
                for row in rows
            }
"""

from __future__ import annotations

import json
import math
import os
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any, Protocol
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from market_time import is_us_trading_day, previous_us_trading_day

DEFAULT_PRICE_PROVIDER = "none"
MAX_TICKERS = 50
TICKER_PATTERN = re.compile(r"^[A-Z][A-Z0-9.-]{0,9}$")


@dataclass(frozen=True)
class EodPrice:
    close: float
    as_of: str  # trading date (YYYY-MM-DD) of the close
    previous_close: float | None = None
    currency: str | None = None


class PriceAdapter(Protocol):
    name: str

    def fetch_eod(self, tickers: list[str]) -> dict[str, EodPrice]: ...


class NoPriceAdapter:
    name = "none"

    def fetch_eod(self, tickers: list[str]) -> dict[str, EodPrice]:
        return {}


MASSIVE_BASE_URL = "https://api.massive.com"
MASSIVE_TIMEOUT_SECONDS = 30


def _massive_http_get(url: str) -> dict[str, Any]:
    request = Request(url, headers={"Accept": "application/json", "User-Agent": "thesis-prices/1.0"})
    with urlopen(request, timeout=MASSIVE_TIMEOUT_SECONDS) as response:
        return json.loads(response.read().decode("utf-8"))


class MassiveAdapter:
    """Massive (formerly Polygon.io) grouped daily bars: one call returns every US stock's close for a day.

    Chosen by Razvan on 2026-12-02 for testing only: the free Basic plan is end-of-day, 5 calls a minute and
    licensed for individual use, so it must be replaced by a display-licensed plan before paying subscribers
    see prices (Decisions/ph7 ADR-001, P1). The free plan serves a day only after midnight New York time, so
    the adapter asks for the last trading day before today, never today. Two calls a run: that day (the close)
    and the trading day before it (the previous close, for the day's change).
    """

    name = "massive"

    def __init__(
        self,
        api_key: str | None = None,
        http_get: Callable[[str], dict[str, Any]] = _massive_http_get,
        now: Callable[[], datetime] | None = None,
        base_url: str | None = None,
    ) -> None:
        key = (api_key if api_key is not None else os.environ.get("PRICE_PROVIDER_API_KEY", "")).strip()
        if not key:
            raise ValueError("PRICE_PROVIDER_API_KEY is required for PRICE_PROVIDER=massive")
        self._key = key
        self._http_get = http_get
        self._now = now
        self._base = (base_url or os.environ.get("MASSIVE_API_BASE_URL") or MASSIVE_BASE_URL).rstrip("/")
        self._days: dict[str, dict[str, float]] = {}
        self._pinned: tuple[str, str] | None = None

    def pin_dates(self, now: datetime | None = None) -> tuple[str, str]:
        """Fixes this run's (market date, previous market date) once, so the closes fetched and the dates they are
        stored under can never disagree (a run crossing New York midnight, or a caller passing its own clock)."""
        if self._pinned is None:
            self._pinned = (self.market_date(now), self.previous_market_date(now))
        return self._pinned

    def market_date(self, now: datetime | None = None) -> str:
        """The day whose closes this adapter returns: the last US trading day before today in New York."""
        return previous_us_trading_day(now or (self._now() if self._now else None)).isoformat()

    def previous_market_date(self, now: datetime | None = None) -> str:
        day = date.fromisoformat(self.market_date(now)) - timedelta(days=1)
        for _ in range(15):
            if is_us_trading_day(day):
                return day.isoformat()
            day -= timedelta(days=1)
        raise RuntimeError("no US trading day found in the 15 days before the market date")

    def closes_on(self, day: str) -> dict[str, float]:
        """Every US stock's close on [day] (YYYY-MM-DD), split-adjusted, by upper-case ticker; cached per run."""
        if day not in self._days:
            query = urlencode({"adjusted": "true", "include_otc": "false", "apiKey": self._key})
            try:
                body = self._http_get(f"{self._base}/v2/aggs/grouped/locale/us/market/stocks/{day}?{query}")
            except Exception as error:  # never let the key reach a log line through the URL
                raise RuntimeError(f"Massive grouped daily request for {day} failed: {type(error).__name__}") from None
            status = str(body.get("status", "")).upper()
            if status not in ("OK", "DELAYED"):
                raise RuntimeError(f"Massive grouped daily for {day} answered status {status or 'missing'}")
            closes: dict[str, float] = {}
            for row in body.get("results") or []:
                if not isinstance(row, dict):
                    continue
                ticker = str(row.get("T", "")).strip().upper()
                close = row.get("c")
                if ticker and isinstance(close, (int, float)) and math.isfinite(close) and close > 0:
                    closes[ticker] = float(close)
            self._days[day] = closes
        return self._days[day]

    def fetch_eod(self, tickers: list[str]) -> dict[str, EodPrice]:
        day, previous_day = self.pin_dates()
        today = self.closes_on(day)
        try:
            before = self.closes_on(previous_day)
        except Exception:  # the day's change is optional; the close alone still helps
            before = {}
        found: dict[str, EodPrice] = {}
        for ticker in tickers:
            # Class shares: the board says BRK.B, Massive says BRK.B too, but accept BRK-B spellings as well.
            close = today.get(ticker) or today.get(ticker.replace("-", "."))
            if close is None:
                continue
            previous = before.get(ticker) or before.get(ticker.replace("-", "."))
            found[ticker] = EodPrice(close=close, as_of=day, previous_close=previous, currency="USD")
        return found


ADAPTERS: dict[str, Callable[[], PriceAdapter]] = {
    "none": NoPriceAdapter,
    "massive": MassiveAdapter,
}


def resolve_price_adapter(provider: str | None = None) -> PriceAdapter:
    name = (
        (provider if provider is not None else os.environ.get("PRICE_PROVIDER", ""))
        .strip()
        .lower()
    )
    factory = ADAPTERS.get(name or DEFAULT_PRICE_PROVIDER)
    if factory is None:
        raise ValueError(f"unknown PRICE_PROVIDER: {name}")
    return factory()


def parse_tickers(raw: str | None) -> list[str]:
    tickers: list[str] = []
    for part in (raw or "").split(","):
        ticker = part.strip().upper()
        if not ticker:
            continue
        if not TICKER_PATTERN.match(ticker):
            raise ValueError(f"invalid ticker: {ticker}")
        if ticker not in tickers:
            tickers.append(ticker)
    if not tickers:
        raise ValueError("tickers query parameter is required")
    if len(tickers) > MAX_TICKERS:
        raise ValueError(f"at most {MAX_TICKERS} tickers are allowed per request")
    return tickers


def build_eod_prices_payload(
    tickers: list[str], adapter: PriceAdapter
) -> tuple[dict[str, Any], str | None]:
    """Return the payload and, when the provider call failed, the error message."""
    error_message: str | None = None
    if adapter.name == DEFAULT_PRICE_PROVIDER:
        missing_reason = "price_provider_not_configured"
        found: dict[str, EodPrice] = {}
    else:
        missing_reason = "price_not_found"
        try:
            found = adapter.fetch_eod(tickers)
        except Exception as error:  # provider failure must degrade to "unavailable"
            missing_reason = "price_provider_error"
            error_message = str(error)
            found = {}

    prices: list[dict[str, Any]] = []
    for ticker in tickers:
        price = found.get(ticker)
        if price is None:
            prices.append(
                {"ticker": ticker, "available": False, "reason": missing_reason}
            )
            continue
        entry: dict[str, Any] = {
            "ticker": ticker,
            "available": True,
            "close": price.close,
            "as_of": price.as_of,
            "provider": adapter.name,
        }
        if price.previous_close is not None:
            entry["previous_close"] = price.previous_close
        if price.currency is not None:
            entry["currency"] = price.currency
        prices.append(entry)

    return {
        "provider": adapter.name,
        "price_type": "end_of_day",
        "prices": prices,
    }, error_message
