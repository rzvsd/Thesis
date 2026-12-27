import { assertEquals } from "jsr:@std/assert@1.0.13";
import { type SalesQuarter, salesQuartersFrom } from "./sales_quarters.ts";
import {
  calendarQuarters,
  CONTRACTS,
  factsFile,
  reportsOf,
  type TestFact,
  weekQuarters,
} from "./sales_testdata.ts";

// 2023 to 2025: 100 to 111, one more each quarter.
const SALES = Array.from({ length: 12 }, (_, i) => 100 + i);
const at = (quarters: SalesQuarter[], end: string) => quarters.find((q) => q.end === end);
const pair = (q?: SalesQuarter) => q && [q.sales, q.year_ago];

Deno.test("quarters: a fourth quarter is the year minus its first nine months", () => {
  const quarters = salesQuartersFrom(
    factsFile({ [CONTRACTS]: reportsOf(calendarQuarters(2023, SALES)) }),
  );
  assertEquals(quarters.length, 8);
  assertEquals(quarters.map((q) => q.sales), [104, 105, 106, 107, 108, 109, 110, 111]);
  assertEquals(quarters.map((q) => q.year_ago), [100, 101, 102, 103, 104, 105, 106, 107]);
  assertEquals(quarters[7], {
    start: "2025-10-01",
    end: "2025-12-31",
    sales: 111,
    year_ago: 107,
    year_ago_start: "2024-10-01",
    year_ago_end: "2024-12-31",
    filed: "2026-02-19",
    tag: CONTRACTS,
  });
});

Deno.test("quarters: slips in the reports do not become sales", () => {
  const read = (facts: Record<string, TestFact[]>) => salesQuartersFrom(factsFile(facts)).map((q) => q.sales);
  const facts = () => reportsOf(calendarQuarters(2023, SALES.map((sales) => sales * 1e6)));
  const right = SALES.slice(4).map((sales) => sales * 1e6);
  const year = (all: TestFact[]) => all.find((f) => f.start === "2025-01-01" && f.end === "2025-12-31")!;

  // The yearly report gives its year a second time under the dates of the last quarter (HF Sinclair), or only there
  // (L3Harris): then there is no last quarter.
  const twice = facts();
  twice.push({ ...year(twice), start: "2025-10-01" });
  assertEquals(read({ [CONTRACTS]: twice }), right);
  const moved = facts();
  year(moved).start = "2025-10-01";
  assertEquals(read({ [CONTRACTS]: moved }).at(-1), right.at(-2));
  // A quarterly report gives a quarter under the dates of the year (Comfort Systems).
  const short = facts();
  short.push({ ...year(short), val: 70e6, form: "10-Q", accn: "next", filed: "2026-04-23" });
  assertEquals(read({ [CONTRACTS]: short }), right);
  // The same sales under two names, one of them in thousands (Plexus).
  const small = facts().map((f) => ({ ...f, val: f.val / 1000 }));
  assertEquals(
    read({ [CONTRACTS]: small, RevenueFromContractWithCustomerIncludingAssessedTax: facts() }),
    right,
  );
});

Deno.test("quarters: a single amount under the name for all sales does not stand for the quarter", () => {
  const all = reportsOf(calendarQuarters(2024, Array(8).fill(100)));
  const lone = (end: string, val: number) => ({
    ...all.find((f) => f.end === end && f.form === "10-K")!,
    val,
  });
  // One payment, in the yearly report under `Revenues` (Teva, 2025).
  const payment = { ...lone("2025-12-31", 30), start: "2025-10-01" };
  const sales = (tags: Parameters<typeof factsFile>[0]) =>
    salesQuartersFrom(factsFile(tags)).map((q) => q.sales);
  assertEquals(sales({ Revenues: [payment], [CONTRACTS]: all }), Array(8).fill(100));
  // Molson Coors: with the beer tax under one name. The gross profit and the costs add up to the other.
  const times = (by: number) => all.map((f) => ({ ...f, val: f.val * by }));
  const beer = { GrossProfit: times(0.4), CostOfGoodsAndServicesSold: times(0.6) };
  const net = { RevenueFromContractWithCustomerIncludingAssessedTax: all };
  assertEquals(sales({ [CONTRACTS]: times(1.2), ...net, ...beer }), Array(8).fill(100));
  // Galaxy Digital, 2025: nothing in its first report, the sales in the one of a year later.
  const empty = all.map((f) => f.accn === "r-2024-03-31" ? { ...f, val: 0 } : f);
  assertEquals(sales({ Revenues: empty }), Array(7).fill(100));
});

Deno.test("quarters: years of 52 and 53 weeks, and a fourth quarter of 16 weeks", () => {
  // Apple's own days: the first quarter of fiscal 2023 had 14 weeks.
  const apple = weekQuarters("2021-09-26", [
    [13, 124],
    [13, 97],
    [13, 83],
    [13, 90],
    [14, 117],
    [13, 95],
    [13, 82],
    [13, 89],
  ]);
  const quarters = salesQuartersFrom(factsFile({ [CONTRACTS]: reportsOf(apple) }));
  assertEquals(quarters.map((q) => q.end).slice(3), [
    "2022-09-24",
    "2022-12-31",
    "2023-04-01",
    "2023-07-01",
    "2023-09-30",
  ]);
  const last = quarters[7];
  assertEquals([last.start, last.sales, last.year_ago, last.year_ago_start], [
    "2023-07-02",
    89,
    90,
    "2022-06-26",
  ]);

  const long = weekQuarters("2023-12-31", [[12, 18], [12, 22], [12, 23], [16, 28], [12, 18], [12, 23], [
    12,
    24,
  ], [
    16,
    29,
  ]]);
  const fourth = salesQuartersFrom(factsFile({ Revenues: reportsOf(long) })).at(-1);
  assertEquals([fourth?.start, fourth?.end, fourth?.sales, fourth?.year_ago], [
    "2025-09-07",
    "2025-12-27",
    29,
    28,
  ]);
});

Deno.test("quarters: a bank's fees are not its sales", () => {
  const fees = reportsOf(calendarQuarters(2023, SALES));
  const times = (n: number) => fees.map((f) => ({ ...f, val: f.val * n }));
  for (
    const tag of [
      "InterestIncomeExpenseNet",
      "InterestAndDividendIncomeOperating",
      "NoninterestIncome",
    ]
  ) {
    assertEquals(salesQuartersFrom(factsFile({ [CONTRACTS]: fees, [tag]: times(2) })), [], tag);
  }
  // Interest given for other months than the fees: nothing to compare, so the fees do not count.
  const alone = fees.filter((f) => f.form === "10-K").map((f) => ({ ...f, accn: `${f.accn}-x` }));
  assertEquals(salesQuartersFrom(factsFile({ [CONTRACTS]: fees, NoninterestIncome: alone })), []);
  // A bank that gives a total: that one.
  const total = salesQuartersFrom(
    factsFile({ [CONTRACTS]: fees, InterestIncomeExpenseNet: times(2), Revenues: times(3) }),
  );
  assertEquals([total.length, total.at(-1)?.sales, total.at(-1)?.tag], [8, 333, "Revenues"]);
  // An ordinary company with a little interest on its cash, or paying interest, keeps its sales.
  for (const share of [0.01, -0.2]) {
    const shop = salesQuartersFrom(factsFile({ [CONTRACTS]: fees, InterestIncomeExpenseNet: times(share) }));
    assertEquals(shop.at(-1)?.sales, 111);
  }
});

Deno.test("quarters: where a report shows that contracts are a part of the total, they never fill a gap", () => {
  const part = reportsOf(calendarQuarters(2023, SALES));
  // The total comes without the nine months, so no fourth quarter can be worked out from it.
  const total = part.filter((f) => f.val < 200 || f.val > 400).map((f) => ({ ...f, val: f.val * 2 }));
  const quarters = salesQuartersFrom(factsFile({ Revenues: total, [CONTRACTS]: part }));
  assertEquals(quarters.map((q) => q.tag).filter((tag) => tag !== "Revenues"), []);
  assertEquals([at(quarters, "2025-09-30")?.sales, at(quarters, "2025-12-31")], [220, undefined]);
});

Deno.test("quarters: none for a foreign company with yearly reports only", () => {
  const years = reportsOf(calendarQuarters(2023, SALES)).filter((f) => f.form === "10-K")
    .map((f) => ({ ...f, form: "20-F" }));
  assertEquals(salesQuartersFrom({ facts: { "ifrs-full": { Revenue: { units: { EUR: years } } } } }), []);
  assertEquals(salesQuartersFrom(factsFile({ Revenues: years })), []);
  assertEquals(salesQuartersFrom(null), []);
});

// The same reports, with some amounts counted another way.
const recount = (facts: TestFact[], fits: (f: TestFact) => boolean, share = 0.5) =>
  facts.map((f) => (fits(f) ? { ...f, val: f.val * share } : f));

Deno.test("quarters: a changed amount is only set against one counted the same way", () => {
  const facts = reportsOf(calendarQuarters(2023, SALES));
  // Half the company was sold in 2025: every report of 2025 leaves it out, also in the numbers of 2024.
  const sold = recount(facts, (f) => f.filed > "2025-04-01");
  const quarters = salesQuartersFrom(factsFile({ Revenues: sold }));
  assertEquals(pair(at(quarters, "2024-06-30")), [105, 101]);
  assertEquals(pair(at(quarters, "2024-12-31")), [107, 103]);
  assertEquals(pair(at(quarters, "2025-06-30")), [54.5, 52.5]);
  assertEquals(pair(at(quarters, "2025-12-31")), [55.5, 53.5]);

  // A small part, sold in the last weeks of 2025: the yearly report leaves it out, the nine months still have it.
  const late = recount(facts, (f) => f.filed > "2026-01-01", 0.9);
  assertEquals(at(salesQuartersFrom(factsFile({ Revenues: late })), "2025-12-31"), undefined);
});

Deno.test("quarters: a correction wins, and the day stays the one of the first report", () => {
  const facts = reportsOf(calendarQuarters(2023, SALES));
  const fix = (end: string, form: string, filed: string, by: number) =>
    facts.filter((f) => f.accn === `r-${end}`)
      .map((f) => ({ ...f, accn: "fix", form, filed, val: f.end === end ? f.val + by : f.val }));
  const quarter = salesQuartersFrom(
    factsFile({ Revenues: [...facts, ...fix("2025-09-30", "10-Q/A", "2025-12-01", -10)] }),
  );
  assertEquals(pair(at(quarter, "2025-09-30")), [100, 106]);
  assertEquals(at(quarter, "2025-09-30")?.filed, "2025-10-30");
  // The nine months went down by 10 as well, the year did not.
  assertEquals(pair(at(quarter, "2025-12-31")), [121, 107]);
  const year = salesQuartersFrom(
    factsFile({ Revenues: [...facts, ...fix("2025-12-31", "10-K/A", "2026-04-01", -5)] }),
  );
  assertEquals([...pair(at(year, "2025-12-31"))!, at(year, "2025-12-31")?.filed], [106, 107, "2026-02-19"]);
});

Deno.test("quarters: another tag is a gap, unless the new reports give the year before under it too", () => {
  const facts = reportsOf(calendarQuarters(2023, SALES));
  const old = facts.filter((f) => f.filed < "2025-04-01");
  const now = facts.filter((f) => f.filed > "2025-04-01");
  const both = salesQuartersFrom(factsFile({ SalesRevenueNet: old, [CONTRACTS]: now }));
  assertEquals(both.map(pair), SALES.slice(4).map((val) => [val, val - 4]));

  const alone = salesQuartersFrom(
    factsFile({ SalesRevenueNet: old, [CONTRACTS]: now.filter((f) => f.start >= "2025") }),
  );
  assertEquals(pair(at(alone, "2024-12-31")), [107, 103]);
  assertEquals(pair(at(alone, "2025-09-30")), [110, null]);
  // The year under one tag and its nine months under another: no fourth quarter.
  const split = salesQuartersFrom(factsFile({
    Revenues: facts.filter((f) => f.accn === "r-2025-12-31"),
    [CONTRACTS]: facts.filter((f) => f.accn !== "r-2025-12-31"),
  }));
  assertEquals(split.at(-1)?.end, "2025-09-30");
});

Deno.test("quarters: a utility's total counts, not the part from contracts, also when losses make it the smaller", () => {
  const facts = factsFile({
    [CONTRACTS]: reportsOf(calendarQuarters(2023, SALES)),
    RegulatedAndUnregulatedOperatingRevenue: reportsOf(
      calendarQuarters(2023, SALES.map((sales, i) => sales + (i % 2 ? 10 : -10))),
    ),
  });
  const quarters = salesQuartersFrom(facts);
  assertEquals(quarters.map((q) => q.sales), [94, 115, 96, 117, 98, 119, 100, 121]);
  assertEquals([...new Set(quarters.map((q) => q.tag))], ["RegulatedAndUnregulatedOperatingRevenue"]);
  // A name used for a corner of the sales is not the total. Beside it, nothing says the contracts are all.
  const corner = factsFile({
    [CONTRACTS]: reportsOf(calendarQuarters(2023, SALES)),
    RegulatedAndUnregulatedOperatingRevenue: reportsOf(calendarQuarters(2023, SALES.map(() => 5))),
  });
  assertEquals(salesQuartersFrom(corner).map((q) => q.sales), []);
});

Deno.test("quarters: `Revenues` that a report shows to be a part, or nothing, is not the sales", () => {
  const year = (sales: number) => reportsOf(calendarQuarters(2025, Array(6).fill(sales)));
  const contracts = "RevenueFromContractWithCustomerExcludingAssessedTax";
  const newest = (tags: Record<string, number>) =>
    salesQuartersFrom(factsFile(Object.fromEntries(Object.entries(tags).map(([tag, n]) => [tag, year(n)]))))
      .at(-1)?.sales;
  // Autohome; NetApp, whose gross profit and costs add up to the sales from contracts; Flowserve.
  assertEquals(newest({ Revenues: 80, [contracts]: 1600 }), 1600);
  assertEquals(newest({ Revenues: 2097, [contracts]: 2300, GrossProfit: 1517, CostOfRevenue: 783 }), 2300);
  assertEquals(newest({ Revenues: 0, [contracts]: 1200 }), 1200);
  // Zions: its interest alone is more than five times that.
  assertEquals(newest({ Revenues: 192, InterestAndDividendIncomeOperating: 1046 }), undefined);
  // A lender that pays most of its interest on: 400 is what is left, with its fees.
  const lender = { InterestAndDividendIncomeOperating: 920, InterestExpense: 560, NoninterestIncome: 40 };
  assertEquals(newest({ Revenues: 400, ...lender }), 400);
  assertEquals(newest({ Revenues: 300, ...lender }), undefined);
  // One old quarter given as zero loses only itself, and never makes a part (60) stand for the whole (100).
  const slip = year(100).map((f) =>
    f.start === "2025-01-01" && f.end === "2025-03-31" ? { ...f, val: 0 } : f
  );
  const late = reportsOf(calendarQuarters(2025, Array(8).fill(100))).map((f) =>
    f.end === "2025-03-31" ? { ...f, val: 0 } : f
  );
  const part = reportsOf(calendarQuarters(2025, Array(8).fill(60)));
  const kept = salesQuartersFrom(factsFile({ Revenues: late, [contracts]: part }));
  assertEquals([kept.at(-1)?.sales, kept.some((q) => q.end === "2025-03-31")], [100, false]);
  assertEquals(
    salesQuartersFrom(factsFile({ Revenues: slip, [contracts]: year(60) })).every((q) => q.sales === 100),
    true,
  );
  // Caterpillar: with the money its bank earns, the total is the larger one.
  assertEquals(
    newest({ Revenues: 17000, [contracts]: 16000, GrossProfit: 5000, CostOfRevenue: 11000 }),
    17000,
  );
});
