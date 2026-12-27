import { assertEquals } from "jsr:@std/assert@1.0.13";
import { pricePath, splitsAfter, whatMoved } from "./price.ts";
import { statesOf } from "./states.ts";
import { fallingCompany, fullYear, pricesOf, yearsOf } from "./testing.ts";

const bought = (bought_on: string, paid: number | null = null, now: [number, string] | null = null) => ({
  bought_on,
  paid,
  price_now: now?.[0] ?? null,
  price_now_on: now?.[1] ?? null,
});
const [then, now] = (() => {
  const { history, quarterHistory } = fallingCompany();
  const states = statesOf(history, quarterHistory);
  return [states.find((s) => s.period === "2025-Q4")!, states.at(-1)!];
})();

Deno.test("price: the nearest month of the SEC, or what the person typed", () => {
  const prices = pricesOf("2026-01", [10, 11, 12, 9, 8]);
  const path = pricePath(prices, bought("2026-03-02"))!;
  assertEquals([path.from, path.to, path.change], [
    { on: "2026-02-28", price: 11, by: "sec" },
    { on: "2026-05-31", price: 8, by: "sec" },
    -27.3,
  ]);
  const typed = pricePath(prices, bought("2026-03-02", 12, [6, "2026-06-10"]))!;
  assertEquals([typed.from.by, typed.to, typed.change, typed.odd], [
    "you",
    { on: "2026-06-10", price: 6, by: "you" },
    -50,
    false,
  ]);
  // An older typed price gives way to a newer one from the SEC.
  assertEquals(pricePath(prices, bought("2026-03-02", 12, [6, "2026-05-10"]))!.to.by, "sec");
});

Deno.test("price: nothing to compare is null", () => {
  assertEquals(pricePath(undefined, bought("2026-03-02")), null);
  assertEquals(pricePath(undefined, bought("2026-03-02", 10)), null);
  assertEquals(pricePath(undefined, bought("2026-03-02", 10, [20, "2026-04-01"]))?.change, 100);
  // Bought after the newest price, or long before the first one.
  const prices = pricesOf("2026-01", [10, 11]);
  assertEquals(pricePath(prices, bought("2026-03-05")), null);
  assertEquals(pricePath(prices, bought("2024-03-05")), null);
});

Deno.test("price: a typed price is put on today's share count, unless the broker did it already", () => {
  const prices = pricesOf("2026-01", [100, 101, 102, 103], [["2026-03-10", 10]]);
  assertEquals(splitsAfter(prices.splits, "2026-02-01"), 10);
  assertEquals(splitsAfter(prices.splits, "2026-03-10"), 1);
  for (const paid of [1000, 100]) {
    const path = pricePath(prices, bought("2026-02-01", paid))!;
    assertEquals([path.from.price, path.odd], [100, false]);
  }
  assertEquals(pricePath(prices, bought("2026-02-01", 5))!.odd, true);
});

Deno.test("price: a fall is the business times the price tag", () => {
  const path = pricePath(pricesOf("2026-02", [12, 6.3]), bought("2026-02-28"))!;
  const moved = whatMoved(path, then, now, [], true)!;
  assertEquals(moved, {
    by: "profit",
    then: 0.6,
    now: 0.45,
    tag_then: 20,
    tag_now: 14,
    business_price: 9,
    business: -25,
    tag: -30,
  });
  assertEquals(Math.round((1 - 0.25) * (1 - 0.3) * 1000) / 10 - 100, path.change);
});

Deno.test("price: with a loss sales stand in, and a split changes nothing", () => {
  const loss = { ...now, eps: -1 };
  const path = pricePath(pricesOf("2026-02", [12, 6]), bought("2026-02-28"))!;
  const bySales = whatMoved(path, then, loss, [], true)!;
  assertEquals([bySales.by, bySales.then, bySales.now], ["sales", 4, 3.7]);
  assertEquals(whatMoved(path, then, loss, [], false), null);
  // Two for one in between: the old report still counts the old shares.
  const old = { ...then, eps: 1.2 };
  assertEquals(whatMoved(path, old, now, [["2026-03-10", 2]], true)?.then, 0.6);
  // A profit that fell to a tenth says little about one year.
  assertEquals(whatMoved(path, then, { ...now, eps: 0.06 }, [], true)?.by, "sales");
  const [none] = statesOf(yearsOf([fullYear(2025, { eps: null, shares: null })]), null);
  assertEquals(whatMoved(path, none, now, [], true), null);
});
