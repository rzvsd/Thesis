import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import type { MonthPrice } from "./month_prices.ts";
import { readYear } from "./price_year.ts";

const END = "2026-10-28";
// The 25th of each month, October 2025 to October 2026.
const year = (prices: Array<number | null>): MonthPrice[] =>
  prices.flatMap((price, i): MonthPrice[] =>
    price === null ? [] : [[new Date(Date.UTC(2025, 9 + i, 25)).toISOString().slice(0, 10), price]]
  );

Deno.test("the last price of each month, nothing after the report and nothing older than the year", () => {
  const days = year([100, 110, 120, 130, 120, 110, 100, 110, 120, 130, 140, 135, 150]);
  const got = readYear([["2025-09-30", 1], ["2025-10-02", 5], ...days, ["2026-10-29", 999]], END);
  assert(got.ok);
  assertEquals(got.read.prices.length, 13);
  assertEquals([got.read.prices[0].price, got.read.prices[12].price], [100, 150]);
  assertEquals([got.read.high.price, got.read.floor!.price, got.read.ceiling], [150, 100, undefined]);
  assertEquals(got.read.lately!.from.price, 130);
});

Deno.test("too few months or an old last price: no reading", () => {
  const all = [100, 110, 120, 130, 120, 110, 100, 110, 120, 130, 140, 135, 150];
  assertEquals(readYear(year(all.map((price, i) => i < 3 ? null : price)), END).ok, false);
  assertEquals(readYear(year(all.map((price, i) => i === 12 ? null : price)), END).ok, false);
  assertEquals(readYear([], END).ok, false);
});
