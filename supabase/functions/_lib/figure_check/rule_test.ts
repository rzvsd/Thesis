import { assertEquals } from "jsr:@std/assert@1.0.13";
import { contradictions } from "./arithmetic.ts";
import { mainPeriods, refusalIn, type Strictness, verdict } from "./rule.ts";
import type { CheckablePack, CheckedFigure, PackCheck } from "./types.ts";

const FIELDS = ["revenue", "net_income", "eps_diluted", "operating_cash_flow"];
const VALUES = { revenue: 100, net_income: 10, eps_diluted: 1, operating_cash_flow: 20 };

function pack(figures: CheckedFigure[] = [], check: Partial<PackCheck> = {}): CheckablePack {
  const left = figures.filter((one) => one.status === "different");
  const row = (fiscal_year: number) => {
    const values = { fiscal_year, period_end: `${fiscal_year}-12-31`, ...VALUES, cash: 5 };
    return Object.fromEntries(
      Object.entries(values).filter(([field]) =>
        !left.some((one) => one.field === field && one.period === `${fiscal_year}-FY`)
      ),
    ) as typeof values;
  };
  const same = [2023, 2024, 2025].flatMap((year) =>
    FIELDS.map((field): CheckedFigure => ({ period: `${year}-FY`, field, status: "same" }))
  );
  const given = new Set(figures.map((one) => `${one.period} ${one.field}`));
  return {
    cik: "1",
    currency: "USD",
    annual: [2023, 2024, 2025].map(row),
    latest_filing: {
      accession: "a",
      form: "10-K",
      filing_date: "",
      period_end: "2025-12-31",
      period_label: "2025-FY",
    },
    check: {
      version: 1,
      checked_at: "",
      done: true,
      reports: [],
      figures: [...same.filter((one) => !given.has(`${one.period} ${one.field}`)), ...figures],
      counts: { shown: 0, checked: 0, worked_out: 0, left_out: 0 },
      ...check,
    },
  };
}
const answer = (one: CheckablePack | null, priced: boolean, strictness: Strictness = "main") =>
  verdict(one, { strictness, priced }).why ?? "delivered";
const all = (one: CheckablePack | null, priced = true) =>
  (["main", "all", "warn"] as const).map((strictness) => answer(one, priced, strictness));

Deno.test("rule: the main periods are the asked one, a year before it, and the two newest years", () => {
  const one = pack();
  assertEquals(mainPeriods(one), ["2024-FY", "2025-FY"]);
  one.latest_filing!.period_label = "2026-Q2";
  assertEquals(mainPeriods(one), ["2024-FY", "2025-FY", "2026-Q2", "2025-Q2"]);
});

Deno.test("rule: everything as printed is delivered, however strict", () => {
  assertEquals(all(pack()), ["delivered", "delivered", "delivered"]);
});

Deno.test("rule: a main figure that differs stops the Deep Dive, also of a free company", () => {
  const sales = pack([{ period: "2025-FY", field: "revenue", status: "different" }]);
  assertEquals(all(sales), ["different", "different", "delivered"]);
  assertEquals(all(sales, false), ["different", "different", "delivered"]);
  // Another figure, or an older year: left out.
  assertEquals(all(pack([{ period: "2025-FY", field: "cash", status: "different" }])), [
    "delivered",
    "different",
    "delivered",
  ]);
  assertEquals(
    answer(pack([{ period: "2023-FY", field: "revenue", status: "different" }]), true),
    "delivered",
  );
});

Deno.test("rule: a figure that differs and is still in the pack is never delivered", () => {
  const one = pack([{ period: "2025-FY", field: "cash", status: "different" }]);
  (one.annual[2] as unknown as Record<string, number>).cash = 6;
  assertEquals(all(one), ["different", "different", "different"]);
});

Deno.test("rule: not checked is refused when it costs money, and delivered when it is free", () => {
  const { check: _check, ...unchecked } = pack();
  for (const one of [null, unchecked, pack([], { done: false, why: "sec_refused" })]) {
    assertEquals(all(one), ["not_checked", "not_checked", "not_checked"]);
    assertEquals(all(one, false), ["delivered", "delivered", "delivered"]);
  }
});

Deno.test("rule: a main figure nobody could find is not sold; one the company never reports is fine", () => {
  const open = pack([{ period: "2024-FY", field: "eps_diluted", status: "not_found" }]);
  assertEquals([all(open), answer(open, false)], [
    ["not_confirmed", "not_confirmed", "delivered"],
    "delivered",
  ]);
  // Shown, but the check does not speak of it.
  const silent = pack();
  silent.check!.figures = silent.check!.figures.filter((one) => one.field !== "net_income");
  assertEquals(answer(silent, true), "not_confirmed");
  // The report prints it and we do not show it.
  const missing = pack([{ period: "2025-FY", field: "revenue", status: "missing" }]);
  delete (missing.annual[2] as unknown as Record<string, unknown>).revenue;
  assertEquals(answer(missing, true), "not_confirmed");
  missing.check!.figures = missing.check!.figures.filter((one) => one.status !== "missing");
  assertEquals(answer(missing, true), "delivered");
});

Deno.test("rule: a period without numbers is not sold, and may be tried again tomorrow", () => {
  const one = pack();
  one.latest_filing!.period_label = "2026-Q1";
  assertEquals([all(one), answer(one, false)], [["no_numbers", "no_numbers", "no_numbers"], "delivered"]);
  assertEquals(refusalIn(verdict(one, { strictness: "main", priced: true }).message), "not_yet");
});

Deno.test("rule: a report that did not open is no proof against a number nobody found", () => {
  const open = (field: string) =>
    pack([{ period: "2025-FY", field, status: "not_found" }], { why: "no_pages" });
  assertEquals([answer(open("revenue"), true), answer(open("cash"), true)], ["not_checked", "delivered"]);
  assertEquals(
    refusalIn(verdict(open("revenue"), { strictness: "main", priced: true }).message),
    "not_opened",
  );
});

Deno.test("rule: no report prints the profit per share of a fourth quarter", () => {
  const one = pack([{ period: "2025-Q4", field: "eps_diluted", status: "not_found" }]);
  one.latest_filing!.period_label = "2025-Q4";
  one.quarters = [{
    label: "2025-Q4",
    fiscal_year: 2025,
    fiscal_quarter: 4,
    period_start: "2025-10-01",
    period_end: "2025-12-31",
    filed: "2026-02-20",
    ...{ eps_diluted: 0.3, net_income: 3 },
  }];
  one.check!.figures.push({ period: "2025-Q4", field: "net_income", status: "worked_out" });
  assertEquals(answer(one, true), "delivered");
});

Deno.test("rule: the reader hears which figure it is, and that the payment stays good", () => {
  const { message } = verdict(pack([{ period: "2025-FY", field: "revenue", status: "different" }]), {
    strictness: "main",
    priced: true,
  });
  assertEquals(
    message,
    "This Deep Dive was not delivered. Our numbers are not the ones in the company's report (sales 2025-FY). We do not " +
      "hand over numbers that we could not confirm. If you paid for it, your payment stays valid: you can use it again.",
  );
});

Deno.test("rule: a refusal is recognised by its message, and one that can be over tomorrow is told apart", () => {
  const { check: _check, ...unchecked } = pack();
  const said = (one: CheckablePack | null) =>
    refusalIn(verdict(one, { strictness: "main", priced: true }).message);
  assertEquals([said(null), said(unchecked)], ["not_opened", "not_opened"]);
  assertEquals(said(pack([{ period: "2025-FY", field: "revenue", status: "different" }])), "numbers");
  assertEquals(said(pack([{ period: "2025-FY", field: "revenue", status: "not_found" }])), "numbers");
  for (const other of [undefined, "", "Job could not be queued."]) assertEquals(refusalIn(other), undefined);
});

Deno.test("own sums: quarters that do not add up, more profit than sales, wrong days", () => {
  const starts = ["2025-01-01", "2025-04-01", "2025-07-01", "2025-10-01"];
  const ends = ["2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31"];
  const one = (change: Record<string, unknown> = {}): CheckablePack => ({
    cik: "1",
    currency: "USD",
    latest_filing: null,
    annual: [{
      fiscal_year: 2025,
      period_end: "2025-12-31",
      ...{ revenue: 100, gross_profit: 40, net_income: 8 },
    }],
    quarters: starts.map((period_start, k) => ({
      label: `2025-Q${k + 1}`,
      fiscal_year: 2025,
      fiscal_quarter: k + 1,
      period_start,
      period_end: ends[k]!,
      filed: "2026-02-20",
      ...{ revenue: 25, net_income: 2 },
      ...(k === 3 ? change : {}),
    })),
  });
  const wrong = (change?: Record<string, unknown>) =>
    contradictions(one(change)).map(({ period, field, why }) => `${period} ${field} ${why}`);
  assertEquals(wrong(), []);
  assertEquals(wrong({ revenue: 40 }), ["2025-Q4 revenue quarters_and_year"]);
  // Counted in another way since: the two do not belong together.
  assertEquals(wrong({ revenue: 40, recounted_since: 1 }), []);
  assertEquals(wrong({ gross_profit: 30 }), ["2025-Q4 gross_profit more_than_sales"]);
  assertEquals(wrong({ operating_cash_flow: 9, capex: 2, free_cash_flow: 9 }), [
    "2025-Q4 free_cash_flow cash_flow_parts",
  ]);
  assertEquals(wrong({ period_start: "2025-11-15" }), ["2025-Q4 revenue dates", "2025-Q4 net_income dates"]);
});

Deno.test("rule: what the last reader upholds, or could not finish reading, is not sold", () => {
  const kind = (more: Partial<CheckablePack>, priced = true) => {
    const { ok, message } = verdict({ ...pack(), ...more }, { strictness: "main", priced });
    return ok ? "sold" : refusalIn(message);
  };
  assertEquals(kind({}), "sold");
  assertEquals(kind({ reading: { review: { objections: [] } } }), "sold");
  assertEquals(kind({ reading: { review: { objections: [{}] } } }), "conclusions");
  assertEquals(kind({ reading: {} }), "not_read");
  assertEquals(kind({ reading_failed: true }), "not_read");
  // A free one goes out as before.
  assertEquals(kind({ reading_failed: true }, false), "sold");
});
