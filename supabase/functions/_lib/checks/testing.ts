// Test data only: figures by hand, and the checks of a few people in memory.
import { type CheckFigures, type Metric, METRICS, notReported } from "./metrics.ts";
import type { Check } from "./rules.ts";
import type { CheckStore, SavedChecks } from "./store_pg.ts";

export function figuresOf(
  period_end: string,
  filed: string,
  values: Partial<Record<Metric, [value: number, previous: number | null]>>,
): CheckFigures {
  return {
    currency: "USD",
    period_end,
    filed,
    metrics: METRICS.map((metric) => {
      const given = values[metric];
      if (!given) return notReported(metric);
      const [value, previous_value] = given;
      const basis = metric === "free_cash_flow" ? "twelve_months" as const : "quarter" as const;
      const previous_period_end = previous_value === null ? null : "2026-06-30";
      return { metric, value, period_end, basis, previous_value, previous_period_end };
    }),
  };
}

export const check = (
  metric: Metric,
  direction: Check["direction"],
  limit: number,
  id: string = metric,
): Check => ({ id, metric, direction, limit });

export function memoryChecks(today: () => string) {
  const rows = new Map<string, SavedChecks & { ticker: string }>();
  const store: CheckStore = {
    get: (userId, ticker) => Promise.resolve(rows.get(`${userId} ${ticker}`)?.checks ?? []),
    save: (userId, ticker, checks, seen) => {
      if (checks.length === 0) rows.delete(`${userId} ${ticker}`);
      else rows.set(`${userId} ${ticker}`, { userId, ticker, checks, seen, savedOn: today() });
      return Promise.resolve();
    },
    onCompany: (ticker) =>
      Promise.resolve(
        [...rows.values()].filter((r) => r.ticker === ticker).map(({ ticker: _, ...row }) => ({ ...row })),
      ),
    markSeen: (userId, ticker, period) => {
      const row = rows.get(`${userId} ${ticker}`);
      if (row && (!row.seen || row.seen < period)) row.seen = period;
      return Promise.resolve();
    },
  };
  return { rows, store };
}
