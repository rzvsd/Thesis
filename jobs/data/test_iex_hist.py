"""iex_hist.py and run_iex.py, on small captures made here. No network."""

from __future__ import annotations

import gzip
import struct
from datetime import date, datetime, timezone
from email.message import Message
from io import BytesIO
from typing import Any, Iterator
from urllib.error import HTTPError

import pytest

import iex_hist
import run_iex
from fake_api import make_client
from fund_tape import FUND_SYMBOLS
from iex_hist import Close, CloseBook, HistFile, IexFileError, ahead, download, read_closes, tops_file, unpack

DAY = "2026-12-22"
FILE = HistFile(DAY, "https://marketdata.iex.io/x.pcap.gz", 100)
LIVE_ENV = {"DATA_OPENBB_FIXTURE_MODE": "false"}
WEDNESDAY_MORNING = datetime(2026, 12, 23, 9, 15, tzinfo=timezone.utc)


def report(symbol: str, price: float, clock: str, trade_id: int = 1, flags: int = 0, kind: bytes = b"T") -> bytes:
    """One TOPS trade report with its length in front, as IEX sends it."""
    when = int(datetime.fromisoformat(f"{DAY}T{clock}+00:00").timestamp()) * 1_000_000_000
    body = kind + bytes([flags]) + struct.pack("<q", when) + symbol.ljust(8).encode()
    return struct.pack("<H", 38) + body + struct.pack("<iqq", 100, round(price * 10_000), trade_id)


def closes_of(*messages: bytes, symbols: tuple[str, ...] = ("SPY", "XLF"), piece: int = 7) -> list[Close]:
    plain = b"\x00noise".join([b"", *messages, b""])
    packed = gzip.compress(plain[:50]) + gzip.compress(plain[50:])  # a file may be several gzip parts
    return read_closes(FILE, symbols, [packed[i:i + piece] for i in range(0, len(packed), piece)])


@pytest.mark.parametrize("piece", [1, 7, 10_000])
def test_the_close_is_the_last_regular_trade(piece: int) -> None:
    closes = closes_of(
        report("SPY", 727.0, "20:59:00", 1),
        report("SPY", 728.62, "20:59:59", 2),
        report("SPY", 729.5, "20:59:59", 3, flags=iex_hist.FLAG_ODD_LOT),
        report("SPY", 730.0, "21:30:00", 4, flags=iex_hist.FLAG_EXTENDED_HOURS),
        report("SPYG", 99.0, "20:59:59", 5),  # another symbol that starts the same
        report("XLF", 55.23, "20:58:00", 6),
        piece=piece,
    )
    assert closes == [
        Close("SPY", 728.62, "2026-12-22T20:59:59.000Z", 2),
        Close("XLF", 55.23, "2026-12-22T20:58:00.000Z", 1),
    ]


def test_a_trade_that_was_taken_back_does_not_count() -> None:
    closes = closes_of(
        report("SPY", 728.62, "20:59:58", 1), report("SPY", 72.0, "20:59:59", 2),
        report("SPY", 72.0, "20:59:59", 2, kind=b"B"),
    )
    assert [(c.price, c.trades) for c in closes] == [(728.62, 1)]


def test_a_fund_that_stopped_trading_early_has_no_close() -> None:
    assert [c.symbol for c in closes_of(report("SPY", 728.62, "20:59:59"), report("XLF", 55.0, "19:00:00"))] == ["SPY"]


def test_bad_files_and_symbols_are_refused() -> None:
    packed = gzip.compress(report("SPY", 1, "20:59:59") * 50)
    with pytest.raises(IexFileError):
        read_closes(FILE, ("SPY",), [packed[:-10]])
    with pytest.raises(ValueError):
        CloseBook(DAY, ["SP Y"])
    assert list(unpack([])) == []


class Response(BytesIO):
    def __init__(self, data: bytes, total: int, status: int = 206) -> None:
        super().__init__(data)
        self.headers = {"content-length": str(total)}
        self.status = status


def test_a_dropped_download_goes_on_where_it_stopped() -> None:
    offsets: list[int] = []

    def open_at(url: str, offset: int) -> Any:
        offsets.append(offset)
        return Response(b"abcdefghij"[offset:offset + 4], 10)

    assert b"".join(download(FILE.url, open_at, sleep=lambda _: None)) == b"abcdefghij"
    assert offsets == [0, 4, 8]
    with pytest.raises(IexFileError):  # a server that starts again from the top would repeat bytes
        list(download(FILE.url, lambda url, offset: Response(b"abc", 10, 200), sleep=lambda _: None))


def test_reading_ahead_hands_over_errors() -> None:
    def broken() -> Iterator[bytes]:
        yield b"a"
        raise IexFileError("gone")

    chunks = ahead(broken())
    assert next(chunks) == b"a"
    with pytest.raises(IexFileError):
        next(chunks)


def test_the_file_of_a_day() -> None:
    asked: list[str] = []

    def head(url: str) -> dict[str, str]:
        asked.append(url)
        if "20261223" in url:
            raise HTTPError(url, 404, "Not Found", Message(), None)
        return {"Content-Length": "8377000000"}

    file = tops_file(date(2026, 12, 22), head)
    assert file == HistFile(DAY, asked[0], 8_377_000_000)
    assert asked[0].endswith("/equities/pcaps/2026/12/20261222_IEXTP1_TOPS1.6.pcap.gz")
    assert tops_file(date(2026, 12, 23), head) is None


# ---- The job ----


def run_job(answer: dict[str, Any], published: tuple[str, ...], funds: int = len(FUND_SYMBOLS)) -> tuple[int, list[Any]]:
    read: list[str] = []

    def find(day: date) -> HistFile | None:
        return HistFile(day.isoformat(), "x", 1) if day.isoformat() in published else None

    def closes(file: HistFile, symbols: tuple[str, ...]) -> list[Close]:
        read.append(file.day)
        return [Close(symbol, 10.5, f"{file.day}T21:00:00.000Z", 5) for symbol in symbols[:funds]]

    client, transport = make_client(lambda method, path, body: (200, answer if method == "GET" else {"status": "ok"}))
    code = run_iex.main(client, WEDNESDAY_MORNING, LIVE_ENV, find, closes)
    posts = [call["body"] for call in transport.calls if call["method"] == "POST"]
    assert read == [post["market_date"] for post in posts]
    return code, posts


def test_job_reads_the_two_days_it_misses() -> None:
    code, posts = run_job({"enabled": True, "closes": []}, ("2026-12-21", DAY))
    assert code == 0 and [post["market_date"] for post in posts] == ["2026-12-21", DAY]
    assert len(posts[1]["closes"]) == len(FUND_SYMBOLS) == 17
    assert posts[1]["closes"][0] == {"symbol": "SPY", "close": 10.5, "traded_at": f"{DAY}T21:00:00.000Z"}


def test_job_ends_at_once_when_there_is_nothing_to_do() -> None:
    both = {"enabled": True, "closes": [{"market_date": "2026-12-21"}, {"market_date": DAY}]}
    assert run_job(both, ("2026-12-21", DAY)) == (0, [])
    assert run_job({"enabled": False, "closes": []}, ("2026-12-21", DAY)) == (0, [])
    assert run_iex.main(None, WEDNESDAY_MORNING, {}) == 0  # test mode needs no settings


def test_job_waits_for_a_late_file_and_fails_when_it_is_a_day_late() -> None:
    first = {"enabled": True, "closes": [{"market_date": "2026-12-21"}]}
    assert run_job(first, ()) == (0, [])
    code, posts = run_job({"enabled": True, "closes": []}, (DAY,))
    assert code == 1 and [post["market_date"] for post in posts] == [DAY]


def test_job_stores_nothing_from_a_file_with_too_few_funds() -> None:
    with pytest.raises(IexFileError):
        run_job({"enabled": True, "closes": []}, ("2026-12-21",), funds=5)
