// Deep Dive job logic behind POST /jobs, GET /jobs/:id and the runner's internal routes.
// Copied from the old handlers in apps/product-api/src/server.ts; queue plumbing replaced by dispatch.ts.
import { dailyDeepDiveLimitForTier } from "../store/profile_limits.ts";
import { apiError, json } from "../../_shared/http.ts";
import { logError, logInfo } from "../../_shared/log.ts";
import type { ArtifactStore } from "./artifacts.ts";
import { DEEP_DIVE_PRODUCT_ID, productFor, type ProductId } from "../billing/products.ts";
import type { DeepDiveSales, PaidDeepDive } from "../billing/deep_dive_sales.ts";
import { assertIncomingAnalysisReport } from "../reports/validation.ts";
import type { JobsStore } from "./store.ts";
import { attachReportCopy, pollJob, settleFollowers } from "./follow.ts";
import { maySell, reasonToRefuse, refusedBefore, refusedNow } from "./number_check.ts";
import { dispatchJob, type SweepDeps } from "./sweeper.ts";
import type { AnalysisReport, AnalysisRequest, JobRecord, JobStatusResponse, ReportRecord } from "./types.ts";
import type { FinancialKind } from "../sec/financial.ts";
import { normalizeTicker, registrySymbol } from "../store/tickers.ts";
import { comparePeriods, parsePeriod, periodName } from "../reports/period.ts";
import { unknownTicker } from "../words.ts";

// The side effects of a stored report. Implemented in effects/ (see wiring.ts); faked in tests.
export interface CompletionEffects {
  enrichIssuer(report: AnalysisReport): Promise<AnalysisReport>;
  audit(eventType: string, payload: Record<string, unknown>, userId?: string): Promise<void>;
  apply(input: {
    report: AnalysisReport;
    userId?: string;
    requestId: string;
    route: string;
    includeMonitorSnapshot: boolean;
  }): Promise<void>;
  findPrior(report: AnalysisReport): Promise<ReportRecord | undefined>;
  // Never throws. Runs after the response.
  filingAlerts(report: AnalysisReport, prior: ReportRecord | undefined): Promise<void>;
}

export interface JobsConfig {
  dailyCap: number;
  // How long a report is reused across users when the latest filing period is unknown.
  reuseFreshnessHours: number;
  // Upper bound for reuse when the period is known; a new filing ends reuse earlier by changing the fingerprint.
  precomputeFreshnessHours: number;
  // When the filing period is not known yet (no ticker_coverage row), the newest fresh report for the ticker
  // is reused if it is younger than this, whatever period it analysed. About one quarter.
  unknownCoverageReuseHours: number;
  subscriptionTimezone: string;
  // Tickers a NEW Deep Dive build may start for (each build makes paid AI calls). Following a ticker and reusing
  // a stored report stay open to the whole registry; only a fresh build is limited. "*" allows every ticker.
  // Set from DEEP_DIVE_BUILD_TICKERS (default: every company) in wiring.ts.
  buildTickers: readonly string[];
  // A report made before this moment is not handed out again: its figures were read from the SEC data wrongly.
  figuresFixedAt?: string;
}

export interface JobsDeps extends SweepDeps {
  store: JobsStore;
  artifacts: ArtifactStore;
  effects: CompletionEffects;
  config: JobsConfig;
  sales: DeepDiveSales;
  // When the company's newest yearly or quarterly report reached the SEC; undefined when not known. Never throws.
  newestReportFiledAt: (ticker: string) => Promise<string | undefined>;
  // Since when the symbol belongs to the company it has now; undefined when it was never another one's (sec/store.ts).
  symbolMovedAt?: (ticker: string) => Promise<string | undefined>;
  // A bank or the like: its Deep Dive is not sold until it has its own measures (DECISIONS D34). Null: an ordinary company.
  // "unknown": its numbers could not be read. Never throws.
  financialKind?: (ticker: string) => Promise<FinancialKind | "unknown" | null>;
  // The periods of the company a Deep Dive can be made for, from the SEC. Never throws.
  periods: (ticker: string) => Promise<KnownPeriods>;
  // Whether the company's newest report is out and the SEC has no numbers of it yet. Never throws.
  numbersBehind: (ticker: string, known: KnownPeriods, filedAt: string | undefined) => Promise<boolean>;
  // Work after the response (EdgeRuntime.waitUntil in production).
  background: (work: Promise<unknown>) => void;
}

export interface KnownPeriods {
  // What a Deep Dive without a period is about. Undefined: none, or not known.
  newest?: string;
  // The last day of that period.
  newestEnd?: string;
  has(period: string): boolean;
  // The SEC could not be asked: a period that is not here may still exist.
  stale: boolean;
}

export const TICKER_RE = /^[A-Z.-]{1,12}$/;
export const MSG_CAP = "Deep Dives are busy today. Please try again tomorrow.";
export const MSG_STILL_PAID = "Your payment stays valid: you can start it again without paying.";
// So often a paid Deep Dive that keeps failing starts again on one day without taking one of the shared places.
const PAID_TRIES_A_DAY = 3;
const DAY_MS = 24 * 3_600_000;

export function buildJobStatusResponse(job: JobRecord): JobStatusResponse {
  return {
    job_id: job.id,
    type: job.type,
    status: job.status,
    ticker: job.ticker,
    period: job.period ?? null,
    report_id: job.reportId,
    created_at: job.createdAt,
    started_at: job.startedAt,
    completed_at: job.completedAt,
    error_message: job.errorMessage,
  };
}

// Fingerprint part used when the company's latest filing period is not known.
export const UNKNOWN_PERIOD = "LATEST_UNKNOWN";

// The schema_version the runner writes today (apps/dexter-worker/src/pipeline.ts). 2.1 adds report.fact_pack.
// The precompute planner (_lib/evaluators/precompute.ts) uses the same string; change both together.
export const DEEP_DIVE_SCHEMA_VERSION = "2.1";

// The filing period a stored report was built from: the fact pack's latest filing label ("2025-FY",
// "2026-Q1"; the same label the runner sends to ticker_coverage), else historical_context.latest_period.
export function analysedPeriod(report: AnalysisReport): string | undefined {
  const pack = (report as { fact_pack?: unknown }).fact_pack;
  const latest = pack && typeof pack === "object"
    ? (pack as { latest_filing?: unknown }).latest_filing
    : undefined;
  const label = latest && typeof latest === "object"
    ? (latest as { period_label?: unknown }).period_label
    : undefined;
  if (typeof label === "string" && label.trim()) return label.trim();
  return report.historical_context?.latest_period?.trim() || undefined;
}

// Whether the company had filed a newer report than this one's when the Deep Dive was made (the runner says so).
export function reportIsOlder(report: AnalysisReport): boolean {
  const pack = (report as { fact_pack?: { as_of?: { older?: unknown } } }).fact_pack;
  return pack?.as_of?.older === true;
}

export function deepDiveFingerprint(input: { ticker: string; schemaVersion: string; latestPeriod?: string }) {
  const latestPeriod = input.latestPeriod?.trim().toUpperCase() || UNKNOWN_PERIOD;
  return `${registrySymbol(input.ticker)}|${input.schemaVersion.trim()}|${latestPeriod}`;
}

// The report a new request can reuse. With a known filing period it is the fresh report for that period. With
// no period known (coverage not filled yet), the runner's own period stands in: the newest fresh report for the
// ticker and schema at any period, if it was generated within unknownCoverageReuseHours.
async function findReusable(deps: JobsDeps, ticker: string, latestPeriod: string | undefined, now: Date) {
  const schemaVersion = DEEP_DIVE_SCHEMA_VERSION;
  const nowIso = now.toISOString();
  const fingerprint = deepDiveFingerprint({ ticker, schemaVersion, latestPeriod });
  if (latestPeriod) return await deps.store.findReusableDeepDiveReport({ ticker, fingerprint, nowIso });
  // A known-period report is fresh for precomputeFreshnessHours from generation, so "generated within N hours"
  // is "still fresh for at least precompute - N hours". Freshness, not created_at: copies get a new created_at.
  const { precomputeFreshnessHours, unknownCoverageReuseHours } = deps.config;
  const minLeftHours = Math.max(0, precomputeFreshnessHours - unknownCoverageReuseHours);
  return await deps.store.findReusableDeepDiveReport({
    ticker,
    fingerprint,
    nowIso,
    anyPeriod: {
      prefix: `${ticker.trim().toUpperCase()}|${schemaVersion}|`,
      freshAfterIso: new Date(now.getTime() + minLeftHours * 3_600_000).toISOString(),
    },
  });
}

// The name of the company's newest results. ticker_coverage only learns it from the next Deep Dive, and the SEC's numbers
// can be a day behind the report itself: the later of the two.
async function newestPeriod(deps: JobsDeps, ticker: string, known: KnownPeriods) {
  const covered = (await deps.store.getCoverageLatestPeriod(ticker))?.trim().toUpperCase() || undefined;
  if (!covered || !known.newest) return known.newest ?? covered;
  return (comparePeriods(covered, known.newest) ?? -1) > 0 ? covered : known.newest;
}

// The names one Deep Dive can be asked and paid for by: "the newest one" (undefined) and the newest period by its name are
// the same.
export async function namesOf(
  deps: JobsDeps,
  ticker: string,
  period: string | undefined,
  known: KnownPeriods,
) {
  const newest = await newestPeriod(deps, ticker, known);
  const named = parsePeriod(newest);
  const isNewest = named !== undefined && (!period || period === named);
  const otherName = period ? undefined : named;
  return { newest, isNewest, otherName, names: isNewest ? [period, otherName] : [period] };
}

export function periodNotAvailable(ticker: string, period: string): Response {
  return apiError(
    422,
    "period_not_available",
    `${ticker} has no report for ${periodName(period)} that a Deep Dive can be made from.`,
  );
}

// The report for a period that was asked for. Its age and what the company published later do not matter: such a Deep
// Dive says what was known at that time.
async function findReusableForPeriod(deps: JobsDeps, ticker: string, period: string, now: Date) {
  const fingerprint = deepDiveFingerprint({
    ticker,
    schemaVersion: DEEP_DIVE_SCHEMA_VERSION,
    latestPeriod: period,
  });
  const found = await deps.store.findReusableDeepDiveReport({
    ticker,
    fingerprint,
    nowIso: now.toISOString(),
    askedPeriod: true,
  });
  return found && !isBefore(generatedAt(deps, found), deps.config.figuresFixedAt) ? found : undefined;
}

// When a stored report was made. Copies keep the expiry of the report they copy, so this is the original's time.
function generatedAt(deps: JobsDeps, report: ReportRecord): string {
  const { reuseFreshnessHours, precomputeFreshnessHours } = deps.config;
  const hours = report.fingerprint?.endsWith(`|${UNKNOWN_PERIOD}`)
    ? reuseFreshnessHours
    : precomputeFreshnessHours;
  return report.freshnessExpiresAt ? addHours(report.freshnessExpiresAt, -hours) : report.createdAt;
}

export function isBefore(a: string, b: string | undefined): boolean {
  return b !== undefined && Date.parse(a) < Date.parse(b);
}

// Limit for on-demand generation only. One rule for the profile and POST /jobs (audit S8: Pro is capped too).
export { dailyDeepDiveLimitForTier };

export function dateInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(date);
}

function stamp(deps: { now?: () => Date }): string {
  return (deps.now ?? (() => new Date()))().toISOString();
}

function addHours(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * 3_600_000).toISOString();
}

// Every supported company (owner, 2026-12-24). The shared daily cap (DEEP_DIVE_DAILY_CAP) keeps the AI cost small.
export const DEFAULT_BUILD_TICKERS: readonly string[] = ["*"];

// DEEP_DIVE_BUILD_TICKERS: comma-separated symbols, or "*". Unset or blank means the default (every company).
export function parseBuildTickers(raw: string | undefined): readonly string[] {
  const list = (raw ?? "").split(",").map(registrySymbol).filter(Boolean);
  return list.length ? list : DEFAULT_BUILD_TICKERS;
}

export function isBuildAllowed(buildTickers: readonly string[], ticker: string): boolean {
  const symbol = registrySymbol(ticker);
  return buildTickers.includes("*") || buildTickers.includes(symbol);
}

export const MSG_BUILD_NOT_AVAILABLE = "A new Deep Dive can't be started for this company yet.";

function upgradeRequired(feature: string, message: string): Response {
  return json({ error: "upgrade_required", feature, error_message: message }, 403);
}

async function cleanupStoredReport(deps: JobsDeps, reportId: string, artifactKey?: string) {
  const tasks: Promise<unknown>[] = [deps.store.deleteReport(reportId)];
  if (artifactKey) tasks.push(deps.artifacts.deleteReport(artifactKey));
  for (const r of await Promise.allSettled(tasks)) {
    if (r.status === "rejected") logError("Report cleanup warning", { report_id: reportId });
  }
}

// POST /jobs
export async function createDeepDiveJob(
  deps: JobsDeps,
  input: { userId: string; ticker: unknown; period?: unknown; requestId: string },
): Promise<Response> {
  const route = "/jobs";
  // One company, one spelling: BRK-B is BRK.B from here on.
  const ticker = normalizeTicker(input.ticker);
  const userId = input.userId;
  if (!ticker) {
    return apiError(422, "validation_failed", "ticker must be a valid US symbol.");
  }
  // Undefined from here on: the newest one.
  let period = parsePeriod(input.period);
  if (!period && input.period !== undefined && input.period !== null) {
    return apiError(422, "validation_failed", "period must look like 2025-FY or 2026-Q2.");
  }
  // A company that left the exchange starts nothing new, but what was paid for stays good.
  const listed = await deps.store.isSupportedTicker(ticker);
  const notListed = () => apiError(404, "ticker_not_found", unknownTicker);
  if (!listed && !(await deps.sales.purchases.hasAny(userId, ticker))) return notListed();

  const now = (deps.now ?? (() => new Date()))();

  // Same user, same ticker and period, still open: hand back that job (H1). The app resumes polling it.
  const open = await openJobResponse(deps, userId, ticker, [period]);
  if (open) return open;

  const known = await deps.periods(ticker);
  const { newest, isNewest, otherName, names } = await namesOf(deps, ticker, period, known);
  const same = isNewest && await openJobResponse(deps, userId, ticker, [otherName]);
  if (same) return same;

  const canBuild = isBuildAllowed(deps.config.buildTickers, ticker);
  const priced = deps.sales.priced(ticker) || !listed;
  let newestFiled: Promise<string | undefined> | undefined;
  const filedAt = () => newestFiled ??= deps.newestReportFiledAt(ticker);
  let stored = await findStored(deps, { ticker, period, newest, priced, filedAt, now });
  const provide = (more: { purchaseId?: string; again?: boolean }) =>
    provideDeepDive(deps, {
      userId,
      ticker,
      period,
      names: names.includes(period) ? names : [period],
      reusable: stored.report,
      outdated: stored.outdated,
      canBuild,
      now,
      requestId: input.requestId,
      route,
      ...more,
      late: async () =>
        (await openJobResponse(deps, userId, ticker, names)) ?? (await finished()) ?? queueUnavailable(),
    });

  // What was paid for opens again for free: on a period always, else until a newer filing makes a new report.
  const paidFor = async () => {
    if (!priced) return undefined;
    const reading = {
      userId,
      ticker,
      period,
      known,
      newest,
      otherName,
      reusable: stored.report,
      filedAt,
      now,
    };
    return await findPaidDeepDive(deps, reading);
  };
  const finished = async () => {
    const had = await paidFor();
    return had && json(buildJobStatusResponse(had.job), 200);
  };
  const had = await paidFor();
  if (had) {
    const old = json(buildJobStatusResponse(had.job), 200);
    const on = canBuild
      ? await periodToMakeAgain(deps, { userId, ticker, names, had, known, now })
      : undefined;
    if (!on) return old;
    // The same period, by its name: a newer one that comes out meanwhile has its own payment.
    period = on;
    stored = await findStored(deps, { ticker, period, newest, priced, filedAt, now });
    const corrected = await provide({ again: true });
    return corrected.ok ? corrected : old;
  }

  // On sale: each Deep Dive needs its own payment, also when the report already exists.
  let purchaseId: string | undefined;
  if (priced) {
    const { purchases } = deps.sales;
    // Looked at twice: a request of the same moment can be tying the payment to its job right now.
    for (let look = 0; look < 2 && !purchaseId; look++) {
      if (look > 0) {
        const other = (await openJobResponse(deps, userId, ticker, names)) ?? (await finished());
        if (other) return other;
      }
      purchaseId = await purchases.findUnused(userId, ticker, period);
      if (!purchaseId && isNewest) {
        purchaseId = await purchases.findUnused(userId, ticker, otherName);
        // Paid for by its name: that is what it gives, also when a newer report comes out while it is made.
        if (purchaseId) period ??= otherName;
      }
    }
    if (!purchaseId && !listed) return notListed();
  }

  // Asked before any run and any payment. A stored report is proof enough, and so is a payment for a company that the SEC
  // is not asked about any more.
  if (period && !stored.report && listed) {
    const exists = known.has(period);
    if (!exists && !known.stale) {
      return periodNotAvailable(ticker, period);
    }
    // Nobody pays for a period that may not exist.
    if (!exists && priced) {
      return apiError(503, "sec_unavailable", "The SEC can't be reached. Try again.");
    }
  }

  if (priced && !purchaseId) {
    // Never ask for money for a Deep Dive that cannot be made. Another customer's open run does not count: it can
    // still fail, and then nothing could be made for this payment.
    if (!stored.report && !canBuild) return apiError(403, "deep_dive_not_available", MSG_BUILD_NOT_AVAILABLE);
    const refused = await refusedNow(deps, {
      ticker,
      period,
      names,
      known,
      filedAt,
      isStored: !!stored.report,
    });
    if (refused) return refused;
    const product = deps.sales.updatePrices()
      ? productFor(period ?? parsePeriod(newest), await deps.sales.held(userId, ticker))
      : DEEP_DIVE_PRODUCT_ID;
    return paymentRequired(ticker, period, product);
  }
  return await provide({ purchaseId });
}

type FiledAt = () => Promise<string | undefined>;

// The stored report a new request can be given, and whether the company has published a newer one since.
export async function findStored(
  deps: JobsDeps,
  input: {
    ticker: string;
    period?: string;
    newest?: string;
    priced: boolean;
    filedAt: FiledAt;
    now: Date;
  },
): Promise<{ report?: ReportRecord; outdated: boolean }> {
  const { ticker, period, priced, now } = input;
  const report = period
    ? await findReusableForPeriod(deps, ticker, period, now)
    : await findReusable(deps, ticker, input.newest, now);
  if (!report) return { outdated: false };
  // The symbol went to another company: a Deep Dive from before that day is about the other one.
  if (isBefore(generatedAt(deps, report), await deps.symbolMovedAt?.(ticker))) return { outdated: false };
  // ticker_coverage only learns about a new filing from the next Deep Dive, so the SEC is asked before an older one is
  // handed out. A company that may not be built keeps its older report, but it is never sold.
  const filedAt = await input.filedAt();
  const made = generatedAt(deps, report);
  const stale = !period && [filedAt, deps.config.figuresFixedAt].some((since) => isBefore(made, since));
  const canBuild = isBuildAllowed(deps.config.buildTickers, ticker);
  if ((stale && (canBuild || priced)) || (priced && !await maySell(deps.artifacts, report))) {
    return { outdated: false };
  }
  return { report, outdated: period !== undefined && isBefore(made, filedAt) };
}

// The finished Deep Dive this person paid for that is what is asked for now. On the newest one: only while nothing newer
// is out.
export async function findPaidDeepDive(
  deps: JobsDeps,
  input: {
    userId: string;
    ticker: string;
    period?: string;
    known: KnownPeriods;
    newest?: string;
    otherName?: string;
    reusable?: ReportRecord;
    filedAt: FiledAt;
    now: Date;
  },
): Promise<PaidDeepDive | undefined> {
  const { userId, ticker, period, known, newest, otherName, reusable, now } = input;
  const { purchases } = deps.sales;
  const paid = await purchases.findPaidJob(userId, ticker, period);
  if (period) return paid;
  // Paid for by its period, and that period is the newest one: the same Deep Dive.
  const byPeriod = otherName ? await purchases.findPaidJob(userId, ticker, otherName) : undefined;
  for (const had of [paid, byPeriod]) {
    if (had && isPaidStillCurrent(deps, had, known, newest, reusable, await input.filedAt(), now)) return had;
  }
  return undefined;
}

// The period of a paid Deep Dive that is made again, on the same payment, because its figures are from before our last
// correction (figuresFixedAt). Undefined: the person gets the one there is. That is also the answer for a day after a try
// that failed, and while the check refuses the corrected one.
async function periodToMakeAgain(
  deps: JobsDeps,
  input: {
    userId: string;
    ticker: string;
    names: Array<string | undefined>;
    had: PaidDeepDive;
    known: KnownPeriods;
    now: Date;
  },
): Promise<string | undefined> {
  const { userId, ticker, had, known, now } = input;
  const { figuresFixedAt } = deps.config;
  if (!figuresFixedAt || now.getTime() < Date.parse(figuresFixedAt) || !had.job.reportId) return undefined;
  const period = parsePeriod(had.fingerprint?.split("|")[2]);
  if (!period || known.stale || !known.has(period)) return undefined;
  const report = await deps.store.getReport(had.job.reportId);
  if (!report || !isBefore(generatedAt(deps, report), figuresFixedAt)) return undefined;
  const names = [...new Set([...input.names, period])];
  const yesterday = new Date(now.getTime() - DAY_MS).toISOString();
  if (await deps.store.countFailed(userId, ticker, names, yesterday)) return undefined;
  return await refusedBefore(deps, ticker, names) ? undefined : period;
}

// Gives the person a Deep Dive that is free or paid for: a copy of the stored one, a place behind an open run, or a run of
// its own.
async function provideDeepDive(
  deps: JobsDeps,
  input: {
    userId: string;
    ticker: string;
    period?: string;
    names: Array<string | undefined>;
    reusable?: ReportRecord;
    outdated: boolean;
    canBuild: boolean;
    now: Date;
    requestId: string;
    route: string;
    purchaseId?: string;
    // A paid one that is made again after a correction. It needs no payment, and costs none.
    again?: boolean;
    // The answer when another request of this person was first.
    late: () => Promise<Response>;
  },
): Promise<Response> {
  const { userId, ticker, period, names, reusable, now, requestId, route, purchaseId } = input;
  const nowIso = now.toISOString();
  if (reusable) return await reuseReport(deps, { ...input, reusable, nowIso });

  // Another customer's run for this ticker and period is already open: wait on it instead of starting a second run
  // (one report per company per filing). Like a reused report, this is free and needs no runner.
  let run: JobRecord | undefined;
  for (const name of names) run ??= await deps.store.findOpenRunForTicker(ticker, userId, name);

  // Can follow is not can build: a fresh build starts paid AI work, so it is limited to the build list. Refused
  // before any daily usage is reserved or any runner is dispatched.
  if (!run && !input.canBuild) {
    logInfo("Deep Dive build not available", { user_id: userId, ticker });
    return apiError(403, "deep_dive_not_available", MSG_BUILD_NOT_AVAILABLE);
  }

  // A payment made before sales were switched off is not used up now, but it keeps its owner out of the limits.
  let isPaid = !!purchaseId || !!input.again;
  if (!run && !isPaid) {
    for (const name of names) {
      isPaid ||= !!(await deps.sales.purchases.findUnused(userId, ticker, name));
    }
  }

  // Only on-demand generation counts against the daily limit; a reused report is free to read, and a paid one is not
  // held back by it.
  const limit = dailyDeepDiveLimitForTier(await deps.store.getSubscriptionTier(userId));
  const usageDate = dateInTimeZone(now, deps.config.subscriptionTimezone);
  let usageReserved = false;
  if (limit > 0 && !run && !isPaid) {
    if (!(await deps.store.reserveDailyUsage(userId, usageDate, limit))) {
      return upgradeRequired(
        "deep_dive_daily_limit",
        `You can get ${limit === 1 ? "one new Deep Dive" : `${limit} new Deep Dives`} a day. ` +
          "Please try again tomorrow.",
      );
    }
    usageReserved = true;
  }
  const release = async () => {
    if (usageReserved) await deps.store.releaseDailyUsage(userId, usageDate);
  };

  let job: JobRecord | undefined;
  try {
    job = await createJobFor(deps, purchaseId, {
      id: crypto.randomUUID(),
      type: "deep_dive",
      userId,
      ticker,
      period,
      createdAt: nowIso,
      followsJobId: run?.id,
      names,
    });
  } catch (err) {
    await release();
    throw err;
  }
  if (!job) {
    // An overlapping request created the job first: give back that one.
    await release();
    return await input.late();
  }
  if (job.followsJobId) {
    await release();
    return await followRun(deps, { userId, ticker, job, requestId, route });
  }

  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const ownPlace = isPaid &&
    await deps.store.countFailed(userId, ticker, names, since) < PAID_TRIES_A_DAY;
  const result = await dispatchJob(deps, job, null, ownPlace);
  if (result !== "started") {
    await release();
    const message = result === "cap_reached" ? MSG_CAP : "Job could not be queued.";
    const failed = await deps.store.markJobFailed(job.id, stamp(deps), message);
    await deps.effects.audit("job.failed", {
      request_id: requestId,
      route,
      job_id: job.id,
      status: "failed",
      error_message: message,
    }, userId);
    // People who joined this run in the meantime wait for nothing.
    deps.background(settleFollowers(deps, job.id, requestId));
    const answer = failed && await statusResponse(deps, failed);
    return json({
      error: "queue_unavailable",
      error_message: answer?.error_message ?? message,
      job: answer,
    }, 503);
  }

  await deps.effects.audit("job.queued", {
    request_id: requestId,
    route,
    job_id: job.id,
    ticker,
    period,
    status: "queued",
  }, userId);
  logInfo("Job queued", { user_id: userId, job_id: job.id });
  const fresh = (await deps.store.getJob(job.id)) ?? job;
  return json(buildJobStatusResponse(fresh), 202);
}

// The user's open Deep Dive for the ticker and period, after the poll-time check, as a 202; undefined when there is none.
async function openJobResponse(
  deps: JobsDeps,
  userId: string,
  ticker: string,
  // The names it can have been asked for by; undefined is the newest one.
  names: Array<string | undefined>,
): Promise<Response | undefined> {
  for (const name of names) {
    const open = await deps.store.findOpenJob(userId, ticker, name);
    if (!open) continue;
    const swept = await pollJob(deps, open);
    if (swept.status !== "queued" && swept.status !== "running") continue;
    logInfo("Open job returned", { user_id: userId, job_id: swept.id });
    return json(buildJobStatusResponse(swept), 202);
  }
  return undefined;
}

// Whether what the user paid for is still the newest there is, when no period was asked for. Only a newer filing ends
// that: not the reuse window running out and not a new report format. When a filing period is unknown,
// unknownCoverageReuseHours decides.
function isPaidStillCurrent(
  deps: JobsDeps,
  paid: PaidDeepDive,
  known: KnownPeriods,
  latestPeriod: string | undefined,
  reusable: ReportRecord | undefined,
  filedAt: string | undefined,
  now: Date,
): boolean {
  const periodOf = (fingerprint?: string) => {
    const period = fingerprint?.split("|")[2];
    return period && period !== UNKNOWN_PERIOD ? period : undefined;
  };
  const had = periodOf(paid.fingerprint);
  // The SEC's numbers name nothing newer. A newer report can be out and give no period of its own (FedEx, after it moved
  // its fiscal year).
  if (had && !known.stale && had === known.newest && had === latestPeriod) return true;
  if (isBefore(paid.job.completedAt ?? paid.job.createdAt, filedAt)) return false;
  const newest = latestPeriod || periodOf(reusable?.fingerprint);
  if (had && newest) return had === newest;
  const since = Date.parse(paid.job.completedAt ?? paid.job.createdAt);
  return now.getTime() - since < deps.config.unknownCoverageReuseHours * 3_600_000;
}

function paymentRequired(ticker: string, period: string | undefined, product: ProductId): Response {
  const what = period ? `${ticker} ${periodName(period)}` : ticker;
  return apiError(402, "payment_required", `The ${what} Deep Dive has not been paid for yet.`, {
    product,
  });
}

// Undefined when an overlapping request was first. A paid job that fails later gives its payment back by itself
// (PurchaseStore.findUnused).
function createJobFor(
  deps: JobsDeps,
  purchaseId: string | undefined,
  input: Parameters<JobsStore["createJob"]>[0],
): Promise<JobRecord | undefined> {
  return purchaseId ? deps.sales.purchases.createPaidJob(purchaseId, input) : deps.store.createJob(input);
}

function queueUnavailable(): Response {
  return json({ error: "queue_unavailable", error_message: "Job could not be queued." }, 503);
}

async function reuseReport(
  deps: JobsDeps,
  input: {
    userId: string;
    ticker: string;
    period?: string;
    names: Array<string | undefined>;
    late: () => Promise<Response>;
    reusable: ReportRecord;
    // The company has filed a newer report since this one was made.
    outdated: boolean;
    nowIso: string;
    requestId: string;
    route: string;
    purchaseId?: string;
  },
): Promise<Response> {
  const { userId, ticker, period, reusable, nowIso } = input;
  const reuseJob = await createJobFor(deps, input.purchaseId, {
    id: crypto.randomUUID(),
    type: "deep_dive",
    userId,
    ticker,
    period,
    createdAt: nowIso,
  });
  if (!reuseJob) return await input.late();
  try {
    const result = await attachReportCopy(deps, reuseJob, reusable, {
      requestId: input.requestId,
      route: input.route,
      auditEvent: "job.reused",
      outdated: input.outdated,
    });
    if (result.kind === "artifact_missing") {
      await deps.store.markJobFailed(reuseJob.id, stamp(deps), "Reusable report artifact missing.");
      return apiError(404, "report_not_found", "The file of this Deep Dive is missing.");
    }
    if (result.kind === "lost") {
      await deps.store.markJobFailed(reuseJob.id, stamp(deps), "Failed to attach reusable report.");
      return apiError(500, "internal_error", "Thesis could not open this Deep Dive. Try again.");
    }
    logInfo("Deep dive report reused", {
      user_id: userId,
      job_id: result.job.id,
      report_id: result.reportId,
    });
    return json(buildJobStatusResponse(result.job), 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Reusable report handling failed";
    await deps.store.markJobFailed(reuseJob.id, stamp(deps), message);
    logError("Reuse failed", { job_id: reuseJob.id });
    return apiError(500, "internal_error", "Thesis could not open this Deep Dive. Try again.");
  }
}

// The job waits on another customer's open run instead of starting its own.
async function followRun(
  deps: JobsDeps,
  input: { userId: string; ticker: string; job: JobRecord; requestId: string; route: string },
): Promise<Response> {
  const { userId, ticker, job } = input;
  await deps.effects.audit("job.following", {
    request_id: input.requestId,
    route: input.route,
    job_id: job.id,
    follows_job_id: job.followsJobId,
    ticker,
    status: "queued",
  }, userId);
  logInfo("Job follows an open run", { user_id: userId, job_id: job.id, follows_job_id: job.followsJobId });
  // The run may have finished between the lookup and the insert.
  const current = await pollJob(deps, job);
  return json(await statusResponse(deps, current), current.status === "complete" ? 200 : 202);
}

// A failed job somebody paid for says that the payment is not lost.
async function statusResponse(deps: JobsDeps, job: JobRecord): Promise<JobStatusResponse> {
  const answer = buildJobStatusResponse(job);
  if (job.status !== "failed" || /your payment stays valid/i.test(job.errorMessage ?? "")) return answer;
  if (!(await deps.sales.purchases.isPaidJob(job.id))) return answer;
  return { ...answer, error_message: [job.errorMessage, MSG_STILL_PAID].filter(Boolean).join(" ") };
}

// GET /jobs/:id. Someone else's job is a 404, as before.
export async function getDeepDiveJob(deps: JobsDeps, input: { userId: string; jobId: string }) {
  const job = await deps.store.getJob(input.jobId);
  if (!job || job.userId !== input.userId) return apiError(404, "job_not_found", "Job not found.");
  const swept = await pollJob(deps, job);
  return json(await statusResponse(deps, swept), 200);
}

// POST /internal/jobs/:id/claim
export async function claimJob(
  deps: JobsDeps,
  input: { jobId: string; runUrl?: string; requestId: string },
): Promise<Response> {
  const runUrl =
    typeof input.runUrl === "string" && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/
        .test(input.runUrl)
      ? input.runUrl
      : undefined;
  const running = await deps.store.claimJob(input.jobId, stamp(deps), runUrl);
  if (!running) return apiError(409, "job_not_claimable", "Job is not queued or does not exist.");
  const analysisRequest: AnalysisRequest = {
    request_id: crypto.randomUUID(),
    type: running.type,
    ticker: running.ticker,
    period: running.period,
    user_id: running.userId,
    job_id: running.id,
    requested_at: stamp(deps),
  };
  await deps.effects.audit("job.running", {
    request_id: input.requestId,
    route: "/internal/jobs/:id/claim",
    job_id: running.id,
    status: "running",
  }, running.userId);
  return json({ job: buildJobStatusResponse(running), analysis_request: analysisRequest }, 200);
}

// POST /internal/jobs/:id/complete
export async function completeJob(
  deps: JobsDeps,
  input: {
    jobId: string;
    body: { report?: unknown; llm_usage?: unknown; test_data?: unknown } | null;
    requestId: string;
  },
): Promise<Response> {
  const route = "/internal/jobs/:id/complete";
  const { jobId } = input;
  if (!input.body?.report) {
    return apiError(422, "validation_failed", "A valid report payload with matching job_id is required.");
  }
  let report: AnalysisReport;
  try {
    report = assertIncomingAnalysisReport(input.body.report);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown report validation error";
    return apiError(422, "validation_failed", "Report failed schema validation before storage.", {
      validation_errors: message.split("; ").filter((e) => e.length > 0),
    });
  }
  report = await deps.effects.enrichIssuer(report);
  if (report.job_id !== jobId) {
    return apiError(422, "validation_failed", "A valid report payload with matching job_id is required.");
  }

  // Retries are safe: a runner whose first complete call succeeded but lost the answer sends the same report
  // again. That gets the same 200, and nothing already stored is rewritten or deleted.
  const job = await deps.store.getJob(jobId);
  if (!job) return apiError(404, "job_not_found", "Job was not found for completion.");
  if (job.status === "complete") {
    return job.reportId === report.report_id
      ? json({ status: "ok", report_id: report.report_id }, 200)
      : apiError(404, "job_not_found", "Job was not found for completion.");
  }
  if (job.status !== "queued" && job.status !== "running") {
    return apiError(404, "job_not_found", "Job was not found for completion.");
  }
  // Made-up test data belongs to no period.
  const testData = input.body.test_data === true;
  const priced = deps.sales.priced(job.ticker ?? "");
  const refusal = !testData
    ? reasonToRefuse(job, report, priced)
    : priced
    ? "This Deep Dive was made from test data. Your payment stays valid: you can use it again."
    : undefined;
  if (refusal) {
    await failJob(deps, { jobId, errorMessage: refusal, requestId: input.requestId });
    return apiError(422, "validation_failed", refusal);
  }
  // On a period the company has reported past: it changes nothing around it (DECISIONS D21).
  const isCurrent = !(reportIsOlder(report) || (testData && job.period));

  const existingReport = await deps.store.getReport(report.report_id);
  if (existingReport && existingReport.jobId !== jobId) {
    return apiError(422, "validation_failed", "report_id is already used by another job.");
  }

  // Only what this attempt created is cleaned up on error.
  let createdArtifactKey: string | undefined;
  let createdReport = false;
  let prior: ReportRecord | undefined;
  let completed: JobRecord | undefined;
  try {
    prior = isCurrent ? await deps.effects.findPrior(report) : undefined;
    if (!existingReport) {
      // One report per company per filing (Razvan, 2026-11-24): every customer gets the same report until the
      // next filing changes the fingerprint. The period is the one the runner actually analysed (the fact pack's
      // latest_filing.period_label, else historical_context.latest_period), so a filing that lands mid-run
      // cannot relabel an older analysis. Only when the report has none does ticker_coverage (what POST /jobs
      // reads) fill in.
      // A report on made-up test data (the runner's fixture mode) gets no fingerprint: nobody else is ever given it.
      const shared = report.type === "deep_dive" && !testData;
      const fingerprint = shared && report.ticker
        ? deepDiveFingerprint({
          ticker: report.ticker,
          schemaVersion: report.schema_version,
          latestPeriod: analysedPeriod(report) ||
            await deps.store.getCoverageLatestPeriod(report.ticker.trim().toUpperCase()),
        })
        : undefined;
      // Known period: reusable until the next filing (a new fingerprint), capped at precomputeFreshnessHours, for
      // user runs and precomputes alike. Unknown period: a filing could land unseen, so only the short window.
      const hours = fingerprint?.endsWith(`|${UNKNOWN_PERIOD}`)
        ? deps.config.reuseFreshnessHours
        : deps.config.precomputeFreshnessHours;
      const freshnessExpiresAt = fingerprint ? addHours(stamp(deps), hours) : undefined;
      const llmUsage = input.body.llm_usage && typeof input.body.llm_usage === "object"
        ? input.body.llm_usage as Record<string, unknown>
        : undefined;
      createdArtifactKey = await deps.artifacts.writeReport(report);
      await deps.store.createReport({
        id: report.report_id,
        jobId: report.job_id,
        type: report.type,
        ticker: report.ticker,
        schemaVersion: report.schema_version,
        artifactKey: createdArtifactKey,
        fingerprint,
        freshnessExpiresAt,
        createdAt: report.generated_at,
        isCurrent,
        llmUsage,
      });
      createdReport = true;
    }
    completed = await deps.store.markJobComplete(jobId, stamp(deps), report.report_id);
    if (!completed) {
      // The sweeper failed the job in the meantime. Keep its state; drop what this attempt stored.
      if (createdReport) await cleanupStoredReport(deps, report.report_id, createdArtifactKey);
      else if (createdArtifactKey) await deps.artifacts.deleteReport(createdArtifactKey).catch(() => {});
      return apiError(404, "job_not_found", "Job was not found for completion.");
    }
  } catch (err) {
    if (createdReport) await cleanupStoredReport(deps, report.report_id, createdArtifactKey);
    else if (createdArtifactKey) await deps.artifacts.deleteReport(createdArtifactKey).catch(() => {});
    const message = err instanceof Error ? err.message : "Report completion failed";
    const at = stamp(deps);
    const failed = (await deps.store.failIfStatus(jobId, "running", at, message)) ??
      (await deps.store.failIfStatus(jobId, "queued", at, message));
    logError("Job completion failed", { job_id: jobId });
    return failed
      ? apiError(500, "internal_error", "Product API failed to finalize the report.")
      : apiError(404, "job_not_found", "Job was not found for completion.");
  }

  // The report is stored and the job is complete. A side-effect error is logged; it must not undo that.
  try {
    await deps.effects.audit("job.complete", {
      request_id: input.requestId,
      route,
      job_id: completed.id,
      report_id: report.report_id,
      status: "complete",
    }, completed.userId);
    if (isCurrent) {
      await deps.effects.apply({
        report,
        userId: completed.userId,
        requestId: input.requestId,
        route,
        includeMonitorSnapshot: true,
      });
    }
  } catch {
    logError("Completion side effects failed", { job_id: jobId, report_id: report.report_id });
  }

  // After the response so the runner is not held by delivery; never throws.
  if (isCurrent) deps.background(deps.effects.filingAlerts(report, prior));
  deps.background(settleFollowers(deps, jobId, input.requestId));
  logInfo("Job complete", { job_id: jobId, report_id: report.report_id });
  return json({ status: "ok", report_id: report.report_id }, 200);
}

// POST /internal/jobs/:id/fail
export async function failJob(
  deps: JobsDeps,
  input: { jobId: string; errorMessage: unknown; requestId: string },
): Promise<Response> {
  const raw = typeof input.errorMessage === "string" ? input.errorMessage.trim() : "";
  const errorMessage = (raw || "Dexter worker reported a failure.").slice(0, 2000);
  const at = stamp(deps);
  // Only an open job can fail. A late fail call must not overwrite a report that was already stored.
  const failed = (await deps.store.failIfStatus(input.jobId, "running", at, errorMessage)) ??
    (await deps.store.failIfStatus(input.jobId, "queued", at, errorMessage));
  if (!failed) {
    const existing = await deps.store.getJob(input.jobId);
    if (!existing) return apiError(404, "job_not_found", "Job was not found for failure update.");
    return json({ status: "ok" }, 200);
  }
  await deps.effects.audit("job.failed", {
    request_id: input.requestId,
    route: "/internal/jobs/:id/fail",
    job_id: failed.id,
    status: "failed",
    error_message: errorMessage,
  }, failed.userId);
  deps.background(settleFollowers(deps, failed.id, input.requestId));
  logInfo("Job failed by runner", { job_id: failed.id });
  return json({ status: "ok" }, 200);
}
