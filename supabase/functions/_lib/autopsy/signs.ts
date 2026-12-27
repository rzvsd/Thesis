// Six warning signs that anybody could have read in the reports, with fixed lines. They are looked at twice: with the
// reports filed before the day somebody bought, and with each report since. No AI, no opinion about the share.
import type { State } from "./states.ts";
import { count, percent } from "./words.ts";

export const SIGNS = ["sales", "profit", "margin", "cash", "debt", "shares"] as const;
export type SignKey = typeof SIGNS[number];

export interface SignReading {
  // null: the company does not report what is needed.
  on: boolean | null;
  // What it was on that day, in words; empty when not known.
  text: string;
}

export interface Sign {
  key: SignKey;
  title: string;
  then: SignReading;
  now: SignReading;
  // The report that first showed it after the purchase. null: it was on already, never came, or the day is not known.
  came_on: string | null;
}

const TITLES: Record<SignKey, string> = {
  sales: "Sales were falling",
  profit: "Profit was falling",
  margin: "Less was left of each $100 of sales",
  cash: "Profit did not arrive as cash",
  debt: "Debt was high next to the cash it makes",
  shares: "New shares made each share a smaller part",
};

export const SALES_LINE = -1;
export const PROFIT_LINE = -10;
export const MARGIN_LINE = -2;
export const CASH_LINE = 80;
export const DEBT_YEARS = 4;
export const SHARES_LINE = 1;

const unknown: SignReading = { on: null, text: "" };

export function read(key: SignKey, s: State | undefined): SignReading {
  if (!s) return unknown;
  const v = s.versus;
  switch (key) {
    case "sales":
      if (!v || v.sales_change === null) return unknown;
      return { on: v.sales_change < SALES_LINE, text: `Sales ${moved(v.sales_change)} in a year` };
    case "profit": {
      if (!v || v.profit === null) return unknown;
      if (v.profit < 0) return { on: true, text: "It made a loss" };
      if (v.profit_before === null) return unknown;
      if (v.profit_before <= 0) return { on: false, text: "It made a profit, after a loss a year before" };
      const moves = (v.profit / v.profit_before - 1) * 100;
      return { on: moves < PROFIT_LINE, text: `Profit ${moved(moves)} in a year` };
    }
    case "margin":
      if (!v || v.margin === null || v.margin_before === null) return unknown;
      return {
        on: v.margin - v.margin_before <= MARGIN_LINE,
        text: v.margin < 0
          ? `It lost ${dollars(-v.margin)} on each $100 of sales`
          : `${dollars(v.margin)} of each $100, ${dollars(v.margin_before)} a year before`,
      };
    case "cash": {
      if (s.free_cash_flow === null || s.profit === null) return unknown;
      if (s.free_cash_flow < 0) return { on: true, text: "More cash went out than came in" };
      if (s.profit <= 0) return { on: false, text: "Cash came in, although it made a loss" };
      const part = (s.free_cash_flow / s.profit) * 100;
      return { on: part < CASH_LINE, text: `$${count(part)} in cash for each $100 of profit` };
    }
    case "debt": {
      if (s.debt === null || s.cash === null || s.free_cash_flow === null) return unknown;
      const owed = s.debt - s.cash;
      if (owed <= 0) return { on: false, text: "More cash than debt" };
      if (s.free_cash_flow <= 0) return { on: true, text: "Debt, and no spare cash to pay it back" };
      const years = owed / s.free_cash_flow;
      return {
        on: years > DEBT_YEARS,
        text: years < 1
          ? "Less than one year of spare cash would pay it back"
          : `${count(years)} ${count(years) === "1" ? "year" : "years"} of spare cash to pay it back`,
      };
    }
    case "shares":
      if (!v || v.shares_change === null) return unknown;
      return {
        on: v.shares_change >= SHARES_LINE,
        text: Math.abs(v.shares_change) < 0.1
          ? "About as many shares as a year before"
          : `${percent(Math.abs(v.shares_change), 1)} ${
            v.shares_change > 0 ? "more" : "fewer"
          } shares in a year`,
      };
  }
}

const moved = (value: number) =>
  Math.abs(value) < 0.5
    ? "stayed about the same"
    : `${value > 0 ? "rose" : "fell"} ${percent(Math.abs(value))}`;
// "$9.10" and "$14".
const dollars = (value: number) => `$${value.toFixed(Math.abs(value) >= 10 ? 0 : 2)}`;

// `then`: as known on the day of the purchase. `since`: the states that were filed after it, oldest first.
export function signsOf(then: State | undefined, since: State[]): Sign[] {
  const now = since.at(-1) ?? then;
  return SIGNS.map((key) => {
    const before = read(key, then);
    const first = before.on === true ? undefined : since.find((s) => read(key, s).on);
    return { key, title: TITLES[key], then: before, now: read(key, now), came_on: first?.filed ?? null };
  });
}
