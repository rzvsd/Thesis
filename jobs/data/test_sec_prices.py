from __future__ import annotations

import io
import json
import zipfile

import pytest

import run_sec_prices
from api_client import ConfigError
from sec_prices import (
    Rows, SplitEvidence, adjusted, company_prices, day_text, file_links, file_symbols, likely_ratios, monthly, quarters_around,
    read_rows, without_spikes,
)

CIK = 42


def lines(*rows: tuple[int, str, str, float | str]) -> list[bytes]:
    head = b"SETTLEMENT DATE|CUSIP|SYMBOL|QUANTITY (FAILS)|DESCRIPTION|PRICE\r\n"
    return [head, *(f"{day}|{number}|{symbol}|5|{symbol} INC|{price}\r\n".encode() for day, number, symbol, price in rows),
            b"Trailer record count 3\r\n"]


def evidence(counts: dict[str, float] | None = None, named: dict[str, float] | None = None) -> SplitEvidence:
    out = SplitEvidence()
    for quarter, value in (counts or {}).items():
        out.add_counts(quarter, [{"cik": CIK, "val": value}])
    for quarter, value in (named or {}).items():
        out.add_named(quarter, [{"cik": CIK, "val": value}])
    return out


def test_links_follow_the_page_whatever_the_folder() -> None:
    page = """<a href="/files/data/other/fails-deliver-data/cnsfails202605b.zip">x</a>
      <a href="/files/data/fails-deliver-data/cnsfails202606a_0.zip">x</a> <a href="/files/other.zip">x</a>"""
    assert file_links(page) == {
        "202605b": "https://www.sec.gov/files/data/other/fails-deliver-data/cnsfails202605b.zip",
        "202606a": "https://www.sec.gov/files/data/fails-deliver-data/cnsfails202606a_0.zip",
    }


def test_only_ordinary_shares_get_prices() -> None:
    symbols = ["AAPL", "BRK.B", "ABR.PD", "AAC.UN", "ACON", "ACONW", "GOOGL", "VIEWR"]
    assert file_symbols(symbols) == {"AAPL": "AAPL", "BRK.B": "BRKB", "ACON": "ACON", "GOOGL": "GOOGL", "VIEWR": "VIEWR"}


def test_rows_without_a_price_and_placeholders_are_left_out() -> None:
    rows = read_rows(lines((20261102, "N1", "ZED", 10.5), (20261103, "N1", "ZED", "."), (20261104, "N1", "ZED", 0.01),
                           (20261105, "N2", "OTHER", 9)), frozenset({"ZED"}))
    assert dict(rows.by_number) == {"N1": [(20261102, 10.5)]}


def test_the_price_belongs_to_the_trading_day_before_and_one_a_month_stays() -> None:
    # 30 November 2026 is the Monday after Thanksgiving. The row of 1 December holds the price of 30 November.
    prices = [(20261102, 1.0), (20261127, 2.0), (20261130, 3.0), (20261201, 4.0)]
    assert monthly(prices) == [("2026-10-30", 1.0), ("2026-11-30", 4.0)]
    assert monthly(prices[:3])[-1] == ("2026-11-27", 3.0)


@pytest.mark.parametrize("proof", [
    {"counts": {"2020Q2": 4300, "2020Q4": 17000}},
    {"named": {"2020Q3": 4}},
])
def test_a_split_the_company_reported_rescales_the_older_prices(proof: dict) -> None:
    prices, splits = adjusted([(20200828, 500.0), (20200831, 499.2), (20200901, 129.0)], CIK, evidence(**proof))
    assert [round(price, 2) for _, price in prices] == [125.0, 124.8, 129.0]
    assert [(s.on, s.ratio) for s in splits] == [(20200901, 4)]


def test_a_reverse_split_and_two_splits_in_a_row() -> None:
    prices, _ = adjusted([(20210730, 13.0), (20210802, 104.0)], CIK, evidence(named={"2021Q3": 8}))
    assert [price for _, price in prices] == [104.0, 104.0]
    prices, _ = adjusted([(20210719, 800.0), (20210720, 200.0), (20240607, 1200.0), (20240610, 120.0)], CIK,
                         evidence(named={"2021Q3": 4, "2024Q2": 10}))
    assert [price for _, price in prices] == [20.0, 20.0, 120.0, 120.0]


def test_a_crash_with_the_same_share_count_stays_a_crash() -> None:
    prices, splits = adjusted([(20200306, 25.0), (20200309, 12.0)], CIK, evidence({"2019Q4": 100, "2020Q2": 101}))
    assert [price for _, price in prices] == [25.0, 12.0] and splits == []


def test_a_step_that_nothing_explains_starts_the_prices_again() -> None:
    before = [(20260928, 78.0), (20261001, 77.0)]
    assert adjusted([*before, (20261002, 40.0)], CIK, evidence())[0] == [(20261002, 40.0)]
    # A spin-off of most of the company: the share count is unchanged, but no share falls to a sixth in a day.
    same = evidence({"2026Q2": 100, "2026Q4": 100})
    assert adjusted([*before, (20261002, 12.5)], CIK, same)[0] == [(20261002, 12.5)]


def test_new_shares_sold_while_a_cheap_share_falls_are_no_split() -> None:
    raised = evidence({"2024Q2": 100, "2024Q4": 200})
    prices, splits = adjusted([(20240903, 2.0), (20240904, 1.02)], CIK, raised)
    assert splits == []
    # Three for two only when the price fits closely.
    raised = evidence({"2024Q2": 100, "2024Q4": 150})
    assert adjusted([(20240903, 48.0), (20240904, 27.0)], CIK, raised)[1] == []
    assert len(adjusted([(20240903, 48.0), (20240904, 32.5)], CIK, raised)[1]) == 1


def test_shares_sold_after_a_rise_are_no_split() -> None:
    # GameStop, May 2024: the price fell by a third and the company sold new shares, a part at a time.
    sold = evidence({"2023Q4": 305.5, "2024Q1": 305.9, "2024Q2": 351.2, "2024Q3": 426.5, "2024Q4": 446.8})
    prices, splits = adjusted([(20240516, 39.55), (20240517, 27.67)], CIK, sold)
    assert splits == [] and prices[0][1] == 39.55
    # The new shares came months after the fall.
    later = evidence({"2021Q1": 1.55, "2021Q2": 1.57, "2021Q4": 1.58, "2022Q1": 3.1})
    assert adjusted([(20210804, 63.7), (20210805, 33.5)], CIK, later)[1] == []
    # Paccar, February 2023: one jump by half is a real split.
    real = evidence({"2022Q3": 347.8, "2022Q4": 522.5, "2023Q1": 522.6})
    assert [s.ratio for s in adjusted([(20230208, 110.29), (20230209, 71.94)], CIK, real)[1]] == [1.5]


def test_a_named_split_explains_one_step_and_not_the_next_fall() -> None:
    # StoneX, 2026: two real splits, then a fall after its results with the share count unchanged.
    proof = evidence({"2026Q1": 79.3, "2026Q2": 120.6, "2026Q4": 121.6}, {"2026Q2": 1.5})
    days = [(20260720, 102.99), (20260721, 70.69), (20261116, 57.24), (20261120, 39.45)]
    prices, splits = adjusted(days, CIK, proof)
    assert [s.on for s in splits] == [20260721] and prices[2:] == days[2:]


def test_a_two_for_one_split_is_not_a_reverse_split() -> None:
    # Trio-Tech, 2026: a real split of a cheap share, then the price doubled.
    proof = evidence({"2025Q3": 4.35, "2025Q4": 8.75, "2026Q1": 10.1, "2026Q2": 10.4}, {"2025Q4": 2})
    days = [(20260105, 12.0), (20260106, 5.81), (20260420, 6.82), (20260424, 13.77)]
    prices, splits = adjusted(days, CIK, proof)
    assert [(s.on, s.ratio) for s in splits] == [(20260106, 2)] and prices[-2:] == days[-2:]


def test_new_rules_load_the_same_file_again() -> None:
    assert run_sec_prices.stored_name("202611b") > "202611b"
    assert run_sec_prices.stored_name("202612a") > run_sec_prices.stored_name("202611b")


def test_one_wrong_price_between_two_that_agree_is_left_out() -> None:
    assert without_spikes([(1, 25.8), (2, 100.0), (3, 27.0)]) == [(1, 25.8), (3, 27.0)]
    assert len(without_spikes([(1, 25.8), (2, 100.0), (3, 90.0)])) == 3


def test_ratios_that_fit_come_closest_first() -> None:
    assert likely_ratios(8.4)[0] == 8 and 10 in likely_ratios(8.4)
    assert likely_ratios(1.0) == []
    assert quarters_around(20260115) == ["2025Q3", "2025Q4", "2026Q1", "2026Q2", "2026Q3"]


def year_of(number: str, symbol: str, year: int, price: float) -> list[tuple[int, str, str, float]]:
    return [(year * 10000 + month * 100 + 15, number, symbol, price) for month in range(1, 13)]


def test_a_company_is_followed_by_its_number_not_its_symbol() -> None:
    # The symbol META belonged to a fund before Facebook took it.
    data = lines(*year_of("FUND", "META", 2021, 15.0), *year_of("FACE", "FB", 2021, 300.0),
                 *year_of("FACE", "META", 2023, 310.0))
    rows = read_rows(data, frozenset({"META"}), frozenset({"FACE"}))
    found = company_prices(rows, "META", "META", CIK, evidence())
    assert found and {price for _, price in found.points} == {300.0, 310.0} and len(found.points) == 24


def test_a_new_number_joins_when_the_price_goes_on_and_not_when_it_jumps() -> None:
    old = year_of("OLD", "ZED", 2025, 100.0)
    placeholder = [(20251216, "NEW", "ZED", 1.0)]
    for price, months in ((104.0, 24), (60.0, 12)):
        new = [(20260100 + 5, "NEW", "ZED", price), *year_of("NEW", "ZED", 2026, price)]
        rows = read_rows(lines(*old, *placeholder, *new), frozenset({"ZED"}))
        found = company_prices(rows, "ZED", "ZED", CIK, evidence())
        assert found and len(found.points) == months
    assert company_prices(rows, "ZED", "NONE", CIK, evidence()) is None


def test_a_split_counts_from_the_day_of_its_first_price_not_of_the_row() -> None:
    before = [row for row in year_of("N", "ZED", 2020, 500.0) if row[0] < 20200901]
    after = [(20200901, "N", "ZED", 129.0), *[row for row in year_of("N", "ZED", 2020, 129.0) if row[0] > 20200901]]
    rows = read_rows(lines(*before, *after), frozenset({"ZED"}))
    found = company_prices(rows, "ZED", "ZED", CIK, evidence(named={"2020Q3": 4}))
    assert found and found.splits == [("2020-08-31", 4)]
    assert ("2020-08-31", 129.0) in found.points


class FakeSec:
    def __init__(self, files: dict[str, bytes]) -> None:
        self.files = files

    def get(self, url: str) -> bytes | None:
        return self.files.get(url)


def zipped(data: list[bytes]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("cnsfails.txt", b"".join(data))
    return out.getvalue()


def test_from_the_files_to_the_prices(tmp_path) -> None:
    links = {"202112b": "https://www.sec.gov/a.zip", "202212b": "https://www.sec.gov/b.zip"}
    frame = {"data": [{"cik": CIK, "val": 2}, {"cik": "x", "val": 3}]}
    sec = FakeSec({
        links["202112b"]: zipped(lines(*year_of("N", "ZEDB", 2021, 100.0))),
        links["202212b"]: zipped(lines((20220103, "N", "ZEDB", 50.0), *year_of("N", "ZEDB", 2022, 51.0))),
        f"{run_sec_prices.FRAMES}/{run_sec_prices.NAMED}/CY2022Q1I.json": json.dumps(frame).encode(),
    })
    found = run_sec_prices.work_out(sec, links, [("ZED.B", CIK), ("GONE", 7)], tmp_path)  # type: ignore[arg-type]
    assert [c.symbol for c in found] == ["ZED.B"]
    assert len(found[0].points) == 24 and "N" not in json.dumps(found[0].points)


def test_a_missing_newest_file_stops_the_job(tmp_path) -> None:
    with pytest.raises(Exception, match="missing"):
        run_sec_prices.download(FakeSec({}), {"202212b": "https://www.sec.gov/b.zip"}, tmp_path)  # type: ignore[arg-type]


def test_every_day_with_a_price_in_one_short_text() -> None:
    # A row holds the price of the trading day before: Monday's row is Friday's price.
    text = day_text([(20261102, 270.37), (20261103, 269.0), (20261105, 1.23456)])
    assert text == "2026-10-30 270.37;3 269;2 1.2346"
    assert day_text([(20181102, 5.0), (20261103, 700000.0)]) == "2026-11-02 700000"
    assert day_text([]) == ""


def test_the_server_gets_parts_that_it_takes() -> None:
    rows = [{"symbol": "A", "days": "x" * 300_000} for _ in range(5)]
    assert [len(part) for part in run_sec_prices.batches(rows)] == [2, 2, 1]
    assert [len(part) for part in run_sec_prices.batches([{"symbol": "A"}] * 501)] == [250, 250, 1]


def test_the_sec_wants_a_contact_address() -> None:
    with pytest.raises(ConfigError):
        run_sec_prices.user_agent({"SEC_USER_AGENT": "Thesis"})
    assert run_sec_prices.user_agent({"SEC_USER_AGENT": " Zed a@example.com "}) == "Zed a@example.com"
