"""Closing prices from IEX's free historical files (HIST, feed TOPS 1.6). See docs/rebuild/DECISIONS.md D8.

IEX publishes one gzip'd network capture per trading day, usually the next morning. It is free, needs no account and
may be shown with "Data provided for free by IEX" and a link to its terms (IEX_TERMS_URL).

One file is around 10 GB, so it is never written to disk: it is read as a stream, unpacked piece by piece, and only
the trades of the wanted symbols are kept. The rest is passed over.

What a close is here: the last trade on the IEX exchange in the regular session that may set the last sale price
(not extended hours, not an odd lot). It can differ by a cent or so from the closing price of the fund's home market.
Prices are as traded: not adjusted for dividends or splits.

TOPS trade report, 38 bytes, little endian, with its length in front of it:
  type "T" (1) | sale condition flags (1) | time in ns since 1970 UTC (8) | symbol (8, padded with spaces)
  | size (4) | price x 10,000 (8) | trade id (8)
A trade break (type "B") has the same layout and takes a trade back.
"""

from __future__ import annotations

import re
import struct
import queue
import threading
import time
import zlib as standard_zlib
from collections import deque
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Callable, Iterable, Iterator, Mapping
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from joblog import log

try:  # more than twice as fast; the file is 30 to 60 GB unpacked
    from isal import isal_zlib as zlib
except ImportError:
    zlib = standard_zlib

# Where IEX's own download page links to: https://www.iex.io/products/equities/market-data-connectivity/pcaps
FILE_URL = "https://marketdata.iex.io/equities/pcaps/{year}/{month}/{day}_IEXTP1_TOPS1.6.pcap.gz"
IEX_TERMS_URL = "https://www.iex.io/legal/hist-data-terms"
IEX_ATTRIBUTION = "Data provided for free by IEX"
USER_AGENT = "Thesis data job"

READ_BYTES = 1 << 20
CONNECT_TIMEOUT_SECONDS = 60
MAX_RECONNECTS = 5

MESSAGE_BYTES = 38
FLAG_EXTENDED_HOURS = 0x40
FLAG_ODD_LOT = 0x20
# How many trades to remember per symbol, so a trade break can fall back to the trade before it.
REMEMBERED_TRADES = 64
# A last trade this long before the last trade of the session is too old to call a close.
MAX_CLOSE_AGE_SECONDS = 15 * 60


class IexFileError(RuntimeError):
    """The day's file is missing, damaged or not what it should be."""


@dataclass(frozen=True)
class HistFile:
    day: str  # YYYY-MM-DD
    url: str
    size: int


@dataclass(frozen=True)
class Close:
    symbol: str
    price: float
    traded_at: str  # ISO, UTC
    trades: int


def _head(url: str) -> Mapping[str, str]:
    request = Request(url, method="HEAD", headers={"user-agent": USER_AGENT})
    with urlopen(request, timeout=CONNECT_TIMEOUT_SECONDS) as response:  # noqa: S310 - fixed https URL
        return dict(response.headers.items())


def tops_file(day: date, head: Callable[[str], Mapping[str, str]] = _head) -> HistFile | None:
    """The day's TOPS 1.6 file, or None when IEX has not published it (yet)."""
    url = FILE_URL.format(year=day.strftime("%Y"), month=day.strftime("%m"), day=day.strftime("%Y%m%d"))
    try:
        headers = {name.lower(): value for name, value in head(url).items()}
    except HTTPError as error:
        if error.code == 404:
            return None
        raise
    size = headers.get("content-length", "0")
    return HistFile(day.isoformat(), url, int(size) if size.isdigit() else 0)


def _open_at(url: str, offset: int) -> Any:
    headers = {"user-agent": USER_AGENT}
    if offset:
        headers["range"] = f"bytes={offset}-"
    return urlopen(Request(url, headers=headers), timeout=CONNECT_TIMEOUT_SECONDS)  # noqa: S310 - host checked


def download(
    url: str,
    open_at: Callable[[str, int], Any] = _open_at,
    sleep: Callable[[float], None] = time.sleep,
) -> Iterator[bytes]:
    """The file's bytes in order. A dropped connection goes on where it stopped."""
    offset = 0
    total: int | None = None
    drops = 0
    while True:
        try:
            with open_at(url, offset) as response:
                if offset and getattr(response, "status", 206) != 206:
                    raise IexFileError("the server cannot continue a download")
                if total is None:
                    length = response.headers.get("content-length")
                    total = int(length) if length else None
                while chunk := response.read(READ_BYTES):
                    offset += len(chunk)
                    yield chunk
            if total is None or offset >= total:
                return
            raise ConnectionError("the connection closed early")
        except HTTPError as error:
            if error.code < 500 and error.code != 429:
                raise
            reason: Exception = error
        except (URLError, ConnectionError, TimeoutError) as error:
            reason = error
        drops += 1
        if drops > MAX_RECONNECTS:
            raise IexFileError("the download kept dropping") from reason
        log("WARN", "IEX download dropped; going on from the same place", attempt=drops,
            megabytes=offset // 1_000_000, error_type=type(reason).__name__)
        sleep(2.0 * drops)


def ahead(chunks: Iterable[bytes], pieces: int = 128) -> Iterator[bytes]:
    """The same chunks, read by a second thread, so that waiting for the network and unpacking overlap."""
    waiting: queue.Queue[bytes | BaseException | None] = queue.Queue(maxsize=pieces)
    stopped = threading.Event()

    def put(item: bytes | BaseException | None) -> bool:
        while not stopped.is_set():
            try:
                waiting.put(item, timeout=1)
                return True
            except queue.Full:
                continue
        return False

    def read() -> None:
        try:
            for chunk in chunks:
                if not put(chunk):
                    return
            put(None)
        except BaseException as error:  # noqa: BLE001 - handed to the reader, which raises it
            put(error)

    threading.Thread(target=read, daemon=True).start()
    try:
        while (item := waiting.get()) is not None:
            if isinstance(item, BaseException):
                raise item
            yield item
    finally:
        stopped.set()


def unpack(chunks: Iterable[bytes]) -> Iterator[bytes]:
    """Gzip to plain bytes. A file may hold several gzip parts one after another."""
    unpacker = zlib.decompressobj(wbits=31)
    started = False
    for chunk in chunks:
        while chunk:
            started = True
            plain = unpacker.decompress(chunk)
            if plain:
                yield plain
            if not unpacker.eof:
                break
            chunk = unpacker.unused_data
            unpacker = zlib.decompressobj(wbits=31)
            started = False
    if started:
        raise IexFileError("the file ends in the middle")


class CloseBook:
    """Keeps the last trades of the wanted symbols while the day goes by."""

    def __init__(self, day: str, symbols: Iterable[str]) -> None:
        wanted = sorted({symbol.strip().upper() for symbol in symbols})
        if not wanted or any(not re.fullmatch(r"[A-Z][A-Z.+=-]{0,7}", symbol) for symbol in wanted):
            raise ValueError("symbols must be plain tickers")
        self.day = day
        names = b"|".join(re.escape(symbol.ljust(8).encode("ascii")) for symbol in wanted)
        # The two bytes in front are the message length. Length, type and symbol together do not occur by chance,
        # so there is no need to walk through every packet of the capture.
        self._pattern = re.compile(
            rb"\x26\x00([TB])(.)(.{8})(" + names + rb")(.{4})(.{8})(.{8})", re.DOTALL
        )
        self._tail = b""
        self._trades: dict[str, deque[tuple[int, int, int]]] = {}
        self._count: dict[str, int] = {}
        start = datetime.fromisoformat(day).replace(tzinfo=timezone.utc).timestamp()
        # A New York trading day lies well inside [00:00 UTC, 06:00 UTC of the next day).
        self._from_ns, self._to_ns = int(start * 1e9), int((start + 30 * 3600) * 1e9)

    def feed(self, plain: bytes) -> None:
        data = self._tail + plain
        done = 0
        for match in self._pattern.finditer(data):
            done = match.end()
            self._take(match)
        # A message can be cut by the end of a piece, so its first bytes go in front of the next piece.
        self._tail = data[max(done, len(data) - MESSAGE_BYTES - 1):]

    def _take(self, match: re.Match[bytes]) -> None:
        kind, flags = match[1], match[2][0]
        when = struct.unpack("<q", match[3])[0]
        symbol = match[4].decode("ascii").strip()
        price, trade_id = struct.unpack("<qq", match[6] + match[7])
        if not self._from_ns <= when < self._to_ns or price <= 0:
            return
        kept = self._trades.setdefault(symbol, deque(maxlen=REMEMBERED_TRADES))
        if kind == b"B":
            remaining = [trade for trade in kept if trade[2] != trade_id]
            if len(remaining) != len(kept):
                self._count[symbol] -= 1
                self._trades[symbol] = deque(remaining, maxlen=REMEMBERED_TRADES)
            return
        if flags & (FLAG_EXTENDED_HOURS | FLAG_ODD_LOT):
            return
        kept.append((when, price, trade_id))
        self._count[symbol] = self._count.get(symbol, 0) + 1

    def closes(self) -> list[Close]:
        """The closes of the symbols that traded near the end of the session, by symbol."""
        last = {symbol: trades[-1] for symbol, trades in self._trades.items() if trades}
        if not last:
            return []
        session_end = max(when for when, _, _ in last.values())
        out = []
        for symbol, (when, price, _) in sorted(last.items()):
            if (session_end - when) / 1e9 > MAX_CLOSE_AGE_SECONDS:
                log("WARN", "IEX last trade too old for a close", symbol=symbol)
                continue
            traded_at = datetime.fromtimestamp(when / 1e9, timezone.utc).isoformat(timespec="milliseconds")
            out.append(Close(symbol, round(price / 10_000, 4), traded_at.replace("+00:00", "Z"), self._count[symbol]))
        return out


def read_closes(file: HistFile, symbols: Iterable[str], chunks: Iterable[bytes] | None = None) -> list[Close]:
    book = CloseBook(file.day, symbols)
    for plain in unpack(ahead(download(file.url)) if chunks is None else chunks):
        book.feed(plain)
    return book.closes()
