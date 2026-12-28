// The month before a report, read from closing prices alone (docs/deep-dive/SPEC.md, section 5). The SEC's files give one
// closing price a day and miss days, so there are no candles and no volume here, and a missing day is never filled in.
// The ideas come from Al Brooks's price action patterns, in our own words and with our own fixed limits.
// It describes what the price did. It never says what to do. Pure functions.
import { isUsTradingDay } from "../evaluators/util.ts";
import type { MonthPrice } from "./month_prices.ts";

const DAY_MS = 86_400_000;
export const WINDOW = 21;
// Fewer known days than this say too little about a month.
export const MIN_KNOWN = 12;
// More missing days in a row than this can hide a whole move. The same at the end: the last days matter most.
export const MAX_HOLE = 4;
export const MAX_HOLE_END = 2;
// All in typical daily moves of the month itself, so that a calm share and a wild one are read the same way.
const TURN = 2;
const BOX_HEIGHT = 4.5;
const BIG_DAY = 3;
const BEYOND = 0.5;
const NEAR = 0.75;
const MIN_BOX_PRICES = 6;
const MIN_BOX_DAYS = 7;
const CLIMAX_DAYS = 10;
// A sideways stretch this long is what the month was, also when the price rose or fell before it.
const LONG_BOX_DAYS = 12;
// In percent. In a very quiet month every small step would look large.
const LEAST_MOVE = 0.5;
const LEAST_BIG = 2;

export interface Close {
  on: string;
  price: number;
  // Which of the 21 trading days, 0 to 20.
  at: number;
}

export interface Turn extends Close {
  kind: "high" | "low";
}

export interface Box {
  from: Close;
  to: Close;
  top: number;
  bottom: number;
}

// The largest step between two known prices. Over a missing day nobody knows on which day it happened.
export interface BigStep {
  before: Close;
  after: Close;
  percent: number;
  // Against the typical day of this month.
  times: number;
}

export type Shape = "breakout" | "failed_breakout" | "range" | "trend" | "mixed";

export interface MonthRead {
  days: string[];
  closes: Close[];
  missing: number;
  // The typical daily move, in percent.
  typical: number;
  percent: number;
  high: Close;
  low: Close;
  turns: Turn[];
  shape: Shape;
  dir: "up" | "down" | "flat";
  box?: Box;
  // The close beyond the box, what the box height points to, and whether a close got there.
  breakout?: { close: Close; level: number; measured: number; reached: boolean; back?: Close; test?: Close };
  // The last low of a rise or the last high of a fall; without one, where the month began to rise or fall.
  guard?: Turn;
  // Three highs each above the last, or three lows each below the last.
  pushes: Turn[];
  // Two highs or two lows at nearly the same price.
  twice?: [Turn, Turn];
  // The price went one way at every known close for ten trading days or more.
  oneWay?: { from: Close; to: Close; days: number };
  big?: BigStep;
}

export type MonthAnswer = { ok: true; read: MonthRead } | {
  ok: false;
  known: number;
  hole: number;
  days: string[];
};

// The last day whose closing price was known when the report came out: New York closes at 16:00.
export function lastSession(acceptedAt: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(acceptedAt));
  const part = (type: string) => parts.find((one) => one.type === type)!.value;
  const day = `${part("year")}-${part("month")}-${part("day")}`;
  return isUsTradingDay(day) && Number(part("hour")) >= 16 ? day : sessionsTo(before(day), 1)[0];
}

const before = (day: string) => new Date(Date.parse(day) - DAY_MS).toISOString().slice(0, 10);

/** The `count` trading days up to and with `day`, oldest first. */
export function sessionsTo(day: string, count = WINDOW): string[] {
  const out: string[] = [];
  for (let one = day; out.length < count; one = before(one)) if (isUsTradingDay(one)) out.unshift(one);
  return out;
}

const percentOf = (from: number, to: number) => (to / from - 1) * 100;

// A move over several days, as the daily move that usually gives it.
const perDay = (from: Close, to: Close) =>
  Math.abs(Math.log(to.price / from.price)) * 100 / Math.sqrt(to.at - from.at);

// The average move without the largest one, which would make itself look normal.
export function typicalMove(closes: Close[]): number {
  const moves = closes.slice(1).map((one, i) => perDay(closes[i], one)).sort((a, b) => a - b).slice(0, -1);
  return Math.max(moves.reduce((sum, one) => sum + one, 0) / moves.length, LEAST_MOVE);
}

// Highs and lows after which the price went back by at least `size` percent. The first and last price are not turns.
export function turnsOf(closes: Close[], size: number): Turn[] {
  const out: Turn[] = [];
  let high = closes[0], low = closes[0];
  let dir: "up" | "down" | undefined;
  for (const one of closes.slice(1)) {
    if (one.price > high.price) high = one;
    if (one.price < low.price) low = one;
    if (dir !== "down" && percentOf(high.price, one.price) <= -size) {
      if (high !== closes[0]) out.push({ ...high, kind: "high" });
      dir = "down";
      low = high = one;
    } else if (dir !== "up" && percentOf(low.price, one.price) >= size) {
      if (low !== closes[0]) out.push({ ...low, kind: "low" });
      dir = "up";
      low = high = one;
    }
  }
  return out;
}

// The longest stretch in which the price stayed in a narrow band and went from one side of it to the other twice or more.
function boxOf(closes: Close[], typical: number): Box | undefined {
  let best: Box | undefined;
  for (let i = 0; i < closes.length; i++) {
    for (let j = i + MIN_BOX_PRICES - 1; j < closes.length; j++) {
      const part = closes.slice(i, j + 1);
      const prices = part.map((one) => one.price);
      const top = Math.max(...prices), bottom = Math.min(...prices);
      if (percentOf(bottom, top) > BOX_HEIGHT * typical) break;
      if (top === bottom) continue;
      if (closes[j].at - closes[i].at + 1 < MIN_BOX_DAYS) continue;
      let side = "", crossings = -1;
      for (const price of prices) {
        const now = price >= top - (top - bottom) * 0.3
          ? "top"
          : price <= bottom + (top - bottom) * 0.3
          ? "bottom"
          : side;
        if (now !== side) crossings++;
        side = now;
      }
      if (crossings < 2) continue;
      if (!best || closes[j].at - closes[i].at > best.to.at - best.from.at) {
        best = { from: closes[i], to: closes[j], top, bottom };
      }
    }
  }
  return best;
}

// The way out of the box that counts now: the price is still outside, or it was outside and came back.
function breakoutOf(closes: Close[], box: Box, typical: number): MonthRead["breakout"] {
  const later = closes.filter((one) => one.at > box.to.at);
  const last = closes[closes.length - 1];
  const clear = (one: Close) =>
    percentOf(box.top, one.price) >= typical * BEYOND ||
    percentOf(box.bottom, one.price) <= -typical * BEYOND;
  const outside = (one: Close) => one.price > box.top ? "up" : one.price < box.bottom ? "down" : "";
  // The closes at the end that are all outside on the same side.
  const inside = later.findLastIndex((one) => outside(one) !== outside(last));
  const run = outside(last) ? later.slice(inside + 1) : [];
  const close = run.find(clear) ?? later.findLast(clear);
  if (!close) return undefined;
  const up = close.price > box.top;
  const level = up ? box.top : box.bottom;
  const measured = up ? box.top + (box.top - box.bottom) : box.bottom - (box.top - box.bottom);
  const after = later.filter((one) => one.at > close.at);
  return {
    close,
    level,
    measured,
    reached: [close, ...after].some((one) => up ? one.price >= measured : one.price <= measured),
    back: after.find((one) => up ? one.price <= level : one.price >= level),
    test: after.find((one) =>
      (up ? one.price > level : one.price < level) && Math.abs(percentOf(level, one.price)) <= typical * NEAR
    ),
  };
}

function oneWayOf(closes: Close[]): MonthRead["oneWay"] {
  let best: MonthRead["oneWay"];
  for (const sign of [1, -1]) {
    let from = 0;
    for (let i = 1; i <= closes.length; i++) {
      if (i < closes.length && (closes[i].price - closes[i - 1].price) * sign > 0) continue;
      const days = closes[i - 1].at - closes[from].at;
      if (days >= CLIMAX_DAYS && (!best || days > best.days)) {
        best = { from: closes[from], to: closes[i - 1], days };
      }
      from = i;
    }
  }
  return best;
}

function bigStepOf(closes: Close[], typical: number): BigStep | undefined {
  let best: BigStep | undefined;
  closes.slice(1).forEach((after, i) => {
    const percent = percentOf(closes[i].price, after.price);
    const times = perDay(closes[i], after) / typical;
    if (times >= BIG_DAY && Math.abs(percent) >= LEAST_BIG && (!best || times > best.times)) {
      best = { before: closes[i], after, percent, times };
    }
  });
  return best;
}

const steady = (turns: Turn[], up: boolean) =>
  turns.every((one, i) => i === 0 || (up ? one.price > turns[i - 1].price : one.price < turns[i - 1].price));

/** Reads the 21 trading days that end with `end`. */
export function readMonth(prices: MonthPrice[], end: string): MonthAnswer {
  const days = sessionsTo(end);
  const at = new Map(days.map((day, i) => [day, i]));
  const closes = prices.filter(([on]) => at.has(on)).map(([on, price]) => ({ on, price, at: at.get(on)! }));
  const holes = closes.slice(1).map((one, i) => one.at - closes[i].at - 1);
  const hole = Math.max(0, ...holes);
  const start = closes.length ? closes[0].at : WINDOW;
  const finish = closes.length ? WINDOW - 1 - closes[closes.length - 1].at : WINDOW;
  if (closes.length < MIN_KNOWN || hole > MAX_HOLE || start > MAX_HOLE || finish > MAX_HOLE_END) {
    return { ok: false, known: closes.length, hole: Math.max(hole, start, finish), days };
  }

  const typical = typicalMove(closes);
  const first = closes[0], last = closes[closes.length - 1];
  const high = closes.reduce((a, b) => b.price > a.price ? b : a);
  const low = closes.reduce((a, b) => b.price < a.price ? b : a);
  const percent = percentOf(first.price, last.price);
  const turns = turnsOf(closes, TURN * typical);
  const highs = turns.filter((one) => one.kind === "high"), lows = turns.filter((one) => one.kind === "low");
  const dir = percent >= TURN * typical ? "up" : percent <= -TURN * typical ? "down" : "flat";
  const box = boxOf(closes, typical);
  const breakout = box && breakoutOf(closes, box, typical);

  // A rise: every high above the last and every low above the last, and the price now is in the upper half of the month.
  const place = (last.price - low.price) / Math.max(high.price - low.price, 1e-9);
  const rises = dir === "up" && steady(highs, true) && steady(lows, true) && place >= 0.5;
  const falls = dir === "down" && steady(highs, false) && steady(lows, false) && place <= 0.5;
  const shape: Shape = breakout
    ? breakout.back ? "failed_breakout" : "breakout"
    : box && box.to === last && box.to.at - box.from.at + 1 >= LONG_BOX_DAYS
    ? "range"
    : rises || falls
    ? "trend"
    : box
    ? "range"
    : "mixed";

  const side = dir === "up" ? highs : dir === "down" ? lows : [];
  // The newest price counts as a push when it is the furthest of the month.
  const furthest = dir === "up" ? last === high : last === low;
  const all = furthest && side.length ? [...side, { ...last, kind: side[0].kind }] : side;
  const pushes = all.length >= 3 && steady(all.slice(-3), dir === "up") ? all.slice(-3) : [];
  const pairs = [highs, lows].flatMap((some) => some.slice(1).map((one, i): [Turn, Turn] => [some[i], one]))
    .filter(([a, b]) => Math.abs(percentOf(a.price, b.price)) <= typical * NEAR);
  // Only a top at the month's high or a bottom at its low is a place where the price turned twice.
  const twice = pairs.filter(([a, b]) => [a, b].some((x) => x.on === high.on || x.on === low.on)).at(-1);
  // Without such a turn, the price from which the whole month rose or fell.
  const guard: Turn | undefined = rises
    ? lows.at(-1) ?? { ...low, kind: "low" }
    : falls
    ? highs.at(-1) ?? { ...high, kind: "high" }
    : undefined;

  return {
    ok: true,
    read: {
      days,
      closes,
      missing: WINDOW - closes.length,
      typical,
      percent,
      high,
      low,
      turns,
      shape,
      dir,
      box,
      breakout,
      guard,
      pushes,
      twice,
      oneWay: oneWayOf(closes),
      big: bigStepOf(closes, typical),
    },
  };
}
