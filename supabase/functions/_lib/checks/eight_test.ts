import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { CompanyHistory, HistoryYear } from "../sec/history.ts";
import type { FinancialKind } from "../sec/financial.ts";
import type { YearNumbers } from "../sec/key_numbers.ts";
import { type EightChecks, eightChecksFrom, type EightKey } from "./eight.ts";
import { isDue } from "./eight_pg.ts";

// Tesla, 2025 against 2024, from its yearly report (figures in millions, shares in thousands).
const tesla: [Partial<HistoryYear>, Partial<HistoryYear>] = [
  {
    revenue: 97690,
    net_income: 7091,
    eps: 2.04,
    operating_margin: 7.2433,
    free_cash_flow: 3581,
    debt: 7878,
    shares: 3216517,
  },
  {
    revenue: 94827,
    net_income: 3794,
    eps: 1.08,
    operating_margin: 4.5926,
    free_cash_flow: 6220,
    debt: 8153,
    shares: 3752432,
  },
];

function company(
  [before, now]: [Partial<HistoryYear>, Partial<HistoryYear>] = tesla,
  assets: [number, number] = [122070, 137806],
  cashIn = 14747,
  kind: FinancialKind | null = null,
) {
  const year = (fiscal_year: number, figures: Partial<HistoryYear>): HistoryYear => ({
    fiscal_year,
    period_end: `${fiscal_year}-12-31`,
    filed: null,
    recounted_since: 0,
    revenue: null,
    gross_margin: null,
    operating_margin: null,
    net_income: null,
    free_cash_flow: null,
    cash: null,
    debt: null,
    shares: null,
    eps: null,
    ...figures,
  });
  const history: CompanyHistory = { currency: "USD", years: [year(2024, before), year(2025, now)] };
  const years = history.years.map(({ period_end }, i) => ({
    period_end,
    total_assets: assets[i],
    operating_cash_flow: cashIn,
  } as YearNumbers));
  return eightChecksFrom({ years }, history, kind);
}

const answer = (result: EightChecks | null, key: EightKey) =>
  result?.checks.find((c) => c.key === key)?.passed;
const count = (result: EightChecks | null) => result && [result.passed, result.known];

Deno.test("Tesla 2025: 4 of 8, each answer with its two figures", () => {
  const result = company();
  assertEquals(count(result), [4, 8]);
  assertEquals(result?.checks.map((c) => [c.key, c.passed]), [
    ["profit", true],
    ["cash_left", true],
    ["cash_backs_profit", true],
    ["sales_up", false],
    ["profit_per_share_up", false],
    ["margin_up", false],
    ["debt_down", true],
    ["few_new_shares", false],
  ]);
  assertEquals([result?.checks[3].value, result?.checks[3].before], [94827, 97690]);
});

Deno.test("a missing figure leaves its question out, and too few answers give no score", () => {
  const { operating_margin: _, ...rest } = tesla[1];
  const result = company([tesla[0], rest]);
  assertEquals(count(result), [4, 7]);
  assertEquals(result?.checks[5], {
    key: "margin_up",
    asked: true,
    unit: "percent",
    passed: null,
    value: null,
    before: null,
  });
  assertEquals(company([{}, { net_income: 1, free_cash_flow: 1 }]), null);
  assertEquals(eightChecksFrom(null, null), null);
});

Deno.test("sales counted anew are not compared, and a gap in the years is no year before", () => {
  const recounted = company([{ ...tesla[0], recounted_since: 1 }, tesla[1]]);
  assertEquals([answer(recounted, "sales_up"), answer(recounted, "margin_up")], [null, null]);
  assertEquals(answer(recounted, "profit_per_share_up"), false);
  assertEquals(company([{ ...tesla[0], fiscal_year: 2022 }, tesla[1]]), null);
});

Deno.test("the edges: money lost, no debt, a few new shares", () => {
  const losing = company([tesla[0], { ...tesla[1], net_income: -13359 }], undefined, -5692);
  assertEquals(answer(losing, "cash_backs_profit"), false);
  const debtFree = company([{ ...tesla[0], debt: 0 }, { ...tesla[1], debt: 0 }]);
  assertEquals(answer(debtFree, "debt_down"), true);
  const pay = (shares: number) => company([{ ...tesla[0], shares: 1000 }, { ...tesla[1], shares }]);
  assertEquals([answer(pay(1010), "few_new_shares"), answer(pay(1011), "few_new_shares")], [true, false]);
});

Deno.test("which copies are read again", () => {
  const kept = {
    numbersFetchedAt: "2027-01-10T00:00:00Z",
    hasNumbers: true,
    hasHistory: true,
    numbersAccession: "a",
    filings: [{ form: "10-K", accession: "a" }] as never,
  };
  const now = Date.parse("2027-01-11T00:00:00Z");
  assertEquals(isDue(kept, now), false);
  assertEquals(isDue({ ...kept, hasNumbers: false, hasHistory: false }, now), false);
  assertEquals(isDue({ ...kept, hasHistory: false }, now), true);
  assertEquals(isDue({ ...kept, numbersFetchedAt: undefined }, now), true);
  assertEquals(isDue({ ...kept, numbersFetchedAt: "2026-12-01T00:00:00Z" }, now), true);
  assertEquals(isDue({ ...kept, numbersAccession: "older" }, now), true);
});

Deno.test("a bank is not asked about debt and cash, so a shop's yardstick gives it no no (finding 07)", () => {
  const shop = company();
  const bank = company(tesla, [122070, 137806], 14747, "bank");
  assertEquals([shop?.kind, bank?.kind], [null, "bank"]);
  assertEquals(shop?.checks.every((check) => check.asked), true);
  const left = bank?.checks.filter((check) => !check.asked) ?? [];
  assertEquals(left.map((check) => check.key), ["cash_left", "cash_backs_profit", "debt_down"]);
  assertEquals(left.every((c) => c.passed === null && c.value === null && c.before === null), true);
  assertEquals(bank?.known, 5);
  assertEquals(shop?.known, 8);
});
