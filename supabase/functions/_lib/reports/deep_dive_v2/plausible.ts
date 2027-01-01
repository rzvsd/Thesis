// Figures that cannot be right are left out before anything is worked out from them (DECISIONS D42). The SEC's data file
// carries them now and then: a share count in thousands, a profit per share from before the shares were divided, or the
// whole of the sales as gross profit. A missing figure says nothing, a wrong one says something false.
// Pure TS, never throws.
import type { AnnualFacts } from "./fact_pack.ts";

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const middle = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1];

/** No listed company has fewer. */
const FEWEST_SHARES = 100_000;
/** A share count this many times the usual one is in another unit. */
const OTHER_UNIT = 100;
/** The shares that the profit is divided by are at most this many times the count. More: the count misses a class. */
const FITS = 1.8;
/** A profit smaller than this part of the sales says little of the shares: preferred dividends can turn it around. */
const TOO_SMALL = 0.02;
/** Counts this near each other count the same thing. */
const SAME = 1.3;
/** Percent of the sales left as gross profit: nearly all of them, and what is usual for a maker or a seller of goods. */
const FULL = 95;
const ORDINARY = 75;

function usualCount(rows: AnnualFacts[]): number {
  const counts = rows.map((row) => row.shares_outstanding).filter(isNum).filter((v) => v >= FEWEST_SHARES);
  return counts.length ? middle(counts) : 0;
}

/** The shares that the profit of the year was divided by, worked out from the profit and the profit per share. */
function byProfit(row: AnnualFacts): number | null {
  const { eps_diluted: eps, net_income: profit, revenue } = row;
  if (!isNum(eps) || !isNum(profit) || Math.abs(eps) < 0.1) return null;
  const isSmall = isNum(revenue) && Math.abs(profit) < revenue * TOO_SMALL;
  return !isSmall && profit / eps > 0 ? profit / eps : null;
}

/** The same shares, as the report gives them. */
function dividedBy(row: AnnualFacts): number | null {
  const average = row.shares_diluted;
  return isNum(average) && average >= FEWEST_SHARES ? average : byProfit(row);
}

const isNear = (a: number, b: number): boolean => a <= b * FITS && b <= a * FITS;

/** An average count in another unit, or one that both the profit per share and the count at the year's end deny. */
function isWrongAverage(row: AnnualFacts, usual: number): boolean {
  const { shares_diluted: average, shares_outstanding: count } = row;
  if (!isNum(average)) return false;
  if (average < usual / OTHER_UNIT) return true;
  // Main Street Capital, 2021: the two counts agree, the profit per share is the odd one.
  if (isNum(count) && isNear(average, count)) return false;
  const worked = byProfit(row);
  if (worked !== null) return !isNear(average, worked) && isNum(count) && isNear(count, worked);
  return usual > 0 && average > usual * OTHER_UNIT;
}

/** The average of the shares that were there is believed when something else in the same report says the same: the
 *  average with the shares that may still come, the profit divided by the profit per share, or the count on the cover.
 *  Enel Chile gives it in thousands: 69 million, where the profit per share says 69 billion. */
function isConfirmed(there: number, row: AnnualFacts): boolean {
  const all = row.shares_diluted;
  if (isNum(all)) return there <= all * 1.02 && there >= all / 3;
  const others = [byProfit(row), row.shares_outstanding].filter(isNum);
  return others.some((other) => isNear(there, other));
}

/** Preferred dividends make the profit per share smaller than the profit divided by the shares, never far larger. Main
 *  Street Capital, 2020: 2.10 a share beside a profit of 0.45 a share. The 2.10 is something else under that name. */
function isTooHigh(row: AnnualFacts): boolean {
  const { eps_diluted: eps, net_income: profit, shares_diluted: average, shares_outstanding: count } = row;
  if (!isNum(eps) || !isNum(profit) || !isNum(average) || average < FEWEST_SHARES) return false;
  if (isNum(count) && !isNear(average, count)) return false;
  const worked = profit / average;
  return eps - worked > Math.max(0.1, Math.abs(worked) / 2);
}

/** The share counts that cannot be right. In the year a company goes public it ends with many more shares than it had on
 *  average, so only a count that is too low is one. */
function wrongCounts(rows: AnnualFacts[]): Set<number> {
  const usual = usualCount(rows);
  const isOff = (row: AnnualFacts) => {
    const count = row.shares_outstanding;
    if (!isNum(count)) return false;
    if (count < FEWEST_SHARES || count > usual * OTHER_UNIT || count < usual / OTHER_UNIT) return true;
    return (dividedBy(row) ?? 0) > count * FITS;
  };
  const wrong = new Set(rows.filter(isOff).map((row) => row.shares_outstanding as number));
  // A year that cannot be checked, with the count of a year that was wrong, counts the same class alone.
  for (const row of rows) {
    const count = row.shares_outstanding;
    if (
      isNum(count) && dividedBy(row) === null &&
      [...wrong].some((other) => other >= FEWEST_SHARES && count < other * SAME && count > other / SAME)
    ) wrong.add(count);
  }
  return wrong;
}

/** Mines, oil and gas, ships, phone networks, power and water: they cannot run on almost no new equipment. */
const isHeavy = (sic: number): boolean =>
  (sic >= 1000 && sic <= 1499) || (sic >= 4400 && sic <= 4499) || (sic >= 4800 && sic <= 4949);
/** Of all it owns, the part that such a company spends on equipment in a year is never smaller. */
const LEAST_SPENT = 0.003;

/** The figures that the fact pack tests from year to year (linked.ts), and what is worked out from them. */
const LINKED = new Set([
  "revenue",
  "gross_profit",
  "operating_income",
  "pretax_income",
  "income_tax",
  "net_income",
  "eps_diluted",
  "operating_cash_flow",
  "capex",
  "free_cash_flow",
  "shares_diluted",
  "shares_basic",
  "cash",
  "short_term_investments",
  "debt_total",
]);
/** Cash, investments and debt are set against each other: without one of them the others say something else. */
const ON_A_DAY = ["cash", "short_term_investments", "debt_total"];

/** The row without the figures that are counted another way than in the years after it (linked.ts in the fact pack): a
 *  split, a business sold since, a new rule. Beside the newer years they would show a change that never was. */
function comparable(row: AnnualFacts): AnnualFacts {
  const names = Array.isArray(row.unlinked) ? row.unlinked.filter((name) => LINKED.has(name)) : [];
  if (names.length === 0) return row;
  const out: AnnualFacts = { ...row };
  for (const name of names) delete (out as unknown as Record<string, unknown>)[name];
  if (out.operating_cash_flow === undefined || out.capex === undefined) delete out.free_cash_flow;
  if (names.some((name) => ON_A_DAY.includes(name))) {
    for (const name of ON_A_DAY) delete (out as unknown as Record<string, unknown>)[name];
  }
  return out;
}

/** Others own this part of the profit, or more: their part is large enough to move the share count. */
const OTHERS_MATTER = 0.05;
/** A smaller rise of the share count is told as it is: it is below every limit of ours. */
const NO_RISE = 1.005;
const partOfOthers = (row: AnnualFacts): number | null =>
  isNum(row.profit_of_others) && isNum(row.net_income) && row.profit_of_others > 0 && row.net_income > 0
    ? row.profit_of_others / (row.net_income + row.profit_of_others)
    : null;

/**
 * The rows without the share counts of the years in which other owners turned their part into shares. Such a company
 * is held through a partnership: the founders own units of it, and each unit they hand in becomes a new share. The
 * share count rises and the others' part of the profit falls, but no owner has less than before (Tradeweb: 180 million
 * shares in 2020 and 213 million in 2025, while the others' part went from 24% to 12%). What cannot be told apart from
 * new shares sold is not compared at all.
 */
function withoutExchanges(rows: AnnualFacts[]): AnnualFacts[] {
  return rows.map((row, at) => {
    const next = rows[at + 1], part = partOfOthers(row);
    if (!next || part === null || part < OTHERS_MATTER) return row;
    // Known only: a year without that figure, or one with a loss, says nothing of the others' part.
    const later = next.profit_of_others === 0 ? 0 : partOfOthers(next);
    const rose = isNum(row.shares_basic) && isNum(next.shares_basic) &&
      next.shares_basic > row.shares_basic * NO_RISE;
    if (!rose || later === null || later >= part) return row;
    const out = { ...row };
    delete out.shares_basic;
    delete out.shares_diluted;
    return out;
  });
}

/** The same rows without the share counts, profits per share, gross profits and free cash flows that cannot be right. */
export function plausible(all: AnnualFacts[], sic?: string | number | null): AnnualFacts[] {
  const given = withoutExchanges(all.map(comparable));
  const usual = usualCount(given);
  // First the averages, because the counts are held against them.
  const rows = given.map((row) => {
    const out = { ...row };
    if (isWrongAverage(row, usual)) delete out.shares_diluted;
    if (isNum(row.shares_basic) && !isConfirmed(row.shares_basic, out)) delete out.shares_basic;
    return out;
  });
  const wrong = wrongCounts(rows);
  const margin = (row: AnnualFacts) =>
    isNum(row.gross_profit) && isNum(row.revenue) && row.revenue > 0
      ? row.gross_profit / row.revenue * 100
      : null;
  // A company whose every year leaves nearly all of its sales is one that sells rights or software: nothing is wrong there.
  // A mine, an oil field, a network or a shop never does: there the report shows only a part of the direct cost.
  const code = Number(sic);
  const isMixed = (code >= 1000 && code <= 1499) || (code >= 4000 && code <= 5999) ||
    rows.some((row) => (margin(row) ?? 100) < ORDINARY);
  return rows.map((row) => {
    const out = { ...row };
    if (isNum(row.shares_outstanding) && wrong.has(row.shares_outstanding)) delete out.shares_outstanding;
    if (
      isNum(row.eps_diluted) && isNum(row.net_income) && Math.abs(row.net_income) >= 1e6 &&
      Math.abs(row.net_income / row.eps_diluted) < FEWEST_SHARES
    ) delete out.eps_diluted;
    if (isTooHigh(row)) delete out.eps_diluted;
    // Churchill Downs, 2015: no sales and a profit from its business.
    if (row.revenue === 0 && isNum(row.operating_income) && row.operating_income > 0) delete out.revenue;
    // DHT buys ships and Sabesp builds water works under names of their own: only the office equipment was found.
    if (
      isHeavy(code) && isNum(row.capex) && isNum(row.total_assets) &&
      row.capex < row.total_assets * LEAST_SPENT
    ) {
      delete out.capex;
      delete out.free_cash_flow;
    }
    if (isMixed && rows.some((one) => (margin(one) ?? 0) >= FULL) && (margin(row) ?? 0) >= ORDINARY) {
      delete out.gross_profit;
    }
    return out;
  });
}
