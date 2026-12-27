// How a company stood at each of its reports: the last twelve months, and the newest quarter against the same one a year
// before. Everything comes from the yearly and quarterly figures that Thesis keeps for every company (sec/history.ts).
// Whoever wants to know how it stood on a day in the past passes figures read from the reports filed before that day.
// A figure that cannot be worked out is null, never a guess.
import type { CompanyHistory, HistoryQuarter, HistoryYear, QuarterHistory } from "../sec/history.ts";

export interface State {
  // "2026-Q2" or "2025-FY", in the company's own fiscal year.
  period: string;
  period_end: string;
  // The day of the report that first gave it.
  filed: string | null;
  // The last twelve months.
  sales: number | null;
  profit: number | null;
  eps: number | null;
  free_cash_flow: number | null;
  // Percent of the sales of those twelve months. Before interest and tax; `net`: after everything.
  margin: number | null;
  net_margin: number | null;
  // On the last day.
  cash: number | null;
  debt: number | null;
  shares: number | null;
  // The newest quarter (or year, for a company without quarters) against the same one a year before.
  versus: Versus | null;
}

export interface Versus {
  // Percent; null when the year before was zero or a loss.
  sales_change: number | null;
  profit: number | null;
  profit_before: number | null;
  margin: number | null;
  margin_before: number | null;
  shares_change: number | null;
}

type Num = number | null;
type Row = HistoryQuarter | HistoryYear;

const DAY_MS = 86_400_000;
const isYearApart = (a: string, b: string) => Math.abs((Date.parse(b) - Date.parse(a)) / DAY_MS - 365) <= 15;
const sum = (values: Num[]): Num =>
  values.some((v) => v === null) ? null : (values as number[]).reduce((all, v) => all + v, 0);
const share = (part: Num, whole: Num): Num =>
  part === null || whole === null || whole <= 0 ? null : (part / whole) * 100;
export const change = (from: Num, to: Num): Num =>
  from === null || to === null || from <= 0 ? null : (to / from - 1) * 100;
const operating = (r: Row): Num =>
  r.operating_margin === null || r.revenue === null ? null : (r.operating_margin / 100) * r.revenue;

function versus(now: Row, before: Row | undefined, shares: Num, sharesBefore: Num): Versus | null {
  // Counted in another way since, for example without a part it split off.
  if (!before || before.recounted_since !== now.recounted_since) return null;
  const hasOperating = now.operating_margin !== null && before.operating_margin !== null;
  const margin = (r: Row) => hasOperating ? r.operating_margin : share(r.net_income, r.revenue);
  return {
    sales_change: change(before.revenue, now.revenue),
    profit: now.net_income,
    profit_before: before.net_income,
    margin: margin(now),
    margin_before: margin(before),
    shares_change: change(sharesBefore, shares),
  };
}

function yearState(years: HistoryYear[], i: number): State {
  const y = years[i];
  const last = years[i - 1];
  const before = last && isYearApart(last.period_end, y.period_end) ? last : undefined;
  return {
    period: `${y.fiscal_year}-FY`,
    period_end: y.period_end,
    filed: y.filed,
    sales: y.revenue,
    profit: y.net_income,
    eps: y.eps,
    free_cash_flow: y.free_cash_flow,
    margin: y.operating_margin,
    net_margin: share(y.net_income, y.revenue),
    cash: y.cash,
    debt: y.debt,
    shares: y.shares,
    versus: versus(y, before, y.shares, before?.shares ?? null),
  };
}

// Oldest first. A company with quarters has one state for each quarter, and yearly ones only from before its first quarter.
export function statesOf(
  history: CompanyHistory | null | undefined,
  quarterly: QuarterHistory | null | undefined,
): State[] {
  const years = (history?.years ?? []).filter((y) => y.period_end);
  const quarters = quarterly?.quarters ?? [];
  const at = new Map(quarters.map((q) => [q.fiscal_year * 4 + q.fiscal_quarter, q]));
  const states: State[] = [];
  for (const q of quarters) {
    const place = q.fiscal_year * 4 + q.fiscal_quarter;
    const four = [3, 2, 1, 0].map((back) => at.get(place - back));
    if (four.some((x) => !x || x.recounted_since !== q.recounted_since)) continue;
    const last = four as HistoryQuarter[];
    const full = q.fiscal_quarter === 4
      ? years.find((y) => y.fiscal_year === q.fiscal_year && y.period_end === q.period_end)
      : undefined;
    // The year a quarter belongs to has no share count of its own yet: the last full year against the one before.
    const reported = years.findLastIndex((y) => y.period_end <= q.period_end);
    const yearAgo = at.get(place - 4);
    const [shares, sharesBefore] = q.shares !== null && yearAgo?.shares
      ? [q.shares, yearAgo.shares]
      : [years[reported]?.shares ?? null, years[reported - 1]?.shares ?? null];
    const sales = full?.revenue ?? sum(last.map((x) => x.revenue));
    const profit = full?.net_income ?? sum(last.map((x) => x.net_income));
    states.push({
      period: q.period,
      period_end: q.period_end,
      filed: q.filed,
      sales,
      profit,
      eps: epsOfTwelveMonths(q, at, years),
      free_cash_flow: full?.free_cash_flow ?? sum(last.map((x) => x.free_cash_flow)),
      margin: full?.operating_margin ?? share(sum(last.map(operating)), sales),
      net_margin: share(profit, sales),
      cash: q.cash,
      debt: q.debt,
      shares: q.shares ?? years[reported]?.shares ?? null,
      versus: versus(q, yearAgo, shares, sharesBefore),
    });
  }
  const first = states[0]?.period_end;
  return [
    ...years.map((_, i) => yearState(years, i)).filter((y) => !first || y.period_end < first),
    ...states,
  ];
}

// The last full year, plus this year's quarters, minus the same quarters of the year before. A fourth quarter has no
// profit per share of its own in any report, so four quarters cannot simply be added up.
function epsOfTwelveMonths(q: HistoryQuarter, at: Map<number, HistoryQuarter>, years: HistoryYear[]): Num {
  if (q.fiscal_quarter === 4) return years.find((y) => y.period_end === q.period_end)?.eps ?? null;
  const full = years.find((y) => y.fiscal_year === q.fiscal_year - 1)?.eps ?? null;
  const parts = Array.from({ length: q.fiscal_quarter }, (_, i) => q.fiscal_year * 4 + i + 1);
  const now = sum(parts.map((p) => at.get(p)?.eps ?? null));
  const before = sum(parts.map((p) => at.get(p - 4)?.eps ?? null));
  return full === null || now === null || before === null ? null : Number((full + now - before).toFixed(4));
}
