// Price action patterns that a line of one price a month can really show: at most four, the clearest first.
// Patterns that need days or candles (flags, opening reversals, bar counts) are left out. They describe, they do
// not predict: prices made by chance show them too. Pure functions; the words are in deep_dive_v2/year_ideas.ts.
import type { Close, Turn } from "./price_month.ts";
import { turnsOf } from "./price_month.ts";
import type { YearRead } from "./price_year.ts";

const MOST = 4;
// Two tops count as one height when they differ by at most this, in percent.
const SAME_HEIGHT = 3;
// A rise or fall is strong, and a single month is large, from this many normal months.
const STRONG = 3;

export type IdeaKind =
  | "breakout"
  | "failed_breakout"
  | "double"
  | "second_try"
  | "steps"
  | "three_pushes"
  | "zone"
  | "two_legs"
  | "big_month";

export interface Idea {
  kind: IdeaKind;
  // The direction of the pattern: a breakout upward and two tops are both about highs, so "up".
  up: boolean;
  // The prices that make the pattern, oldest first.
  points: Close[];
  // What the price must pass, above and below the last one.
  above: number;
  below: number;
  // The price already did what the pattern needs: a second leg as long as the first, two tops completed.
  done?: boolean;
}

const change = (from: number, to: number) => (to / from - 1) * 100;

/** The patterns of one direction; `s` is 1 for highs and rises, -1 for lows and falls. */
function oneWay(y: YearRead, turns: Turn[], s: 1 | -1): Idea[] {
  const { prices, typical } = y, now = prices[prices.length - 1], first = prices[0];
  const up = s === 1, same = Math.min(typical / 2, SAME_HEIGHT);
  // a is further than b, in this direction.
  const past = (a: number, b: number) => (a - b) * s > 0;
  const gap = (from: number, to: number) => change(from, to) * s;
  const tops = turns.filter((one) => one.kind === (up ? "high" : "low"));
  const lows = turns.filter((one) => one.kind !== (up ? "high" : "low"));
  const lastTurn = turns[turns.length - 1];
  const out: Idea[] = [];
  // `ahead` lies further in this direction, `behind` on the other side of the last price.
  const add = (kind: IdeaKind, points: Close[], ahead: number, behind: number, done?: boolean) => {
    if (past(now.price, ahead) || past(behind, now.price)) return;
    out.push({ kind, up, points, above: up ? ahead : behind, below: up ? behind : ahead, done });
  };

  const old = [first, ...tops].reduce((a, b) => past(b.price, a.price) ? b : a);
  if (old !== now && gap(old.price, now.price) >= same) add("breakout", [old, now], now.price, old.price);

  const last = tops[tops.length - 1], before = tops[tops.length - 2];
  if (before && gap(before.price, last.price) > same && past(before.price, now.price)) {
    add("failed_breakout", [before, last, now], before.price, now.price);
  }

  const best = tops.length ? tops.reduce((a, b) => past(b.price, a.price) ? b : a) : undefined;
  if (best && !past(first.price, best.price) && !past(now.price, best.price)) {
    const i = tops.indexOf(best);
    const other = [tops[i - 1], tops[i + 1]].find((one) =>
      one && Math.abs(change(best.price, one.price)) <= same
    );
    if (other) {
      const [a, b] = [other, best].sort((x, z) => x.at - z.at);
      const between = lows.find((one) => one.at > a.at && one.at < b.at);
      if (between) {
        const done = past(between.price, now.price);
        add(
          "double",
          [a, between, b],
          done ? between.price : best.price,
          done ? now.price : between.price,
          done,
        );
      }
    } else if (last !== best) {
      const start = prices.filter((one) => one.at < best.at).reduce((a, b) => past(a.price, b.price) ? b : a);
      const between = lows.find((one) => one.at > best.at && one.at < last.at);
      if (
        between && Math.abs(change(start.price, best.price)) >= STRONG * typical &&
        !past(now.price, last.price)
      ) {
        const done = past(between.price, now.price);
        add("second_try", [best, between, last], last.price, done ? now.price : between.price, done);
      }
    }
  }

  // The last price counts as a step once it is further than the last one.
  const ends = last && past(now.price, last.price) ? [...tops, now] : tops;
  const [e1, e2] = ends.slice(-2), [l1, l2] = lows.slice(-2);
  if (e2 && l2 && past(e2.price, e1.price) && past(l2.price, l1.price) && !past(l2.price, now.price)) {
    const points = [e1, e2, l1, l2].sort((a, b) => a.at - b.at);
    add("steps", points, e2.price, l2.price);
  }
  const three = ends.slice(-3);
  // One move with three pushes: it never went back past where it stood before the first.
  const held = (from: Close) => {
    const start = lows.findLast((one) => one.at < from.at) ?? first;
    return lows.every((one) => one.at < from.at || past(one.price, start.price));
  };
  if (
    three[2] === now && past(now.price, three[1].price) && past(three[1].price, three[0].price) && l2 &&
    held(three[0])
  ) {
    add("three_pushes", three, now.price, l2.price);
  }

  if (
    lastTurn && lastTurn.kind !== (up ? "high" : "low") && past(now.price, lastTurn.price) &&
    turns.length >= 3
  ) {
    const [a, b] = turns.slice(-3), equal = lastTurn.price + b.price - a.price;
    if (equal > 0 && past(b.price, a.price)) {
      const done = past(now.price, equal);
      add("two_legs", [a, b, lastTurn, now], done ? now.price : equal, lastTurn.price, done);
    }
  }

  let big: [Close, Close] | undefined;
  prices.slice(1).forEach((one, i) => {
    const was = prices[i];
    if (one.at - was.at !== 1 || gap(was.price, one.price) < STRONG * typical) return;
    if (!big || gap(was.price, one.price) > gap(big[0].price, big[1].price)) big = [was, one];
  });
  if (big && big[1] !== now) {
    const [from, to] = big.map((one) => one.price);
    if (!past(to, now.price)) add("big_month", big, now.price, to);
    else if (!past(from, now.price)) add("big_month", big, to, from);
    else add("big_month", big, from, now.price, true);
  }
  return out;
}

/** Months that ended near the last price before it came back here. */
function zoneOf({ prices, typical }: YearRead): Idea[] {
  const now = prices[prices.length - 1], near = Math.min(Math.max(typical / 3, 1.5), SAME_HEIGHT);
  const same = (one: Close) => Math.abs(change(now.price, one.price)) <= near;
  const before = prices.filter((one) => one.at <= now.at - 2 && same(one));
  const away = prices.some((one) => before[0] && one.at > before[0].at && !same(one));
  if (before.length < 2 || !away) return [];
  const all = [...before, now].map((one) => one.price);
  return [{
    kind: "zone",
    up: true,
    points: [...before, now],
    above: Math.max(...all),
    below: Math.min(...all),
  }];
}

const ORDER: IdeaKind[] = [
  "breakout",
  "double",
  "second_try",
  "failed_breakout",
  "steps",
  "three_pushes",
  "zone",
  "two_legs",
  "big_month",
];

/** At most four ideas, each kind once, the newest when both directions have one. */
export function ideasOf(y: YearRead): Idea[] {
  const turns = turnsOf(y.prices, y.typical / 2);
  const all = [...oneWay(y, turns, 1), ...oneWay(y, turns, -1), ...zoneOf(y)];
  const end = (one: Idea) => one.points[one.points.length - 1].at;
  return ORDER.flatMap((kind) =>
    all.filter((one) => one.kind === kind).sort((a, b) => end(b) - end(a)).slice(0, 1)
  )
    .slice(0, MOST);
}
