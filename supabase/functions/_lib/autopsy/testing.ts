// For tests: a company with made-up quarters, and the purchases of people kept in memory.
import type { CompanyHistory, HistoryQuarter, HistoryYear, QuarterHistory } from "../sec/history.ts";
import type { MonthPrices } from "../sec/month_prices.ts";
import type { PurchaseRow, PurchaseStore } from "./store.ts";

const ENDS = ["03-31", "06-30", "09-30", "12-31"];
// A report comes out six weeks after its quarter.
const FILED = ["05-15", "08-15", "11-15", "02-15"];

type Part = Partial<HistoryQuarter>;

// Sales 100, margin 20%, profit 15, spare cash 16, cash 50, debt 40, 100 shares: every quarter, if nothing else is said.
export function quarter(period: string, part: Part = {}): HistoryQuarter {
  const [year, number] = [Number(period.slice(0, 4)), Number(period.at(-1))];
  return {
    period,
    fiscal_year: year,
    fiscal_quarter: number,
    period_start: `${year}-${ENDS[number - 1].slice(0, 2)}-01`,
    period_end: `${year}-${ENDS[number - 1]}`,
    filed: `${number === 4 ? year + 1 : year}-${FILED[number - 1]}`,
    recounted_since: 0,
    revenue: 100,
    gross_margin: null,
    operating_margin: 20,
    net_income: 15,
    free_cash_flow: 16,
    cash: 50,
    debt: 40,
    shares: 100,
    // No report gives the profit per share of a fourth quarter.
    eps: number === 4 ? null : 0.15,
    ...part,
  };
}

export function fullYear(year: number, part: Partial<HistoryYear> = {}): HistoryYear {
  return {
    fiscal_year: year,
    period_end: `${year}-12-31`,
    filed: `${year + 1}-02-15`,
    recounted_since: 0,
    revenue: 400,
    gross_margin: null,
    operating_margin: 20,
    net_income: 60,
    free_cash_flow: 64,
    cash: 50,
    debt: 40,
    shares: 100,
    eps: 0.6,
    ...part,
  };
}

export const yearsOf = (years: HistoryYear[]): CompanyHistory => ({ currency: "USD", years });
export const quartersOf = (quarters: HistoryQuarter[]): QuarterHistory => ({ currency: "USD", quarters });

// 2024 and 2025 steady, then 2026 with a third less profit and sales down 10%.
export function fallingCompany() {
  const bad = { revenue: 90, operating_margin: 14, net_income: 10, free_cash_flow: 6 };
  return {
    history: yearsOf([fullYear(2023), fullYear(2024), fullYear(2025)]),
    quarterHistory: quartersOf([
      ...[2023, 2024, 2025].flatMap((y) => [1, 2, 3, 4].map((n) => quarter(`${y}-Q${n}`))),
      ...[1, 2, 3].map((n) => quarter(`2026-Q${n}`, { ...bad, eps: 0.1 })),
    ]),
    filings: [],
  };
}

// One price at the end of each month.
export const pricesOf = (
  from: string,
  values: number[],
  splits: MonthPrices["splits"] = [],
): MonthPrices => ({
  points: values.map((value, i) => {
    const day = new Date(`${from}-01T00:00:00Z`);
    day.setUTCMonth(day.getUTCMonth() + i + 1, 0);
    return [day.toISOString().slice(0, 10), value];
  }),
  splits,
});

export function memoryPurchases(): PurchaseStore & { rows: Map<string, PurchaseRow> } {
  const rows = new Map<string, PurchaseRow>();
  const key = (user: string, ticker: string) => `${user}:${ticker}`;
  const same = (user: string, ticker: string, day: string) => {
    const row = rows.get(key(user, ticker));
    return row?.bought_on === day ? row : undefined;
  };
  return {
    rows,
    get: (user, ticker) => Promise.resolve(structuredClone(rows.get(key(user, ticker)))),
    save: (user, ticker, purchase) => {
      const before = rows.get(key(user, ticker));
      rows.set(key(user, ticker), {
        ...purchase,
        work: before?.work ?? null,
        story: before?.story ?? null,
      });
      return Promise.resolve();
    },
    remove: (user, ticker) => {
      rows.delete(key(user, ticker));
      return Promise.resolve();
    },
    saveWork: (user, ticker, day, work) => {
      const row = same(user, ticker, day);
      if (row) row.work = work;
      return Promise.resolve();
    },
    saveStory: (user, ticker, day, story) => {
      const row = same(user, ticker, day);
      if (row) row.story = story;
      return Promise.resolve();
    },
  };
}
