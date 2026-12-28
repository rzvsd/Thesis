import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { MonthPrices } from "../sec/month_prices.ts";
import { assertNewWords } from "../testing/old_words.ts";
import { autopsyOf } from "./autopsy.ts";
import { eventsSince } from "./events.ts";
import { filedBefore, type Snapshot, snapshotOn } from "./snapshot.ts";
import { statesOf } from "./states.ts";
import { fallingCompany, pricesOf } from "./testing.ts";

const NONE = { list: [], since: null };
const company = fallingCompany();
const snapshot: Snapshot = {
  state: statesOf(company.history, company.quarterHistory).find((s) => s.period === "2025-Q4")!,
  year: { fiscal_year: 2025, sales: 400, shares: 100 },
  currency: "USD",
};
const bought = (bought_on = "2026-02-28") => ({ bought_on, paid: null, price_now: null, price_now_on: null });
const run = (prices: MonthPrices | undefined, change: Partial<typeof company> = {}, snap = snapshot) =>
  autopsyOf("Zed", { ...company, ...change } as never, prices, bought(), snap, NONE);
const texts = (a: ReturnType<typeof run>) => [
  a.verdict.headline,
  a.verdict.text,
  ...a.limits,
  ...a.numbers.map((n) => n.label),
  ...a.signs.flatMap((s) => [s.title, s.then.text, s.now.text]),
];

Deno.test("autopsy: what moved the price, in one fixed sentence", () => {
  // The business fell 25%. The price says what the tag did.
  const verdicts = [[12, 6.3], [12, 9], [12, 11.9], [12, 8.9], [12, 4], [12, 7.5], [12, 20]].map((prices) => {
    const { verdict } = run(pricesOf("2026-02", prices));
    return [verdict.kind, verdict.headline];
  });
  assertEquals(verdicts, [
    ["both", "The business and the price tag both fell."],
    ["business", "It was the business."],
    ["against", "The price is about the same. The business is not."],
    ["business", "It was the business."],
    ["tag", "It was mostly the price tag."],
    ["business", "It was mostly the business."],
    ["tag", "The business did worse. People pay more for it."],
  ]);
});

Deno.test("autopsy: both sides, the numbers, and the reports in between", () => {
  const a = run(pricesOf("2026-02", [12, 6.3]));
  assertEquals([a.known_then?.period, a.known_now?.period], ["2025-Q4", "2026-Q3"]);
  assertEquals(
    a.verdict.text,
    "Profit per share fell 25%, from $0.60 to $0.45 a year. When you bought, people paid $20.00 for each $1 the " +
      "company earned in a year. Now they pay $14.00.",
  );
  assertEquals(a.numbers.map((n) => [n.key, n.then, n.now, n.change, n.good]), [
    ["sales", 400, 370, "-7.5%", false],
    ["profit", 60, 45, "-25%", false],
    ["eps", 0.6, 0.45, "-25%", false],
    ["margin", 20, a.numbers[3].now, "-4.4 points", false],
    ["free_cash_flow", 64, 34, "-47%", false],
    ["debt", 40, 40, "+0%", null],
  ]);
  assertEquals(a.reports.map((r) => [r.period, Math.round(r.sales_change!)]), [
    ["2026-Q1", -10],
    ["2026-Q2", -10],
    ["2026-Q3", -10],
  ]);
  assertEquals(a.signs_then, { on: 0, known: 6 });
  assertStringIncludes(a.limits.join(" "), "The newest price here is from 31 March 2026");
  assertNewWords(texts(a), "the Autopsy");
});

Deno.test("autopsy: an old purchase says from when on every report is read", () => {
  // The quarters are kept for a few years only; before them each year is one report.
  const quarters = company.quarterHistory.quarters.slice(-5);
  const old = {
    ...snapshot,
    state: statesOf(company.history, company.quarterHistory).find((s) => s.period === "2023-Q4")!,
  };
  const a = autopsyOf(
    "Zed",
    { ...company, quarterHistory: { ...company.quarterHistory, quarters } } as never,
    pricesOf("2024-12", [12, 6.3]),
    bought("2024-12-31"),
    old,
    NONE,
  );
  assertEquals(a.reports.map((r) => r.period), ["2024-FY", "2025-FY", "2026-Q2", "2026-Q3"]);
  assertStringIncludes(
    a.limits.join(" "),
    "Before the report of 15 August 2026 only the yearly reports are read here.",
  );
  assert(!run(pricesOf("2026-02", [12, 6.3])).limits.some((l) => l.includes("yearly reports")));
  assertNewWords(texts(a), "the Autopsy");
});

Deno.test("autopsy: no price, no report since, no report before", () => {
  const without = run(undefined);
  assertEquals([without.verdict.kind, without.moved, without.numbers.length], ["unknown", null, 6]);

  const fresh = autopsyOf("Zed", company as never, pricesOf("2026-11", [10, 9]), bought("2026-11-30"), {
    ...snapshot,
    state: statesOf(company.history, company.quarterHistory).at(-1)!,
  }, NONE);
  assertEquals(fresh.verdict.headline, "Only the price has moved so far.");
  assertEquals([fresh.numbers, fresh.reports], [[], []]);

  const early = run(pricesOf("2026-02", [12, 6]), {}, { state: null, year: null, currency: null });
  assertEquals([early.known_then, early.moved, early.signs_then.known], [null, null, 0]);
  assertStringIncludes(early.limits[0], "had no yearly or quarterly numbers");
  for (const a of [without, fresh, early]) assertNewWords(texts(a), "the Autopsy");
});

Deno.test("autopsy: what cannot be compared is not worked out", () => {
  const prices = pricesOf("2026-02", [12, 6]);
  const foreign = run(prices, { filings: [{ form: "20-F" }] as never });
  assertEquals([foreign.moved, foreign.verdict.kind], [null, "unknown"]);
  // Shares doubled in the new reports and no split is known.
  const doubled = run(prices, {}, { ...snapshot, year: { ...snapshot.year!, shares: 50 } });
  assertEquals(doubled.moved, null);
  assertEquals(doubled.numbers.find((n) => n.key === "eps")?.then, null);
  const recounted = run(prices, {}, { ...snapshot, year: { ...snapshot.year!, sales: 500 } });
  assertEquals(recounted.moved?.by, "profit");
  assertStringIncludes(recounted.limits.join(" "), "counted its sales in a new way");
});

const report = (accn: string, filed: string, val: number) => ({
  start: "2024-01-01",
  end: "2024-12-31",
  val,
  accn,
  form: "10-K",
  fy: 2024,
  fp: "FY",
  filed,
});

Deno.test("snapshot: only what was filed before the day, and not a later correction", () => {
  const facts = {
    cik: 42,
    facts: {
      "us-gaap": {
        Revenues: {
          units: {
            USD: [
              report("0000000042-25-000001", "2025-02-10", 100),
              report("0000000042-26-000001", "2026-02-10", 80),
            ],
          },
        },
      },
    },
  };
  assertEquals(snapshotOn(facts, "2025-06-01").state?.sales, 100);
  assertEquals(snapshotOn(facts, "2026-06-01").state?.sales, 80);
  // A report of the same day may have come out after the purchase.
  assertEquals(snapshotOn(facts, "2025-02-10"), { state: null, year: null, currency: null });
  assertEquals(facts.facts["us-gaap"].Revenues.units.USD.length, 2);
  assertEquals(filedBefore(null, "2025-01-01"), { facts: {} });
});

const news = (rows: Array<[string, string, string]>, files: unknown[] = []) => ({
  filings: {
    recent: {
      accessionNumber: rows.map((_, i) => `0000000042-26-00000${i}`),
      filingDate: rows.map(([on]) => on),
      form: rows.map(([, form]) => form),
      items: rows.map(([, , items]) => items),
      primaryDocument: rows.map(() => "a.htm"),
    },
    files,
  },
});

Deno.test("events: the news that matters, the newest of each kind", () => {
  const { list, since } = eventsSince(
    news([
      ["2026-09-01", "8-K", "5.02,9.01"],
      ["2026-08-01", "8-K", "2.02,9.01"],
      ["2026-07-01", "8-K", "5.02"],
      ["2026-06-01", "8-K", "2.06,5.02"],
      ["2026-05-01", "10-Q", ""],
      ["2026-01-01", "8-K", "4.02"],
    ]),
    "0000000042",
    "2026-02-01",
  );
  assertEquals(list.map((e) => [e.on, e.title, e.times]), [
    ["2026-06-01", "It wrote down the value of something it owns", 1],
    ["2026-09-01", "News about its directors or top managers", 2],
  ]);
  assertEquals(list[1].url, "https://www.sec.gov/Archives/edgar/data/42/000000004226000000/a.htm");
  assertEquals(since, null);
  assertNewWords(list.map((e) => e.title), "the news");
});

Deno.test("events: a list that does not reach back says so", () => {
  const list = news([["2026-09-01", "8-K", "5.02"]], [{ name: "older.json" }]);
  assertEquals(eventsSince(list, "42", "2026-02-01").since, "2026-09-01");
  assertEquals(eventsSince(null, "42", "2026-02-01"), { list: [], since: null });
  assert(eventsSince(list, "42", "2026-09-02").since === null);
});

Deno.test("autopsy: the debt and the cash of a bank are no sign and no comparison (finding 07)", () => {
  const prices = pricesOf("2026-02", [12, 6.3]);
  const bank = run(prices, { stress: { sic: 6021 } } as never);
  assertEquals(bank.numbers.map((n) => n.key), ["sales", "profit", "eps", "margin"]);
  assertEquals(bank.signs.some((s) => s.key === "cash" || s.key === "debt"), false);
  assertEquals([bank.signs.length, bank.signs_then.known], [4, 4]);
  // Everything else is what an ordinary company gets.
  const shop = run(prices, { stress: { sic: 5331 } } as never);
  assertEquals(shop, run(prices));
  assertEquals({ ...bank, numbers: 0, signs: 0, signs_then: 0 }, {
    ...shop,
    numbers: 0,
    signs: 0,
    signs_then: 0,
  });
});
