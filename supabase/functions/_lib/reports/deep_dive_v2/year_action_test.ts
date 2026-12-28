import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { readMonth } from "../../sec/price_month.ts";
import type { MonthPrice } from "../../sec/month_prices.ts";
import { readYear } from "../../sec/price_year.ts";
import { ideasOf } from "../../sec/price_ideas.ts";
import { actionHtml, yearText } from "./year_action.ts";

const END = "2026-10-28";
const year = (prices: number[]): MonthPrice[] =>
  prices.map((price, i) => [new Date(Date.UTC(2025, 9 + i, 25)).toISOString().slice(0, 10), price]);
const BANNED =
  /\b(buy|sell|hold|target|cheap|expensive|upside|downside|entry|exit|stop|bullish|bearish)\b|[—!]/i;
const YEARS: Record<string, number[]> = {
  rise: Array.from({ length: 13 }, (_, i) => 100 * 1.05 ** i),
  fall: Array.from({ length: 13 }, (_, i) => 100 * 0.95 ** i),
  upAndBack: [100, 120, 140, 160, 180, 200, 190, 180, 170, 160, 150, 145, 140],
  sideways: [100, 108, 99, 109, 98, 108, 100, 109, 99, 107, 100, 108, 101],
  still: Array(13).fill(50),
};

Deno.test("a missing month of days gives the year, with both directions and no advice", () => {
  for (const [name, prices] of Object.entries(YEARS)) {
    const days = year(prices), got = readYear(days, END);
    assert(got.ok, name);
    const t = yearText(got.read);
    assertEquals(t.next.map((one) => one.dir), ["up", "down"], name);
    const html = actionHtml(readMonth(days, END), got, END);
    const text = html.replace(/<[^>]*>/g, " ");
    assert(!BANNED.test(text) && !/NaN|undefined|Infinity/.test(html), `${name}: ${text}`);
    // What would need to happen has not happened yet.
    const now = prices[12], price = (one: { when: string }) => Number(one.when.replace(/[^\d.]/g, ""));
    assert(price(t.next[0]) >= Number(now.toFixed(2)) && price(t.next[1]) <= Number(now.toFixed(2)), name);
  }
});

Deno.test("neither days nor months: one honest sentence and no chart", () => {
  const html = actionHtml(readMonth([], END), readYear([], END), END);
  assert(html.includes("too few") && !html.includes("<svg"));
});

Deno.test("at most four ideas, with every one's prices on both sides of the last price", () => {
  for (const [name, prices] of Object.entries(YEARS)) {
    const got = readYear(year(prices), END);
    assert(got.ok, name);
    const ideas = ideasOf(got.read);
    assert(
      ideas.length <= 4 && ideas.every((one) => one.above >= prices[12] && one.below <= prices[12]),
      name,
    );
    assertEquals(actionHtml(readMonth([], END), got, END).split("<h5>").length - 1, ideas.length, name);
  }
});
