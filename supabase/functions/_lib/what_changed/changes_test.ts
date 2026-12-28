import { assertEquals } from "jsr:@std/assert@1.0.13";
import { fallingCompany, fullYear, quarter, quartersOf, yearsOf } from "../autopsy/testing.ts";
import type { HistoryQuarter } from "../sec/history.ts";
import { assertNewWords } from "../testing/old_words.ts";
import { type Change, changesBetween } from "./changes.ts";
import { type HeldDive, pairOf, updateOf } from "./dives.ts";
import { periodsFrom } from "../sec/periods.ts";

const told = (changes: Change[] | null) => changes?.map((c) => [c.key, c.tone, c.text]);

// 2024 and 2025 with these parts on top of steady quarters, then 2026.
function company(parts: Record<string, Partial<HistoryQuarter>> = {}, until = 3) {
  const names = [2023, 2024, 2025].flatMap((y) => [1, 2, 3, 4].map((n) => `${y}-Q${n}`))
    .concat(Array.from({ length: until }, (_, i) => `2026-Q${i + 1}`));
  return {
    history: yearsOf([fullYear(2023), fullYear(2024), fullYear(2025)]),
    quarterHistory: quartersOf(names.map((name) => quarter(name, parts[name]))),
  };
}

Deno.test("what changed: a steady company has nothing to tell", () => {
  assertEquals(changesBetween(company(), "2026-Q1", "2026-Q3"), []);
});

Deno.test("what changed: better first, then worse, the new warning last and never named in its line", () => {
  // The example of the owner: more cash, slower sales for the second quarter in a row, and a new warning.
  const c = company({
    "2026-Q1": { revenue: 120 },
    "2026-Q2": { revenue: 112 },
    "2026-Q3": { revenue: 105, free_cash_flow: 40, net_income: 12 },
  });
  const changes = changesBetween(c, "2026-Q2", "2026-Q3")!;
  assertEquals(told(changes), [
    ["cash", "better", "Cash generation improved."],
    ["growth", "worse", "Sales growth slowed for the second quarter in a row."],
    ["new_warnings", "warning", "A new warning sign appeared that wasn’t there before."],
  ]);
  assertEquals(changes.map((x) => x.detail), [
    "Free cash flow in twelve months: $88, $64 before.",
    "Sales grew 5% against the same quarter a year earlier. At the earlier report they grew 12%.",
    "Profit fell 20% in a year.",
  ]);
});

Deno.test("what changed: a change that is a warning now is told once", () => {
  const changes = changesBetween(fallingCompany(), "2025-Q4", "2026-Q3")!;
  // Sales, margin and cash all got worse, and all are among the new warnings.
  assertEquals(told(changes)?.map(([key]) => key), ["new_warnings"]);
  assertEquals(changes[0].text, "Four new warning signs appeared that weren’t there before.");
});

Deno.test("what changed: a warning sign that is gone", () => {
  const c = company({ "2026-Q1": { net_income: 5 } });
  assertEquals(told(changesBetween(c, "2026-Q1", "2026-Q2")), [
    ["gone_warnings", "better", "An earlier warning sign is gone."],
  ]);
});

Deno.test("what changed: a longer quarter and sales counted anew say nothing about growth or margin", () => {
  const longer = company({ "2026-Q3": { revenue: 108, period_start: "2026-06-24" } });
  assertEquals(changesBetween(longer, "2026-Q2", "2026-Q3"), []);
  const again = { recounted_since: 1, operating_margin: 5 };
  const old = company({
    "2024-Q3": again,
    "2024-Q4": again,
    "2025-Q1": again,
    "2025-Q2": again,
  });
  assertEquals(told(changesBetween(old, "2025-Q2", "2026-Q3"))?.some(([key]) => key === "margin"), false);
});

Deno.test("what changed: two years as years, a year and a quarter by its last twelve months", () => {
  const years = {
    history: yearsOf([fullYear(2023), fullYear(2024), fullYear(2025, { revenue: 440 })]),
    quarterHistory: company().quarterHistory,
  };
  assertEquals(told(changesBetween(years, "2024-FY", "2025-FY")), [
    ["growth", "better", "Sales growth picked up."],
  ]);
  assertEquals(changesBetween(years, "2025-FY", "2026-Q3"), []);
});

Deno.test("what changed: null without the figures of one of the two, or the wrong way round", () => {
  assertEquals(changesBetween(company(), "2019-Q1", "2026-Q3"), null);
  assertEquals(changesBetween(company(), "2026-Q3", "2026-Q1"), null);
  assertEquals(changesBetween({ history: null, quarterHistory: null }, "2024-FY", "2025-FY"), null);
});

Deno.test("what changed: with too few figures it never says that nothing changed", () => {
  const bare = { free_cash_flow: null, debt: null, cash: null, operating_margin: null };
  const years = [fullYear(2023), fullYear(2024), fullYear(2025)];
  const known = { history: yearsOf(years), quarterHistory: null };
  assertEquals(changesBetween(known, "2024-FY", "2025-FY"), []);
  const c = { history: yearsOf(years.map((y) => ({ ...y, ...bare }))), quarterHistory: null };
  assertEquals(changesBetween(c, "2024-FY", "2025-FY"), null);
  // What can be told is still told.
  const more = {
    history: yearsOf(years.map((y, i) => ({ ...y, ...bare, shares: 10 + i }))),
    quarterHistory: null,
  };
  assertEquals(changesBetween(more, "2024-FY", "2025-FY")?.length, 1);
});

Deno.test("what changed: no old words", () => {
  const bad = { revenue: 80, operating_margin: 10, free_cash_flow: 2, cash: 10, debt: 300, shares: 130 };
  const all = [
    ...changesBetween(company({ "2026-Q3": bad }), "2026-Q2", "2026-Q3")!,
    ...changesBetween(company({ "2026-Q2": bad }), "2026-Q2", "2026-Q3")!,
    ...changesBetween(company({ "2026-Q2": { shares: 130 } }), "2026-Q1", "2026-Q2")!,
  ];
  assertNewWords(all.flatMap((c) => [c.text, c.detail]), "What changed");
});

const dive = (period: string): HeldDive => ({
  ticker: "SMPL",
  period,
  report_id: `r-${period}`,
  got_at: "2026-09-14T10:00:00.000Z",
  paid: true,
});

Deno.test("pair: the last one they have against a newer report, else their last two", () => {
  const { history, quarterHistory } = company();
  const list = periodsFrom(history, quarterHistory);
  const names = (periods: string[]) => {
    const pair = pairOf(periods.map(dive), list);
    return pair && [pair.before.period, pair.after.period, pair.after.report_id, pair.after.filed];
  };
  assertEquals(names([]), null);
  assertEquals(names(["2024-FY", "2026-Q2"]), ["2026-Q2", "2026-Q3", null, "2026-11-15"]);
  assertEquals(names(["2026-Q3", "2024-FY", "2026-Q2"]), ["2026-Q2", "2026-Q3", "r-2026-Q3", "2026-11-15"]);
  assertEquals(names(["2026-Q3"]), null);
  // The year ends with its fourth quarter: neither is newer.
  assertEquals(pairOf([dive("2025-Q4")], { newest: "2025-FY", years: [], quarters: [] }), null);
  assertEquals(updateOf([dive("2019-Q1")], { history, quarterHistory })?.changes, null);
});

Deno.test("what changed: a bank gets no line and no warning about its cash and its debt", () => {
  const parts = { "2026-Q3": { free_cash_flow: -40, debt: 900, cash: 5, net_income: -3 } };
  const keys = (sic: number) =>
    changesBetween({ ...company(parts), stress: { sic } }, "2026-Q2", "2026-Q3")!
      .map((c) => `${c.key}: ${c.detail}`).join(" ");
  assertEquals(/cash|debt/i.test(keys(3571)), true);
  assertEquals(/cash|debt/i.test(keys(6021)), false);
  // The rest is told as for everybody.
  assertEquals(keys(6021), "new_warnings: It made a loss.");
  // Steady is an answer there too, from the figures that count.
  assertEquals(changesBetween({ ...company(), stress: { sic: 6021 } }, "2026-Q1", "2026-Q3"), []);
});
