// Puts the share prices of the SEC's files into a Deep Dive (DECISIONS D18, D27, D28): one a month (chapter "Share price"),
// the one of the day its report came out, and those of the time before it for the price action card. Done when the Deep Dive is made, and again
// when its page is opened: the SEC publishes a price two to five weeks late, and older Deep Dives have none.
import { logError } from "../../_shared/log.ts";
import { monthPricesAt, type ReportDayPrice, reportDayPrices } from "../sec/day_prices.ts";
import { isPeriodic } from "../sec/filings.ts";
import { type ActionPrices, actionPrices } from "../sec/action_prices.ts";
import { type DayPrices, monthPricesOn, monthPriceView } from "../sec/month_prices.ts";
import type { AnalysisReport } from "./types.ts";

// The report and the ones of the year before it.
const MAX_REPORTS = 5;

interface Priced {
  month_prices?: unknown;
  // split_since_year: the share count changed after the last yearly report, so its profit per share does not fit the price.
  report_prices?: { source: string; days: ReportDayPrice[]; split_since_year?: true };
  action_prices?: ActionPrices;
}

interface Pack {
  as_of?: { filed?: unknown; older?: unknown };
  latest_filing?: { filing_date?: unknown };
  filings?: Array<{ form?: unknown; filing_date?: unknown }>;
  annual?: Array<{ filing_date?: unknown; period_end?: unknown }>;
  retrieved_at?: unknown;
}

const dayOf = (value: unknown): string | undefined =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : undefined;

// The day the report came out, newest first, and those before it that the Deep Dive lists.
function reportDays(pack: Pack | undefined): string[] {
  const day = dayOf(pack?.as_of?.filed) ?? dayOf(pack?.latest_filing?.filing_date);
  if (!day) return [];
  const before = (Array.isArray(pack?.filings) ? pack.filings : [])
    .filter((one) => typeof one?.form === "string" && isPeriodic(one.form))
    .flatMap((one) => dayOf(one.filing_date) ?? [])
    .filter((filed) => filed < day);
  return [day, ...[...new Set(before)].sort().reverse()].slice(0, MAX_REPORTS);
}

// Never throws: without prices the Deep Dive has no such chapter, and the reader types a price.
export function sharePricesAdder(
  prices: (ticker: string) => Promise<DayPrices | undefined>,
  on: () => boolean = monthPricesOn,
  now: () => Date = () => new Date(),
): (report: AnalysisReport) => Promise<AnalysisReport> {
  return async (report) => {
    if (report.type !== "deep_dive" || !report.ticker || !on()) return report;
    const { month_prices, report_prices, action_prices } = report as Priced;
    const pack = (report as { fact_pack?: Pack }).fact_pack;
    const days = reportDays(pack);
    // The price of the very day cannot get any nearer.
    const isDone = days.length === 0 ||
      report_prices?.days.some((one) => one.filed === one.on && one.on === days[0]);
    const isRead = days.length === 0 || (action_prices !== undefined && !action_prices.waiting);
    if (month_prices !== undefined && isDone && isRead) return report;
    try {
      const stored = await prices(report.ticker);
      if (!stored) return report;
      const out = { ...report } as AnalysisReport & Priced;
      if (month_prices === undefined) {
        // An older period keeps the prices up to its own report, any other one those of the day it was made.
        const day = (pack?.as_of?.older === true ? days[0] : dayOf(pack?.retrieved_at)) ??
          dayOf(report.generated_at) ?? now().toISOString().slice(0, 10);
        const found = monthPriceView(monthPricesAt(stored, day), undefined, new Date(day));
        if (found) out.month_prices = { source: "SEC", points: found.points };
      }
      const found = isDone ? [] : reportDayPrices(stored, days, days[0]);
      if (found.length > 0) {
        const year = pack?.annual?.at?.(-1);
        const known = dayOf(year?.filing_date) ?? dayOf(year?.period_end) ?? "";
        const split = stored.splits.some(([on]) => on > known && on <= found[0].on);
        out.report_prices = { source: "SEC", days: found, ...(split ? { split_since_year: true } : {}) };
      }
      if (!isRead) out.action_prices = actionPrices(stored, days[0], now());
      return out;
    } catch {
      logError("Share prices lookup failed", { ticker: report.ticker });
      return report;
    }
  };
}
