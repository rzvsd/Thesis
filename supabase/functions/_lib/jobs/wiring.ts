// Builds the real dependencies for the Deep Dive routes. Tests build their own fakes instead.
import { db, type Sql } from "../../_shared/db.ts";
import { env } from "../../_shared/env.ts";
import { logError } from "../../_shared/log.ts";
import { supabaseStorageArtifacts } from "./artifacts.ts";
import { githubActionsRunner } from "./dispatch.ts";
import { deepDiveSales } from "../billing/deep_dive_sales.ts";
import { pushSenderFromEnv } from "../push/index.ts";
import { enrichAnalysisReportIssuer, fetchStructuralContext } from "../reports/issuer.ts";
import { pricesLicensed } from "../store/price_licence.ts";
import { secClient } from "../sec/client.ts";
import { type MonthPrices, monthPricesOn, monthPriceView } from "../sec/month_prices.ts";
import { pgMonthPriceStore } from "../sec/month_prices_pg.ts";
import type { CheckFigures } from "../checks/metrics.ts";
import { FIGURES_FIXED_AT, newestReportFiledAt, numbersBehind } from "../sec/company.ts";
import { isPeriodic } from "../sec/filings.ts";
import { type CompanyPeriods, companyPeriods } from "../sec/periods.ts";
import { type CompanySecRow, pgCompanySecStore, symbolMovedAt } from "../sec/store.ts";
import { appendAuditEvent, getSupportedTicker } from "../store/reports.ts";
import {
  applyCompletionEffects,
  dispatchFilingChangeAlerts,
  type EffectsDeps,
  findPriorDeepDive,
  noopNotifier,
  postgresEffectsStore,
} from "./effects/index.ts";
import type { AnalysisReport } from "./types.ts";
import { type HistoricalSource, postgresHistoricalSource } from "./historical.ts";
import { type CompletionEffects, type JobsDeps, type KnownPeriods, parseBuildTickers } from "./service.ts";
import { postgresJobsStore } from "./store.ts";

function intEnv(name: string, fallback: number): number {
  const n = Number.parseInt(env(name) ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function requestIdOf(req: Request): string {
  const given = req.headers.get("x-request-id") ?? "";
  return /^[\w.-]{1,100}$/.test(given) ? given : crypto.randomUUID();
}

// Work that runs after the response. Edge Functions keep the worker alive for it (contract findings).
export function background(work: Promise<unknown>): void {
  const guarded = work.catch(() => logError("Background work failed"));
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime && typeof runtime.waitUntil === "function") runtime.waitUntil(guarded);
}

// Latest close for contrarian anchors and price-move kill switches, from M3's app.market_prices_daily (filled by
// its daily price job). Same rule as M3's evaluator price query: the newest close no older than 5 days. No price,
// or a failed query, skips the anchor, exactly as the old server did when its price service was down.
export const LATEST_CLOSE_MAX_AGE_DAYS = 5;

export function postgresLatestClose(
  sql: Sql,
  now: () => Date = () => new Date(),
): (ticker: string) => Promise<number | undefined> {
  return async (ticker) => {
    if (!pricesLicensed()) return undefined;
    const asOf = now().toISOString().slice(0, 10);
    try {
      const rows = await sql`select close from market_prices_daily
          where ticker = ${ticker.trim().toUpperCase()}
            and market_date <= ${asOf}::date
            and market_date >= ${asOf}::date - ${LATEST_CLOSE_MAX_AGE_DAYS}::int
          order by market_date desc limit 1`;
      const close = Number(rows[0]?.close);
      return Number.isFinite(close) && close > 0 ? close : undefined;
    } catch {
      logError("Latest close lookup failed", { ticker });
      return undefined;
    }
  };
}

// The prices as they stood on that day: nothing later, and on the share count of then.
export function monthPricesAt(prices: MonthPrices, day: string): MonthPrices {
  const later = prices.splits.filter(([on]) => on > day).reduce((factor, [, ratio]) => factor * ratio, 1);
  return {
    points: prices.points.filter(([on]) => on <= day)
      .map(([on, price]) => [on, Number((price * later).toFixed(2))]),
    splits: prices.splits.filter(([on]) => on <= day),
  };
}

// The day an older period's own report was filed; undefined for a Deep Dive on the newest one.
function olderAsOf(report: AnalysisReport): string | undefined {
  const asOf = (report as { fact_pack?: { as_of?: { filed?: unknown; older?: unknown } } }).fact_pack?.as_of;
  return asOf?.older === true ? String(asOf.filed).slice(0, 10) : undefined;
}

// The share prices of the day the Deep Dive is made stay in it (chapter 08); for an older period those up to its own
// report. Without them, or when they cannot be read, the chapter says that there are none.
export function monthPricesAdder(
  prices: (ticker: string) => Promise<MonthPrices | undefined>,
  on: () => boolean = monthPricesOn,
): (report: AnalysisReport) => Promise<AnalysisReport> {
  return async (report) => {
    if (report.type !== "deep_dive" || !report.ticker || "month_prices" in report || !on()) return report;
    try {
      const stored = await prices(report.ticker);
      const day = olderAsOf(report);
      const found = day
        ? monthPriceView(stored && monthPricesAt(stored, day), undefined, new Date(day))
        : monthPriceView(stored, undefined, new Date());
      return found
        ? { ...report, month_prices: { source: "SEC", points: found.points } } as AnalysisReport
        : report;
    } catch {
      logError("Month prices lookup failed", { ticker: report.ticker });
      return report;
    }
  };
}

export function completionEffects(deps: EffectsDeps): CompletionEffects {
  const withMonthPrices = monthPricesAdder(pgMonthPriceStore.get);
  return {
    // A failed enrichment never blocks completion (the old server degraded the same way).
    enrichIssuer: (report) =>
      enrichAnalysisReportIssuer({ getSupportedTicker, fetchStructuralContext }, report)
        .catch(() => report)
        .then(withMonthPrices),
    audit: appendAuditEvent,
    apply: (input) => applyCompletionEffects(deps, input),
    findPrior: (report) => findPriorDeepDive(deps.store, report),
    filingAlerts: (report, prior) => dispatchFilingChangeAlerts(deps, { report, prior }),
  };
}

export async function knownPeriods(
  periods: (ticker: string) => Promise<CompanyPeriods | undefined>,
  ticker: string,
): Promise<KnownPeriods> {
  try {
    const found = await periods(ticker);
    const names = new Set([...found?.years ?? [], ...found?.quarters ?? []].map((entry) => entry.period));
    return {
      newest: found?.newest ?? undefined,
      newestEnd: [...found?.years ?? [], ...found?.quarters ?? []]
        .find((entry) => entry.period === found?.newest)?.period_end,
      has: (period) => names.has(period),
      stale: found?.stale ?? false,
    };
  } catch {
    logError("Period lookup failed", { ticker });
    return { has: () => false, stale: true };
  }
}

// Whether the newest report is out before its numbers. What counts is the last day it is about: a report whose numbers are
// there but make no period of their own (FedEx, after it moved its fiscal year) is not waited for.
export async function newestNumbersMissing(
  stored: (ticker: string) => Promise<Pick<CompanySecRow, "filings" | "checks"> | undefined>,
  ticker: string,
  known: KnownPeriods,
  filedAt: string | undefined,
): Promise<boolean> {
  try {
    const row = await stored(ticker);
    if (!row || !known.newestEnd) return false;
    // Published since the copy was read.
    const read = row.filings.find((filing) => isPeriodic(filing.form))?.accepted_at;
    if (filedAt && (!read || Date.parse(read) < Date.parse(filedAt))) return true;
    const period_end = [known.newestEnd, row.checks?.period_end ?? ""].sort().at(-1)!;
    return numbersBehind({ filings: row.filings, checks: { ...row.checks, period_end } as CheckFigures });
  } catch {
    logError("Numbers lookup failed", { ticker });
    return false;
  }
}

export function jobsDeps(): JobsDeps {
  const sql = db();
  const artifacts = supabaseStorageArtifacts();
  const effectsDeps: EffectsDeps = {
    store: postgresEffectsStore(sql),
    latestClose: postgresLatestClose(sql),
    // Push goes through M4's sender (PUSH_PROVIDER_MODE, disabled by default). Email stays a no-op for now.
    notifier: { ...noopNotifier, sendPush: (targets, payload) => pushSenderFromEnv().send(targets, payload) },
    readReport: (key) => artifacts.readReport(key),
  };
  return {
    store: postgresJobsStore(sql),
    artifacts,
    runner: githubActionsRunner(),
    effects: completionEffects(effectsDeps),
    sales: deepDiveSales(sql),
    newestReportFiledAt: (ticker) =>
      newestReportFiledAt({ store: pgCompanySecStore, sec: secClient(), now: () => new Date() }, ticker)
        .catch(() => {
          logError("Newest filing lookup failed", { ticker });
          return undefined;
        }),
    symbolMovedAt,
    periods: (ticker) => knownPeriods(companyPeriods, ticker),
    numbersBehind: (ticker, known, filedAt) =>
      newestNumbersMissing(pgCompanySecStore.get, ticker, known, filedAt),
    dailyCap: intEnv("DEEP_DIVE_DAILY_CAP", 15),
    config: {
      dailyCap: intEnv("DEEP_DIVE_DAILY_CAP", 15),
      reuseFreshnessHours: intEnv("DEEP_DIVE_REUSE_FRESHNESS_HOURS", 24),
      // Safety cap only: a new filing ends reuse earlier by changing the fingerprint. 182.5 days covers the
      // longest gap between two filings (Q3 10-Q to a late 10-K), so the cap does not end reuse before it.
      precomputeFreshnessHours: intEnv("DEEP_DIVE_PRECOMPUTE_FRESHNESS_HOURS", 4380),
      // No filing period known yet: reuse the newest fresh report for the ticker if younger than this (a quarter).
      unknownCoverageReuseHours: intEnv("DEEP_DIVE_UNKNOWN_COVERAGE_REUSE_HOURS", 2160),
      subscriptionTimezone: env("SUBSCRIPTION_TIMEZONE") ?? "America/New_York",
      buildTickers: parseBuildTickers(env("DEEP_DIVE_BUILD_TICKERS")),
      figuresFixedAt: FIGURES_FIXED_AT,
    },
    background,
  };
}

export function historicalDeps(): {
  source: HistoricalSource;
  audit: (eventType: string, payload: Record<string, unknown>, userId?: string) => Promise<void>;
} {
  return {
    source: postgresHistoricalSource(db()),
    audit: appendAuditEvent,
  };
}
