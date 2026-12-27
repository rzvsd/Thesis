import { assertEquals } from "jsr:@std/assert@1.0.13";
import { signsOf } from "./signs.ts";
import { statesOf } from "./states.ts";
import { fallingCompany, fullYear, quarter, quartersOf, yearsOf } from "./testing.ts";

Deno.test("states: twelve months are four quarters, and the profit per share follows the reports", () => {
  const { history, quarterHistory } = fallingCompany();
  const states = statesOf(history, quarterHistory);
  const newest = states.at(-1)!;
  assertEquals([newest.period, newest.filed], ["2026-Q3", "2026-11-15"]);
  assertEquals([newest.sales, newest.profit, newest.free_cash_flow], [370, 45, 34]);
  // 0.60 for 2025, plus 0.30 this year, minus 0.45 for the same quarters of 2025.
  assertEquals(newest.eps, 0.45);
  assertEquals(newest.versus, {
    sales_change: -9.999999999999998,
    profit: 10,
    profit_before: 15,
    margin: 14,
    margin_before: 20,
    shares_change: 0,
  });
  // A year that ends with a quarter is the year's own report; the first year has no four quarters before it.
  assertEquals(states.find((s) => s.period === "2025-Q4")?.eps, 0.6);
  assertEquals(states[0].period, "2023-Q4");
});

Deno.test("states: a missing quarter gives no twelve months, and yearly reports alone are enough", () => {
  const gap = [1, 2, 4].map((n) => quarter(`2025-Q${n}`));
  assertEquals(statesOf(null, quartersOf(gap)), []);
  const yearly = statesOf(yearsOf([fullYear(2024), fullYear(2025, { revenue: 440 })]), null);
  assertEquals(yearly.map((s) => [s.period, Math.round(s.versus?.sales_change ?? -1)]), [
    ["2024-FY", -1],
    ["2025-FY", 10],
  ]);
});

Deno.test("states: sales counted anew are not compared with the old ones", () => {
  const years = [fullYear(2024, { recounted_since: 1 }), fullYear(2025, { revenue: 200 })];
  assertEquals(statesOf(yearsOf(years), null)[1].versus, null);
});

Deno.test("signs: on then, came later, and off again", () => {
  const { history, quarterHistory } = fallingCompany();
  const states = statesOf(history, quarterHistory);
  const at = states.findIndex((s) => s.period === "2025-Q4");
  const signs = signsOf(states[at], states.slice(at + 1));
  assertEquals(signs.map((s) => [s.key, s.then.on, s.now.on, s.came_on]), [
    ["sales", false, true, "2026-05-15"],
    ["profit", false, true, "2026-05-15"],
    ["margin", false, true, "2026-05-15"],
    // 64 of cash on 60 of profit, then 54 on 55, 44 on 50, 34 on 45.
    ["cash", false, true, "2026-11-15"],
    ["debt", false, false, null],
    ["shares", false, false, null],
  ]);
  assertEquals(signs[0].now.text, "Sales fell 10% in a year");
  assertEquals(signs[2].now.text, "$14 of each $100, $20 a year before");
  assertEquals(signs[3].now.text, "$76 in cash for each $100 of profit");
  assertEquals(signs[4].now.text, "More cash than debt");
  // On at the purchase already: nothing came.
  assertEquals(signsOf(states.at(-1), []).map((s) => s.came_on), Array(6).fill(null));
});

Deno.test("signs: losses, debt without spare cash, new shares, and what is not reported", () => {
  const years = [
    fullYear(2024),
    fullYear(2025, { net_income: -5, free_cash_flow: -3, debt: 500, shares: 103, operating_margin: -2 }),
  ];
  const signs = signsOf(statesOf(yearsOf(years), null)[1], []);
  assertEquals(signs.map((s) => [s.now.on, s.now.text]), [
    [false, "Sales stayed about the same in a year"],
    [true, "It made a loss"],
    [true, "It lost $2.00 on each $100 of sales"],
    [true, "More cash went out than came in"],
    [true, "Debt, and no spare cash to pay it back"],
    [true, "3% more shares in a year"],
  ]);
  const bank = [fullYear(2024), fullYear(2025)].map((y) => ({ ...y, free_cash_flow: null, debt: null }));
  const unknown = signsOf(statesOf(yearsOf(bank), null)[1], []).filter((s) => s.now.on === null);
  assertEquals(unknown.map((s) => [s.key, s.now.text]), [["cash", ""], ["debt", ""]]);
  assertEquals(signsOf(undefined, []).every((s) => s.then.on === null && s.now.on === null), true);
});
