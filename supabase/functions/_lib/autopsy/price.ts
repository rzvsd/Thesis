// The share price from the day somebody bought until now, and what moved it. A price is two things multiplied: what a
// share earns in a year, and what people pay for each dollar of it (the price tag). So a fall of 51% can be told apart:
// the profit per share fell this much, and people pay this much less for the same profit. It is a sum about the past and
// says nothing about what a share is worth.
import type { MonthPrice, MonthPrices, PriceSplit } from "../sec/month_prices.ts";
import type { State } from "./states.ts";

export interface PriceAt {
  on: string;
  // Dollars on today's share count.
  price: number;
  by: "you" | "sec";
}

export interface PricePath {
  from: PriceAt;
  to: PriceAt;
  change: number; // percent
  // One price a month, from a year before the purchase, oldest first.
  points: MonthPrice[];
  // The price the person typed does not fit the prices of those weeks.
  odd: boolean;
}

export interface Bought {
  bought_on: string;
  // As typed; null: the price of the SEC is used.
  paid: number | null;
  price_now: number | null;
  price_now_on: string | null;
}

const DAY_MS = 86_400_000;
const NEAR_DAYS = 45;
const YEAR_DAYS = 366;
// How far a typed price may lie outside the prices of the month before and after.
const ODD_TIMES = 2;

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
export const round = (value: number, digits: number) => Number(value.toFixed(digits));

// New shares for one old share since that day.
export const splitsAfter = (splits: PriceSplit[], day: string): number =>
  splits.reduce((all, [on, ratio]) => on > day ? all * ratio : all, 1);

export function pricePath(prices: MonthPrices | undefined, b: Bought): PricePath | null {
  const points = prices?.points ?? [];
  const splits = prices?.splits ?? [];
  const near = points.filter(([on]) => Math.abs(days(on, b.bought_on)) <= NEAR_DAYS)
    .sort((x, y) => Math.abs(days(x[0], b.bought_on)) - Math.abs(days(y[0], b.bought_on)));
  const typed = b.paid === null ? null : paidToday(b.paid, splitsAfter(splits, b.bought_on), near);
  const from: PriceAt | null = typed
    ? { on: b.bought_on, price: typed.price, by: "you" }
    : near[0]
    ? { on: near[0][0], price: near[0][1], by: "sec" }
    : null;
  const last = points.at(-1);
  // The newer one of the two; what was typed counts on the same day.
  const hasTypedNow = b.price_now !== null && b.price_now_on !== null &&
    (!last || b.price_now_on >= last[0]);
  const to: PriceAt | null = hasTypedNow
    ? { on: b.price_now_on!, price: b.price_now! / splitsAfter(splits, b.price_now_on!), by: "you" }
    : last && last[0] > (from?.on ?? "") && last[0] > b.bought_on
    ? { on: last[0], price: last[1], by: "sec" }
    : null;
  if (!from || !to) return null;
  return {
    from: { ...from, price: round(from.price, 4) },
    to: { ...to, price: round(to.price, 4) },
    change: round((to.price / from.price - 1) * 100, 1),
    points: points.filter(([on]) => days(on, b.bought_on) <= YEAR_DAYS),
    odd: typed?.odd ?? false,
  };
}

// Brokers often show the price already on the new share count. Of the two readings the one closer to the prices of those
// weeks is taken.
function paidToday(paid: number, split: number, near: MonthPrice[]): { price: number; odd: boolean } {
  const known = near.map(([, price]) => price);
  if (known.length === 0) return { price: paid / split, odd: false };
  const off = (price: number) => Math.abs(Math.log(price / known[0]));
  const price = off(paid) < off(paid / split) ? paid : paid / split;
  return { price, odd: price > Math.max(...known) * ODD_TIMES || price < Math.min(...known) / ODD_TIMES };
}

export interface Moved {
  // Sales stand in when the company made a loss, or when the profit moved too much to say anything.
  by: "profit" | "sales";
  // A share's profit or sales over twelve months, on today's share count.
  then: number;
  now: number;
  // What people paid for each dollar of it.
  tag_then: number;
  tag_now: number;
  // The price if only the business had changed.
  business_price: number;
  business: number; // percent
  tag: number; // percent
}

// Below this the profit belongs to another class of share (Berkshire Hathaway), as in sec/month_prices.ts.
const MIN_TAG = 2;
// A profit that tripled or fell to a third is mostly one good or bad year.
const TOO_MUCH = 3;

// `then` and `now` with the splits since the report they come from.
export function whatMoved(
  path: PricePath,
  then: State,
  now: State,
  splits: PriceSplit[],
  // Sales counted in a new way since then cannot be compared.
  hasSales: boolean,
): Moved | null {
  const onToday = (s: State, value: number | null) =>
    value === null ? null : value / splitsAfter(splits, s.filed ?? s.period_end);
  const salesOf = (s: State) => s.sales !== null && s.shares ? s.sales / s.shares : null;
  const measure = (by: Moved["by"], a: number | null, b: number | null): Moved | null => {
    if (a === null || b === null || a <= 0 || b <= 0) return null;
    const tagThen = path.from.price / a;
    const tagNow = path.to.price / b;
    if (by === "profit" && (Math.min(tagThen, tagNow) < MIN_TAG || b / a > TOO_MUCH || a / b > TOO_MUCH)) {
      return null;
    }
    return {
      by,
      then: round(a, 4),
      now: round(b, 4),
      tag_then: round(tagThen, 2),
      tag_now: round(tagNow, 2),
      business_price: round(path.from.price * b / a, 2),
      business: round((b / a - 1) * 100, 1),
      tag: round((tagNow / tagThen - 1) * 100, 1),
    };
  };
  const byProfit = measure("profit", onToday(then, then.eps), onToday(now, now.eps));
  if (byProfit || !hasSales) return byProfit;
  return measure("sales", onToday(then, salesOf(then)), onToday(now, salesOf(now)));
}
