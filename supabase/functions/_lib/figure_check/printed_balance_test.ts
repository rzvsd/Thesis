import { assertEquals } from "jsr:@std/assert@1.0.13";
import { printedBalances, unlikePrinted, withPrintedBalances } from "./printed_balance.ts";
import type { Report } from "./reports.ts";
import { balance } from "./testdata.ts";
import type { CheckablePack } from "./types.ts";

const M = 1e6;
const accession = (year: number) => `0000000001-${year - 2000}-000010`;
const report = (filed: number, days: string, lines: string): Report => ({
  accession: accession(filed),
  form: "10-K",
  filed: `${filed}-02-20`,
  period_end: `${filed - 1}-12-31`,
  url: "",
  pages: balance(days, lines),
});
const row = (year: number, amounts: Record<string, number>, concepts: Record<string, string> = {}) => ({
  fiscal_year: year,
  period_end: `${year}-12-31`,
  filing_date: `${year + 1}-02-20`,
  form: "10-K",
  accession: accession(year + 1),
  concepts,
  ...amounts,
});
const packOf = (...annual: ReturnType<typeof row>[]): CheckablePack => ({
  cik: "0000000001",
  currency: "USD",
  annual,
  quarters: [],
  latest_filing: null,
});

/** Two days, with the amounts of cash, investments, what is due and long-term debt of each. */
const sheet = (amounts: number[][]) => {
  const line = (label: string, of: (one: number[]) => number) =>
    `${label} | ${amounts.map((one) => of(one)).join(" | ")}`;
  return [
    line("Cash and cash equivalents", ([cash]) => cash!),
    line("Short-term investments", ([, invested]) => invested!),
    line("Total current assets", ([cash, invested]) => cash! + invested!),
    line("Total assets", () => 5000),
    line("Current portion of long-term debt", ([, , due]) => due!),
    line("Total current liabilities", ([, , due]) => due!),
    line("Long-term debt", ([, , , long]) => long!),
    line("Total liabilities", ([, , due, long]) => due! + long!),
    line("Total equity", ([, , due, long]) => 5000 - due! - long!),
  ].join("\n");
};

Deno.test("printed balance: its own report counts before a later one, which may restate the day", () => {
  const pack = packOf(row(2024, { cash: 70 * M }), row(2025, { cash: 90 * M }));
  const reports = [
    report(2026, "2025-12-31 2024-12-31", sheet([[90, 0, 10, 100], [70, 0, 10, 100]])),
    report(2025, "2024-12-31 2023-12-31", sheet([[80, 0, 10, 100], [60, 0, 10, 100]])),
  ];
  const balances = printedBalances(pack, reports);
  assertEquals(balances.map((one) => [one.period, one.accession, one.cash!.value / M]), [
    ["2024-FY", accession(2025), 80],
    ["2025-FY", accession(2026), 90],
  ]);
});

Deno.test("printed balance: the amounts and their lines go into the pack, and no line is no amount", () => {
  const pack = packOf(
    row(2025, { cash: 100 * M, short_term_investments: 30 * M, debt_total: 90 * M, revenue: 7 * M }, {
      cash: "us-gaap:CashCashEquivalentsAndShortTermInvestments",
      short_term_investments: "us-gaap:ShortTermInvestments",
    }),
  );
  const lines = sheet([[100, 0, 10, 100]]).replace(/^Short-term investments.*\n/m, "");
  const [out] = withPrintedBalances(pack, printedBalances(pack, [report(2026, "2025-12-31", lines)])).annual;
  const { cash, short_term_investments, debt_total, revenue, concepts } = out as unknown as Record<
    string,
    unknown
  >;
  assertEquals([cash, short_term_investments, debt_total, revenue], [100 * M, undefined, 110 * M, 7 * M]);
  assertEquals(concepts, {
    cash: "printed: Cash and cash equivalents",
    debt_total: "printed: Current portion of long-term debt + Long-term debt",
  });
});

Deno.test("printed balance: a due part that only a note prints stays in the debt (Amazon)", () => {
  const lines = sheet([[100, 0, 0, 100]]).replace(/^Current portion.*\n/m, "");
  const reports = [report(2026, "2025-12-31", lines)];
  const debt = (names: string, ours: number) => {
    const pack = packOf(row(2025, { debt_total: ours * M }, { debt_total: names }));
    return printedBalances(pack, reports)[0]!.debt_total?.value;
  };
  assertEquals(debt("us-gaap:LongTermDebtNoncurrent + us-gaap:LongTermDebtCurrent", 110), undefined);
  // Without such a name the larger amount is what has to be repaid, not the line.
  assertEquals(debt("us-gaap:LongTermDebt", 110), 100 * M);
});

Deno.test("printed balance: a year without its page keeps a figure only under names that fit elsewhere", () => {
  const debt = { debt_total: "us-gaap:LongTermDebt" };
  const pack = packOf(
    row(2020, { debt_total: 150 * M, cash: 5 * M }, { ...debt, cash: "us-gaap:Cash" }),
    row(2025, { debt_total: 160 * M, cash: 100 * M }, { ...debt, cash: "us-gaap:Cash" }),
  );
  const balances = printedBalances(pack, [report(2026, "2025-12-31", sheet([[100, 0, 10, 100]]))]);
  assertEquals(unlikePrinted(pack, balances), [["2020-FY", "debt_total"]]);
  assertEquals(unlikePrinted(pack, []), []);
});
