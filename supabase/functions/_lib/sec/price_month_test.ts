import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1.0.13";
import type { MonthPrice } from "./month_prices.ts";
import { lastSession, type MonthRead, readMonth, sessionsTo } from "./price_month.ts";

const END = "2026-10-21";
const DAYS = sessionsTo(END);
// One price a trading day; null is a missing day.
const month = (prices: Array<number | null>): MonthPrice[] =>
  prices.flatMap((price, i): MonthPrice[] => price === null ? [] : [[DAYS[i], price]]);
const read = (prices: Array<number | null>): MonthRead => {
  const answer = readMonth(month(prices), END);
  assert(answer.ok);
  return answer.read;
};
const BOX = [100, 102, 104, 102, 100, 101, 104, 103, 100, 102, 104, 102, 100, 102, 103];

Deno.test("the month ends with the last close before the report", () => {
  assertEquals(lastSession("2026-10-21T22:15:00Z"), "2026-10-21"); // 18:15 in New York
  assertEquals(lastSession("2026-11-02T17:41:00Z"), "2026-10-30"); // a Monday at noon
  assertEquals(lastSession("2026-10-22T00:12:00Z"), "2026-10-21"); // still the 21st there
  assertEquals(DAYS.length, 21);
  assert(!sessionsTo("2026-09-10").includes("2026-09-07")); // Labor Day
});

Deno.test("too few days, a long hole or an old last price: no reading", () => {
  const some = Array.from({ length: 21 }, (_, i) => 100 + i);
  const hide = (from: number, to: number) => some.map((price, i) => i >= from && i <= to ? null : price);
  assertEquals(readMonth(month(some.map((price, i) => i % 2 ? price : null)), END).ok, false);
  assertEquals(readMonth(month(hide(8, 12)), END).ok, false);
  assertEquals(readMonth(month(hide(8, 11)), END).ok, true);
  assertEquals(readMonth(month(hide(18, 20)), END).ok, false);
  assertEquals(readMonth([], END).ok, false);
});

Deno.test("a close above the box is a breakout, with the box height added on top", () => {
  const m = read([...BOX, 107, 104.5, 106, 107, 107, 107.5]);
  assertEquals(m.shape, "breakout");
  assertEquals([m.box!.bottom, m.box!.top], [100, 104]);
  assertEquals(m.breakout!.close.on, DAYS[15]);
  assertAlmostEquals(m.breakout!.measured, 108);
  assertEquals(m.breakout!.reached, false);
  assertEquals(m.breakout!.test!.on, DAYS[16]);
  assertEquals(m.breakout!.back, undefined);
});

Deno.test("back in the box: a failed breakout, also downwards", () => {
  assertEquals(read([...BOX, 111, 110, 103, 102, 102, 103]).shape, "failed_breakout");
  const down = read([...BOX, 97, 96.5, 96, 97, 97, 96]);
  assertEquals(down.shape, "breakout");
  assertAlmostEquals(down.breakout!.measured, 96);
  assertEquals(down.breakout!.reached, true);
});

Deno.test("sideways to the end is a range; a steady rise is a trend", () => {
  assertEquals(read([...BOX, 101, 103, 102, 100, 102, 101]).shape, "range");
  const rise = read(Array.from({ length: 21 }, (_, i) => 100 * 1.01 ** i));
  assertEquals([rise.shape, rise.dir], ["trend", "up"]);
  assertEquals(rise.oneWay!.days, 20);
});

Deno.test("a large step over missing days keeps its days", () => {
  const m = read([...BOX.slice(0, 12), null, null, 90, 90.5, 90, 91, 90, 90.5, 90]);
  assertEquals([m.big!.before.on, m.big!.after.on], [DAYS[11], DAYS[14]]);
  assert(m.big!.percent < -11);
});

Deno.test("out, back and out again: the last way out counts", () => {
  const m = read([...BOX, 111, 103, 102, 111, 112, 112]);
  assertEquals([m.shape, m.breakout!.close.on], ["breakout", DAYS[18]]);
  const other = read([...BOX, 111, 103, 102, 94, 93, 93]);
  assertEquals([other.shape, other.breakout!.level], ["breakout", 100]);
});

Deno.test("a price that never moves has no pattern", () => {
  assertEquals(read(Array(21).fill(10)).shape, "mixed");
});
