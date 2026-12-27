import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { CompanyFiling } from "./filings.ts";
import type { CompanyHistory, HistoryYear } from "./history.ts";
import { type MonthPrice, monthPricesOn, monthPriceView, parseMonthPrices } from "./month_prices.ts";

const NOW = new Date("2026-12-26T12:00:00Z");
const points: MonthPrice[] = Array.from({ length: 61 }, (_, i) => {
  const month = 2021 * 12 + 10 + i;
  return [`${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, "0")}-27`, 100 + i];
});
const year = (fiscal_year: number, eps: number | null) =>
  ({ fiscal_year, period_end: `${fiscal_year}-09-26`, eps }) as HistoryYear;
const filing = (form: string, on: string) => ({ form, accepted_at: `${on}T21:00:00Z` }) as CompanyFiling;
const company = (years: HistoryYear[], over: { currency?: string; filings?: CompanyFiling[] } = {}) => ({
  history: { currency: over.currency ?? "USD", years } as CompanyHistory,
  filings: over.filings ?? [filing("10-Q", "2026-12-01"), filing("10-K", "2026-10-30")],
});

Deno.test("month prices: the last price and the price against profit, now and five years ago", () => {
  const view = monthPriceView(
    { points, splits: [] },
    company([year(2021, 5), year(2025, 7), year(2026, 8)]),
    NOW,
  );
  assertEquals(view?.last, { on: "2026-11-27", price: 160 });
  assertEquals(view?.profit_now, {
    price: 160,
    price_on: "2026-11-27",
    eps: 8,
    fiscal_year: 2026,
    times: 20,
  });
  assertEquals(view?.profit_five_years_ago, {
    price: 100,
    price_on: "2021-11-27",
    eps: 5,
    fiscal_year: 2021,
    times: 20,
  });
});

Deno.test("month prices: a split after the newest yearly report rescales the profit too", () => {
  const splits: Array<[string, number]> = [["2022-06-01", 3], ["2026-11-10", 4]];
  const view = monthPriceView({ points, splits }, company([year(2026, 8)]), NOW);
  assertEquals(view?.profit_now, {
    price: 160,
    price_on: "2026-11-27",
    eps: 2,
    fiscal_year: 2026,
    times: 80,
  });
  const rebased = company([year(2026, 2)]);
  rebased.history!.split_since_year = 4;
  assertEquals(monthPriceView({ points, splits }, rebased, NOW)?.profit_now, view?.profit_now);
});

Deno.test("month prices: a profit that was not published yet is not used", () => {
  const last = (filings: CompanyFiling[]) => {
    const v = monthPriceView(
      { points, splits: [] },
      company([year(2025, 7), year(2026, 8)], { filings }),
      NOW,
    );
    return (v?.profit_now as { fiscal_year: number }).fiscal_year;
  };
  const report = (on: string) => ({ ...filing("10-K", on), period_end: "2026-09-26" });
  assertEquals(last([report("2026-10-30")]), 2026);
  assertEquals(last([report("2026-12-04")]), 2025);
  // No date known: 62 days after the end of the year it counts as published, after 41 days not.
  assertEquals(last([]), 2026);
  const early = { ...year(2026, 8), period_end: "2026-10-17" };
  const view = monthPriceView({ points, splits: [] }, company([year(2025, 7), early]), NOW);
  assertEquals((view?.profit_now as { fiscal_year: number }).fiscal_year, 2025);
});

Deno.test("month prices: no comparison that would mislead", () => {
  const now = (c: Parameters<typeof monthPriceView>[1]) =>
    monthPriceView({ points, splits: [] }, c, NOW)?.profit_now;
  assertEquals(now(undefined), null);
  assertEquals(now(company([year(2026, -1)])), "loss");
  assertEquals(now(company([year(2026, null)])), null);
  assertEquals(now(company([year(2024, 8)])), null);
  assertEquals(now(company([year(2026, 8)], { currency: "TWD" })), null);
  assertEquals(now(company([year(2026, 8)], { filings: [filing("20-F", "2026-04-01")] })), null);
  // Profit per A share next to the price of a B share.
  assertEquals(now(company([year(2026, 45_000)])), null);
});

Deno.test("month prices: no chart with few or old prices", () => {
  assertEquals(monthPriceView(undefined, undefined, NOW), undefined);
  assertEquals(monthPriceView({ points: points.slice(-11), splits: [] }, undefined, NOW), undefined);
  assertEquals(monthPriceView({ points: points.slice(0, 50), splits: [] }, undefined, NOW), undefined);
});

Deno.test("month prices: what the job sends is checked", () => {
  const good = {
    file: "202611b",
    last: true,
    companies: [{ symbol: "BRK.B", points: [["2026-11-27", 500]], splits: [] }],
  };
  assertEquals(parseMonthPrices(good), {
    file: "202611b",
    last: true,
    rows: [{ ticker: "BRK.B", points: [["2026-11-27", 500]], splits: [], days: "" }],
  });
  const wrong = (company: unknown) => typeof parseMonthPrices({ ...good, companies: [company] });
  assertEquals(typeof parseMonthPrices({ ...good, file: "x" }), "string");
  assertEquals(typeof parseMonthPrices({ ...good, file: "202611b.2" }), "string");
  assertEquals(typeof parseMonthPrices({ ...good, file: "202611b.02" }), "object");
  assertEquals(typeof parseMonthPrices({ ...good, companies: [] }), "string");
  const days = (text: unknown) => wrong({ symbol: "A", points: [["2026-11-27", 1]], days: text });
  assertEquals(days("2026-11-20 1.5;3 2"), "object");
  assertEquals(days("2026-11-20 1.5;3"), "string");
  assertEquals(days("<b>"), "string");
  assertEquals(days(5), "string");
  assertEquals(wrong(null), "string");
  assertEquals(wrong({ symbol: "A", points: [["2026-11-27", 0]] }), "string");
  assertEquals(wrong({ symbol: "A", points: [["2026-11-27", 1], ["2026-10-27", 1]] }), "string");
  assertEquals(wrong({ symbol: "037833100", points: [["2026-11-27", 1]] }), "string");
});

Deno.test("month prices: one switch", () => {
  const before = Deno.env.get("SEC_PRICES");
  Deno.env.set("SEC_PRICES", "OFF");
  assertEquals(monthPricesOn(), false);
  Deno.env.delete("SEC_PRICES");
  assertEquals(monthPricesOn(), true);
  if (before !== undefined) Deno.env.set("SEC_PRICES", before);
});
