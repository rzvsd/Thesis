import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { type Idea, ideasOf } from "./price_ideas.ts";
import { readYear } from "./price_year.ts";

const ideas = (prices: number[]): Idea[] => {
  const got = readYear(
    prices.map((price, i) => [new Date(Date.UTC(2025, 9 + i, 25)).toISOString().slice(0, 10), price]),
    "2026-10-28",
  );
  assert(got.ok);
  return ideasOf(got.read);
};
const kinds = (prices: number[]) => ideas(prices).map((one) => `${one.kind} ${one.up ? "up" : "down"}`);
const mirror = (prices: number[]) => prices.map((one) => 10000 / one);

Deno.test("a new high after two dips: breakout, steps, three pushes, two legs", () => {
  const rise = [100, 110, 120, 112, 105, 118, 130, 140, 132, 125, 135, 145, 150];
  assertEquals(kinds(rise), ["breakout up", "steps up", "three_pushes up", "two_legs up"]);
  assertEquals(kinds(mirror(rise)).slice(0, 3), ["breakout down", "steps down", "three_pushes down"]);
  const [breakout, , , legs] = ideas(rise);
  assertEquals([breakout.above, breakout.below], [150, 140]);
  // The first rise: 105 to 140. The second began at 125.
  assertEquals([legs.above, legs.below], [160, 125]);
});

Deno.test("two tops at one height, completed below the low between them", () => {
  const got = ideas([100, 105, 112, 120, 128, 120, 114, 121, 129, 122, 116, 110, 106])[0];
  assertEquals([got.kind, got.up, got.done, got.above, got.below], ["double", true, true, 114, 106]);
});

Deno.test("a second try below the high, after a strong rise", () => {
  const got = ideas([100, 103, 110, 120, 130, 142, 150, 138, 126, 132, 138, 134, 130])[0];
  assertEquals([got.kind, got.done, got.above, got.below], ["second_try", false, 138, 126]);
});

Deno.test("dips from before the highest price are not pushes of the fall", () => {
  const costco = [920, 914, 862, 940, 1011, 980, 1015, 956, 935, 952, 960, 925, 924];
  assert(!kinds(costco).some((one) => one.startsWith("three_pushes")));
});

Deno.test("a price that never moves has no pattern", () => {
  assertEquals(ideas(Array(13).fill(50)), []);
});

Deno.test("a year with a single top is read too", () => {
  assert(!kinds([100, 110, 120, 130, 140, 150, 140, 130, 120, 110, 105, 102, 98]).includes("second_try up"));
});
