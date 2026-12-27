import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { readMonth, sessionsTo } from "../../sec/price_month.ts";
import type { MonthPrice } from "../../sec/month_prices.ts";
import { monthHtml, monthText } from "./month_action.ts";

const END = "2026-10-21";
const DAYS = sessionsTo(END);
const BOX = [100, 102, 104, 102, 100, 101, 104, 103, 100, 102, 104, 102, 100, 102, 103];
const answer = (prices: number[]) => readMonth(prices.map((price, i): MonthPrice => [DAYS[i], price]), END);
// SPEC section 4.
const BANNED =
  /\b(buy|sell|hold|target|cheap|expensive|upside|downside|entry|exit|stop|bullish|bearish)\b|[—!]/i;

const MONTHS: Record<string, number[]> = {
  breakout: [...BOX, 107, 104.5, 106, 107, 107, 107.5],
  breakoutDown: [...BOX, 97, 96.5, 96, 97, 97, 96],
  failed: [...BOX, 111, 110, 103, 102, 102, 103],
  range: [...BOX, 101, 103, 102, 100, 102, 101],
  rise: Array.from({ length: 21 }, (_, i) => 100 * 1.01 ** i),
  fall: Array.from({ length: 21 }, (_, i) => 100 * 0.99 ** i),
};

Deno.test("every kind of month has both directions, its prices, and no advice", () => {
  for (const [name, prices] of Object.entries(MONTHS)) {
    const got = answer(prices);
    assert(got.ok, name);
    const t = monthText(got.read, END);
    assertEquals(t.next.map((one) => one.dir), ["up", "down"], name);
    assertEquals(t.levels.filter((one) => one.now).length, 1, name);
    const html = monthHtml(got, END);
    assert(
      !BANNED.test(html.replace(/<[^>]*>/g, " ")),
      `${name}: ${html.replace(/<[^>]*>/g, " ").match(BANNED)?.[0]}`,
    );
    assert(!/NaN|undefined|Infinity/.test(html), name);
    // Every letter in the text is on both charts.
    for (const one of t.seen) {
      assertEquals(html.split(`text-anchor="middle">${one.mark}</text>`).length, 3, name);
    }
  }
});

Deno.test("a rise without a rest is a rise, not a month without direction", () => {
  const got = answer(MONTHS.rise);
  assert(got.ok);
  assertEquals(monthText(got.read, END).next.map((one) => one.then), [
    "The rise goes on.",
    "The whole rise of this month is undone.",
  ]);
});

Deno.test("too few prices: it says so and draws nothing", () => {
  const html = monthHtml(readMonth([[DAYS[3], 10]], END), END);
  assert(html.includes("only 1 of its 21 closing prices"));
  assert(!html.includes("<svg"));
});
