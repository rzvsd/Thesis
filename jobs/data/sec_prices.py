"""One share price a month from the SEC's "fails to deliver" files (docs/rebuild/DECISIONS.md, D18).

Twice a month the SEC publishes, for every US share with a late delivery that day, the closing price of the trading day
before. The files are public and may be shown with the SEC named. They arrive two to five weeks late and are not
corrected for share splits, so this module does it:

- A company is followed by its security number (CUSIP), not by its symbol: META was a fund's symbol until 2022. The
  number is licensed. It is used here to join the rows and is never stored, sent or logged.
- A sudden step that looks like a split counts as one only when the company's own reports say so (its share count moved
  the same way, or it named the split). Older prices are then divided by it.
- A large step that is neither a split nor, by an unchanged share count, a real move is not drawn as a crash: the
  prices start after it.

Pure functions only; run_sec_prices.py downloads and sends.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from functools import lru_cache
from typing import Iterable, Mapping
from urllib.parse import urljoin

from fund_tape import trading_day_before

LIST_URL = "https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data"
FILE_RE = re.compile(r'href="([^"]*?/cnsfails(\d{6})([ab])[^"/]*\.zip)"', re.IGNORECASE)
# Ordinary shares and share classes (BRK.B). Preferred shares, units and warrants (ABR.PD) have no price chart.
SHARE_RE = re.compile(r"^[A-Z]{1,5}(\.[A-C])?$")
# A step this large between two prices needs an explanation; one near a likely split ratio may have one.
STEP = 1.4
UNEXPLAINED_STEP = 1.8
# No share of a listed company moves this much in days: a spin-off, a mistake, or a split too new to be reported.
IMPOSSIBLE_STEP = 4
RATIO_TOLERANCE = 0.2
# Two prices further apart than this say nothing about one sudden step, unless the company reported a split.
MAX_STEP_DAYS = 10
MAX_NUMBER_GAP_DAYS = 45
# How far the share count may be off the split (companies also buy shares back), and off "nothing happened".
COUNT_TOLERANCE = 0.04
SAME_COUNT = 0.2
CLOSE_FIT = 0.05
CLOSE_COUNT = 0.022
# The same split does not come twice within these days unless the share count shows it.
REPEAT_DAYS = 370
# A company that writes 2 or 3 most likely split its shares; it does not mean one share for two or three.
MIN_INVERSE = 5
RATIOS = (1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50)
MIN_SPLIT_PRICE = 20
MIN_MONTHS = 12
# Six yearly reports and the month before the oldest: what a Deep Dive can be about.
DAY_PRICES = 2400

# (row day as YYYYMMDD, price)
Row = tuple[int, float]


@dataclass
class Rows:
    """The rows of one or more files that matter: by security number, and which numbers each symbol had."""

    by_number: dict[str, list[Row]] = field(default_factory=lambda: defaultdict(list))
    # symbol -> number -> [first day, last day]
    numbers: dict[str, dict[str, list[int]]] = field(default_factory=lambda: defaultdict(dict))

    def add(self, other: "Rows") -> None:
        for number, rows in other.by_number.items():
            self.by_number[number].extend(rows)
        for symbol, numbers in other.numbers.items():
            for number, (first, last) in numbers.items():
                span = self.numbers[symbol].setdefault(number, [first, last])
                span[0], span[1] = min(span[0], first), max(span[1], last)


@dataclass(frozen=True)
class Split:
    on: int
    # New shares for one old share; below 1 for a reverse split.
    ratio: float


def file_links(page: str) -> dict[str, str]:
    """"202611a" -> address, as the SEC's list page gives them. Folders and endings differ between years."""
    links: dict[str, str] = {}
    for href, month, half in FILE_RE.findall(page):
        links.setdefault(f"{month}{half.lower()}", urljoin(LIST_URL, href))
    return dict(sorted(links.items()))


def file_symbols(symbols: Iterable[str]) -> dict[str, str]:
    """Each ordinary share's symbol as the files write it: BRK.B is BRKB there."""
    known = set(symbols)
    # On Nasdaq a fifth letter W, R or U makes a warrant, a right or a unit of the company with the first four.
    return {
        s: s.replace(".", "") for s in known
        if SHARE_RE.match(s) and not (len(s) == 5 and s[-1] in "WRU" and s[:4] in known)
    }


def read_rows(lines: Iterable[bytes], symbols: frozenset[str], numbers: frozenset[str] = frozenset()) -> Rows:
    """The rows of one file for the wanted symbols and security numbers."""
    out = Rows()
    for line in lines:
        cells = line.split(b"|")
        if len(cells) < 6:
            continue
        symbol, number = cells[2].decode("latin-1").strip(), cells[1].decode("latin-1").strip()
        if symbol not in symbols and number not in numbers:
            continue
        try:
            day, price = int(cells[0]), float(cells[-1])
        except ValueError:
            continue  # the heading, the totals at the end, and "." for no price
        # A security that is not trading yet stands in the files at 0.01.
        if not number or not price > 0.01 or not 20000101 <= day <= 21001231:
            continue
        out.by_number[number].append((day, price))
        span = out.numbers[symbol].setdefault(number, [day, day])
        span[0], span[1] = min(span[0], day), max(span[1], day)
    return out


def _day(value: int) -> date:
    return date(value // 10000, value // 100 % 100, value % 100)


def _own_prices(rows: Iterable[Row]) -> list[Row]:
    """One number's prices, oldest first. Its first row can hold a made-up price (1.00 or 100.00) from before it traded."""
    out = sorted(set(rows))
    while len(out) > 1 and not 1 / UNEXPLAINED_STEP < out[0][1] / out[1][1] < UNEXPLAINED_STEP:
        out.pop(0)
    return out


def _joined(rows: Rows, symbol: str) -> tuple[list[Row], set[int]]:
    """Every price of the company that has the symbol now, oldest first, and the days on which its number changed.

    A company gets a new number with some splits and when it changes its legal form (Disney in 2019). The older number
    is joined when the symbol went on from one to the next within weeks; adjusted() then looks at the step between them.
    """
    numbers = rows.numbers.get(symbol)
    if not numbers:
        return [], set()
    order = sorted(numbers, key=lambda number: numbers[number][1])
    out = _own_prices(rows.by_number[order.pop()])
    changes: set[int] = set()
    while order:
        older = order.pop()
        before = [row for row in _own_prices(rows.by_number[older]) if row[0] < out[0][0]]
        if not before:
            continue
        if (_day(out[0][0]) - _day(before[-1][0])).days > MAX_NUMBER_GAP_DAYS:
            break
        changes.add(out[0][0])
        out = before + out
    return out, changes


def likely_ratios(step: float) -> list[float]:
    """The splits a price step may come from, closest first: a price that fell to a quarter is 4, one that rose tenfold
    is 0.1. The price also moves on its own, so several can fit; the company's reports decide."""
    near = [ratio for ratio in (*RATIOS, *(1 / r for r in RATIOS)) if abs(step / ratio - 1) <= RATIO_TOLERANCE]
    return sorted(near, key=lambda ratio: abs(step / ratio - 1))


def without_spikes(prices: list[Row]) -> list[Row]:
    """Leaves out a single price far above or below both its neighbours, which agree: a mistake in the file."""
    return [
        row for i, row in enumerate(prices)
        if not (0 < i < len(prices) - 1 and 1 / STEP < prices[i - 1][1] / prices[i + 1][1] < STEP and (
            row[1] > UNEXPLAINED_STEP * max(prices[i - 1][1], prices[i + 1][1])
            or row[1] * UNEXPLAINED_STEP < min(prices[i - 1][1], prices[i + 1][1])))
    ]


@dataclass(frozen=True)
class Step:
    on: int
    # The old price over the new one.
    size: float
    days: int
    before: float


def steps(prices: list[Row]) -> list[Step]:
    """The sudden steps in the prices, oldest first."""
    out = []
    for (day0, price0), (day1, price1) in zip(prices, prices[1:]):
        size = price0 / price1
        if not 1 / STEP < size < STEP:
            out.append(Step(day1, size, (_day(day1) - _day(day0)).days, price0))
    return out


class SplitEvidence:
    """What the companies' own reports say about splits: share counts by quarter, and splits they name."""

    def __init__(self) -> None:
        self._counts: dict[int, dict[str, float]] = defaultdict(dict)
        self._named: dict[int, dict[str, set[float]]] = defaultdict(lambda: defaultdict(set))

    def add_counts(self, quarter: str, rows: Iterable[Mapping[str, object]]) -> None:
        for row in rows:
            if isinstance(row.get("cik"), int) and isinstance(row.get("val"), (int, float)) and row["val"] > 0:
                self._counts[row["cik"]][quarter] = float(row["val"])  # type: ignore[index, arg-type]

    def add_named(self, quarter: str, rows: Iterable[Mapping[str, object]]) -> None:
        for row in rows:
            if isinstance(row.get("cik"), int) and isinstance(row.get("val"), (int, float)) and row["val"] > 0:
                self._named[row["cik"]][quarter].add(float(row["val"]))  # type: ignore[index, arg-type]

    def _around(self, cik: int, on: int) -> list[tuple[float, float]]:
        """Share counts before and after the day, at most three quarters apart."""
        near = [self._counts[cik].get(quarter) for quarter in quarters_around(on)]
        return [(b, a) for i, b in enumerate(near) for a in near[i + 1:i + 4] if a and b]

    def _confirms(self, cik: int, step: "Step", ratio: float) -> bool:
        """The share count changed as the split says."""
        if not any(abs(after / before / ratio - 1) < COUNT_TOLERANCE for before, after in self._around(cik, step.on)):
            return False
        if ratio < 1:
            return True
        counts = [self._counts[cik].get(quarter) for quarter in quarters_around(step.on)]
        first = next(count for count in counts if count)
        # Still the old count a quarter or more after the day: the new shares came later, from something else.
        return not any(count and abs(count / first - 1) < SAME_COUNT for count in counts[len(counts) // 2 + 1:])

    def _one_jump(self, cik: int, on: int, ratio: float) -> bool:
        """The first change of the share count is the split itself, not shares sold bit by bit."""
        counts = [count for quarter in quarters_around(on) if (count := self._counts[cik].get(quarter))]
        changed = next((count for count in counts if abs(count / counts[0] - 1) > CLOSE_COUNT), None)
        return changed is not None and abs(changed / counts[0] / ratio - 1) <= CLOSE_COUNT

    def _names(self, cik: int, step: "Step", ratio: float) -> bool:
        """The company's reports name this split. They write a 1-for-10 reverse split as 10 or as 0.1."""
        named = [value for quarter in quarters_around(step.on) for value in self._named[cik].get(quarter, ())]
        if any(abs(value / ratio - 1) < 0.02 for value in named):
            return True
        if not any(abs(value * ratio - 1) < 0.02 for value in named):
            return False
        return ratio > 1 or 1 / ratio >= MIN_INVERSE or not self.denies(cik, step.on)

    def split(self, cik: int, step: "Step", earlier: Iterable["Split"] = ()) -> float | None:
        """The split behind a price step, when the company's reports speak of one that fits. `earlier`: the splits
        found before this step."""
        ratios = likely_ratios(step.size)
        for ratio in ratios:
            if not self._names(cik, step, ratio):
                continue
            # A report names a split for a year. Another fall of that size, or one of a cheap share, needs the count too.
            repeated = any(s.ratio == ratio and (_day(step.on) - _day(s.on)).days < REPEAT_DAYS for s in earlier)
            if ratio < 1 or not (repeated or step.before < MIN_SPLIT_PRICE) or self._confirms(cik, step, ratio):
                return ratio
        for ratio in ratios:
            # Nobody splits a cheap share. A fall together with many new shares is a company raising money.
            if ratio > 1 and step.before < MIN_SPLIT_PRICE:
                continue
            # Three shares for two is also what a large sale of new shares looks like: then all must fit closely.
            if ratio == 1.5 and (abs(step.size / ratio - 1) > CLOSE_FIT or not self._one_jump(cik, step.on, ratio)):
                continue
            if self._confirms(cik, step, ratio):
                return ratio
        return None

    def denies(self, cik: int, on: int) -> bool:
        """The share count before and after the day is known and about the same: the price really moved."""
        pairs = self._around(cik, on)
        return bool(pairs) and all(abs(a / b - 1) < SAME_COUNT for b, a in pairs)


def quarter_of(day: int) -> tuple[int, int]:
    return day // 10000, (day // 100 % 100 - 1) // 3 + 1


def quarters_around(day: int, reach: int = 2) -> list[str]:
    year, quarter = quarter_of(day)
    index = year * 4 + quarter - 1
    return [f"{i // 4}Q{i % 4 + 1}" for i in range(index - reach, index + reach + 1)]


def _odd(step: Step, new_number: bool, evidence: SplitEvidence, cik: int) -> bool:
    """A step that must not be drawn as a rise or a fall of the price."""
    if step.days > MAX_NUMBER_GAP_DAYS:
        return False
    if new_number or not 1 / IMPOSSIBLE_STEP < step.size < IMPOSSIBLE_STEP:
        # With a new number: another company, or one that gave a part of itself away.
        return True
    if 1 / UNEXPLAINED_STEP < step.size < UNEXPLAINED_STEP or step.days > MAX_STEP_DAYS:
        return False
    return not evidence.denies(cik, step.on)


def adjusted(
    prices: list[Row], cik: int, evidence: SplitEvidence, changes: frozenset[int] | set[int] = frozenset(),
) -> tuple[list[Row], list[Split]]:
    """The prices on today's share count, from after the last step that nothing explains."""
    start, splits = 0, []
    days = [day for day, _ in prices]
    for step in steps(prices):
        ratio = evidence.split(cik, step, splits)
        if ratio is not None:
            splits.append(Split(step.on, ratio))
            continue
        if _odd(step, step.on in changes, evidence, cik):
            start = bisect_right(days, step.on) - 1
            splits = []
    out = []
    for day, price in prices[start:]:
        factor = 1.0
        for split in splits:
            if day < split.on:
                factor *= split.ratio
        out.append((day, price / factor))
    return out, splits


@lru_cache(maxsize=None)
def _priced_on(day: int) -> date:
    return trading_day_before(_day(day))


def monthly(prices: list[Row], months: int = 121) -> list[tuple[str, float]]:
    """The last price of each month as (day of the price, price), oldest first. A row holds the price of the day before."""
    by_month: dict[tuple[int, int], tuple[str, float]] = {}
    for day, price in prices:
        priced = _priced_on(day)
        by_month[priced.year, priced.month] = (priced.isoformat(), round(price, 4))
    return [by_month[key] for key in sorted(by_month)][-months:]


def day_text(prices: list[Row], days: int = DAY_PRICES) -> str:
    """Every price of the last years in one short text: "2026-10-30 270.37;3 269.05" is the first day and its price, then
    the days since the one before and the price."""
    by_day: dict[date, float] = {}
    for day, price in prices:
        by_day[_priced_on(day)] = price
    if not by_day:
        return ""
    newest = max(by_day)
    kept = [day for day in sorted(by_day) if (newest - day).days <= days]
    before = None
    out = []
    for day in kept:
        price = f"{by_day[day]:.{2 if by_day[day] >= 10 else 4}f}".rstrip("0").rstrip(".")
        if float(price) > 0:
            out.append(f"{(day - before).days if before else day.isoformat()} {price}")
            before = day
    return ";".join(out)


@dataclass(frozen=True)
class CompanyPrices:
    symbol: str
    points: list[tuple[str, float]]
    splits: list[tuple[str, float]]
    days: str = ""


def company_prices(rows: Rows, symbol: str, name: str, cik: int, evidence: SplitEvidence) -> CompanyPrices | None:
    """None when there are not twelve months of prices. `name` is the symbol in the files (file_symbols)."""
    joined, changes = _joined(rows, name)
    prices, splits = adjusted(without_spikes(joined), cik, evidence, changes)
    points = monthly(prices)
    if len(points) < MIN_MONTHS:
        return None
    # The day of the first price on the new share count, not the day of its row: the server compares it with days of prices.
    named = [(_priced_on(s.on).isoformat(), round(s.ratio, 6)) for s in splits]
    return CompanyPrices(symbol, points, named, day_text(prices))
