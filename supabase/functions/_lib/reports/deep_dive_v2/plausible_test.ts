import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { AnnualFacts } from "./fact_pack.ts";
import { plausible } from "./plausible.ts";

const year = (fiscal_year: number, more: Partial<AnnualFacts>): AnnualFacts => ({
  fiscal_year,
  period_end: `${fiscal_year}-12-31`,
  revenue: 1e9,
  net_income: 1e8,
  ...more,
});
const only = (rows: AnnualFacts[], field: "shares_outstanding" | "eps_diluted" | "gross_profit") =>
  plausible(rows).map((row) => row[field] ?? null);

Deno.test("a share count in thousands or a handful of shares is left out, the others stay", () => {
  const rows = [
    year(2021, { shares_outstanding: 145_000 }),
    year(2022, { shares_outstanding: 146e6 }),
    year(2023, { shares_outstanding: 147e6 }),
    year(2024, { shares_outstanding: 1 }),
    year(2025, { shares_outstanding: 149e6 }),
  ];
  assertEquals(only(rows, "shares_outstanding"), [null, 146e6, 147e6, null, 149e6]);
});

Deno.test("a share count that the profit per share denies is left out", () => {
  // The year before cannot be checked, but counts the same.
  // Levi: one of its two classes only, 37 million shares beside a profit that is divided by 385 million.
  const rows = [
    year(2023, { shares_outstanding: 36e6 }),
    year(2024, { shares_outstanding: 37e6, net_income: 281e6, eps_diluted: 0.73 }),
    year(2025, { shares_outstanding: 390e6, net_income: 281e6, eps_diluted: 0.73 }),
  ];
  assertEquals(only(rows, "shares_outstanding"), [null, null, 390e6]);
});

Deno.test("a small profit with a loss per share, and a real split of the count, are left as they are", () => {
  const rows = [
    year(2024, { shares_outstanding: 200e6, net_income: 3e6, eps_diluted: -0.23 }),
    year(2025, { shares_outstanding: 800e6, net_income: 80e6, eps_diluted: 0.1 }),
  ];
  assertEquals(only(rows, "shares_outstanding"), [200e6, 800e6]);
});

Deno.test("a profit per share of a million dollars is left out", () => {
  const rows = [
    year(2019, { eps_diluted: -1_137_931, net_income: -92e6 }),
    year(2025, { eps_diluted: 0.4, net_income: 2e9 }),
  ];
  assertEquals(only(rows, "eps_diluted"), [null, 0.4]);
});

Deno.test("all of the sales as gross profit is left out beside years with a real cost", () => {
  const margins = (...parts: number[]) =>
    parts.map((part, i) => year(2020 + i, { gross_profit: part * 1e9 }));
  assertEquals(only(margins(0.97, 0.07, 0.08), "gross_profit"), [null, 0.07e9, 0.08e9]);
  assertEquals(only(margins(0.96, 0.97, 0.98), "gross_profit"), [0.96e9, 0.97e9, 0.98e9]);
  // Matador: an oil company, where only the oil it buys in is a cost of sales.
  assertEquals(plausible(margins(0.97, 0.94), "1311").map((row) => row.gross_profit ?? null), [null, null]);
  assertEquals(only(margins(0.4, 0.62, 0.71), "gross_profit"), [0.4e9, 0.62e9, 0.71e9]);
});

Deno.test("no rows and empty rows do no harm", () => {
  assertEquals(plausible([]), []);
  assertEquals(plausible([{ fiscal_year: 2025, period_end: "2025-12-31" }]).length, 1);
});

Deno.test("the count of the year a company went public stays: its average was far lower", () => {
  const rows = [year(2025, { shares_outstanding: 37.3e6, net_income: -70e6, eps_diluted: -111.91 })];
  assertEquals(only(rows, "shares_outstanding"), [37.3e6]);
});

Deno.test("a ship owner that spends nothing on ships has no free cash flow here, a software company does", () => {
  const rows = [
    year(2025, { total_assets: 1.6e9, capex: 1e5, operating_cash_flow: 2.8e8, free_cash_flow: 2.799e8 }),
  ];
  assertEquals(plausible(rows, "4412")[0].free_cash_flow, undefined);
  assertEquals(plausible(rows, "7372")[0].free_cash_flow, 2.799e8);
  assertEquals(plausible([{ ...rows[0], capex: 5e7 }], "4412")[0].free_cash_flow, 2.799e8);
});

Deno.test("no sales beside a profit from the business is a gap, no sales beside a loss is a young company", () => {
  const rows = [
    year(2024, { revenue: 0, operating_income: 1.2e8 }),
    year(2025, { revenue: 0, operating_income: -1e8 }),
  ];
  assertEquals(plausible(rows).map((row) => row.revenue ?? null), [null, 0]);
});

Deno.test("an average count that is wrong itself does not push out the right count", () => {
  const right = { shares_outstanding: 500e6, net_income: 1e8, eps_diluted: 0.2 };
  for (const shares_diluted of [500e9, 1.5e9, 500e3]) {
    const [row] = plausible([year(2025, { ...right, shares_diluted })]);
    assertEquals([row.shares_outstanding, row.shares_diluted], [500e6, undefined]);
  }
  // Without a profit per share only another unit is plain to see.
  const [bare] = plausible([year(2025, { shares_outstanding: 500e6, shares_diluted: 500e9 })]);
  assertEquals([bare.shares_outstanding, bare.shares_diluted], [500e6, undefined]);
  // One class counted, the average confirmed by the profit per share: the average stays.
  const [levi] = plausible([
    year(2025, { shares_outstanding: 37e6, shares_diluted: 385e6, net_income: 281e6, eps_diluted: 0.73 }),
  ]);
  assertEquals([levi.shares_outstanding, levi.shares_diluted], [undefined, 385e6]);
  // Main Street Capital, 2021: the two counts agree, so neither goes.
  const [main] = plausible([
    year(2021, { shares_outstanding: 70.7e6, shares_diluted: 69e6, net_income: 331e6, eps_diluted: 2.65 }),
  ]);
  assertEquals([main.shares_outstanding, main.shares_diluted], [70.7e6, 69e6]);
});

Deno.test("a profit per share far above the profit divided by the shares is left out, one below it stays", () => {
  const rows = [
    // Main Street Capital, 2020, and MDU Resources, 2016: a gain per share beside a loss.
    year(2020, { shares_diluted: 65.7e6, net_income: 29.4e6, eps_diluted: 2.1 }),
    year(2021, {
      shares_diluted: 195.6e6,
      shares_outstanding: 195.3e6,
      net_income: -67e6,
      eps_diluted: 0.33,
    }),
    // Occidental, 2021, and Targa, 2017: preferred dividends come off first.
    year(2022, { shares_diluted: 958.8e6, shares_outstanding: 934e6, net_income: 2322e6, eps_diluted: 1.58 }),
    year(2023, {
      shares_diluted: 206.9e6,
      shares_outstanding: 218.8e6,
      net_income: 54e6,
      eps_diluted: -0.31,
    }),
    year(2024, { shares_diluted: 100e6, shares_outstanding: 100e6, net_income: 100e6, eps_diluted: 1.02 }),
  ];
  assertEquals(only(rows, "eps_diluted"), [null, null, 1.58, -0.31, 1.02]);
});

Deno.test("a year counted another way than the years after it is not put beside them (linked.ts)", () => {
  // Dollar Tree with Family Dollar, and without it since.
  const rows = plausible([
    year(2021, {
      revenue: 26.3e9,
      gross_profit: 7.7e9,
      operating_cash_flow: 1.4e9,
      capex: 1e9,
      free_cash_flow: 0.4e9,
      unlinked: ["revenue", "gross_profit", "capex", "free_cash_flow"],
    }),
    year(2022, {
      revenue: 15.4e9,
      gross_profit: 5.8e9,
      operating_cash_flow: 1.6e9,
      capex: 1.2e9,
      free_cash_flow: 0.4e9,
    }),
  ]);
  assertEquals(
    rows.map((
      row,
    ) => [
      row.revenue,
      row.gross_profit,
      row.capex,
      row.free_cash_flow,
      row.operating_cash_flow,
      row.net_income,
    ]),
    [[undefined, undefined, undefined, undefined, 1.4e9, 1e8], [15.4e9, 5.8e9, 1.2e9, 0.4e9, 1.6e9, 1e8]],
  );
});

Deno.test("the average of the shares that were there is believed when the same report confirms it", () => {
  const basic = (more: Partial<AnnualFacts>) => plausible([year(2025, more)])[0].shares_basic ?? null;
  assertEquals(basic({ shares_basic: 100e6, shares_diluted: 104e6 }), 100e6);
  // More than with the shares that may still come, or a fraction of them: one of the two is something else.
  assertEquals(basic({ shares_basic: 120e6, shares_diluted: 104e6 }), null);
  assertEquals(basic({ shares_basic: 30e6, shares_diluted: 104e6 }), null);
  // Enel Chile gives it in thousands: the profit per share says a thousand times as many.
  assertEquals(basic({ shares_basic: 69.2e6, net_income: 145e9, eps_diluted: 2.1 }), null);
  assertEquals(basic({ shares_basic: 69.2e9, net_income: 145e9, eps_diluted: 2.1 }), 69.2e9);
  assertEquals(basic({ shares_basic: 100e6, shares_outstanding: 103e6 }), 100e6);
  // Nothing to hold it against.
  assertEquals(basic({ shares_basic: 100e6, net_income: 1e8 }), null);
});

Deno.test("cash, investments and debt of a day go together: one of them counted anew takes all three out", () => {
  const rows = plausible([
    year(2023, { cash: 685e6, short_term_investments: 10e6, debt_total: 3.4e9, unlinked: ["cash"] }),
    year(2024, { cash: 1257e6, short_term_investments: 12e6, debt_total: 3.4e9 }),
  ]);
  assertEquals(
    rows.map((row) => [row.cash, row.short_term_investments, row.debt_total]),
    [[undefined, undefined, undefined], [1257e6, 12e6, 3.4e9]],
  );
});

Deno.test("units of other owners that became shares: the share counts of those years are not compared (Tradeweb)", () => {
  const row = (fiscal_year: number, shares: number, profit: number, others?: number) =>
    year(fiscal_year, {
      shares_basic: shares,
      shares_diluted: shares * 1.01,
      net_income: profit,
      eps_diluted: profit / (shares * 1.01),
      ...(others === undefined ? {} : { profit_of_others: others }),
    });
  const shares = (rows: AnnualFacts[]) => plausible(rows).map((one) => one.shares_basic ?? null);
  // The others' part of the profit: 24%, 17%, 12%, 12%. The last step is too small a rise to hide.
  const tradeweb = [
    row(2020, 180e6, 166e6, 52e6),
    row(2021, 201e6, 227e6, 46e6),
    row(2024, 213.0e6, 502e6, 68e6),
    row(2025, 213.2e6, 813e6, 109e6),
  ];
  assertEquals(shares(tradeweb), [null, null, 213.0e6, 213.2e6]);
  assertEquals(plausible(tradeweb)[0].shares_diluted, undefined);
  // New shares sold while the others keep their part: that is told.
  const sold = [row(2024, 100e6, 90e6, 10e6), row(2025, 120e6, 90e6, 10e6)];
  assertEquals(shares(sold), [100e6, 120e6]);
  // A small part of others says nothing of the shares (3%), nor does a company without any.
  const small = [row(2024, 100e6, 97e6, 3e6), row(2025, 120e6, 99e6, 1e6)];
  assertEquals(shares(small), [100e6, 120e6]);
  assertEquals(shares([row(2024, 100e6, 90e6), row(2025, 120e6, 90e6)]), [100e6, 120e6]);
  // The year after does not give the others' part, or ended with a loss: nothing is known, so the counts stay.
  assertEquals(shares([row(2024, 100e6, 90e6, 10e6), row(2025, 120e6, 90e6)]), [100e6, 120e6]);
  assertEquals(shares([row(2024, 100e6, 90e6, 10e6), row(2025, 120e6, -90e6, 5e6)]), [100e6, 120e6]);
  // It says that nothing is left for the others: all of their units became shares.
  assertEquals(shares([row(2024, 100e6, 90e6, 10e6), row(2025, 120e6, 100e6, 0)]), [null, 120e6]);
  // Fewer shares are never hidden.
  const bought = [row(2024, 100e6, 80e6, 20e6), row(2025, 95e6, 90e6, 10e6)];
  assertEquals(shares(bought), [100e6, 95e6]);
});
