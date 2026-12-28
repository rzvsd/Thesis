// In-memory fakes for the jobs tests. Behavior mirrors the SQL in ../store.ts.
import type { ArtifactStore } from "../artifacts.ts";
import { toArtifactKey } from "../artifacts.ts";
import type { Purchase, PurchaseStore, SameDeepDive } from "../../billing/deep_dive_sales.ts";
import { periodOfFingerprint } from "../../reports/period.ts";
import type { Runner, RunState } from "../dispatch.ts";
import type { CompletionEffects, JobsDeps } from "../service.ts";
import type { JobsStore, NewJob, ReusableQuery } from "../store.ts";
import { GIVEN_BACK } from "../store.ts";
import { MSG_NOT_STARTED } from "../sweeper.ts";
import type { AnalysisReport, JobRecord, ReportRecord } from "../types.ts";

export class FakeStore implements JobsStore {
  jobs = new Map<string, JobRecord>();
  reports = new Map<string, ReportRecord>();
  dispatches = new Map<string, number>();
  usage = new Map<string, number>();
  tiers = new Map<string, "FREE" | "PRO">();
  tickers = new Set(["AAPL", "MSFT", "FAIL", "BRK.B"]);
  coverage = new Map<string, string>();

  heldPeriods(userId: string, ticker: string): string[] {
    return [...this.jobs.values()]
      .filter((j) => j.userId === userId && j.ticker === ticker && j.status === "complete")
      .flatMap((j) => periodOfFingerprint(this.reports.get(j.reportId ?? "")?.fingerprint) ?? []);
  }
  getJob(id: string) {
    const j = this.jobs.get(id);
    return Promise.resolve(j ? { ...j } : undefined);
  }
  findOpenJob(userId: string, ticker: string, period?: string) {
    const open = [...this.jobs.values()]
      .filter((j) =>
        j.userId === userId && j.ticker === ticker && (j.status === "queued" || j.status === "running") &&
        j.period === period
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return Promise.resolve(open[0] ? { ...open[0] } : undefined);
  }
  createJob({ names, ...input }: NewJob) {
    const open = [...this.jobs.values()].filter((j) =>
      j.ticker === input.ticker && names?.includes(j.period) &&
      (j.status === "queued" || j.status === "running")
    );
    if (open.some((j) => j.userId && j.userId === input.userId)) return Promise.resolve(undefined);
    const run = open.find((j) => !j.followsJobId);
    if (run) input = { ...input, followsJobId: run.id };
    const clash = input.type === "deep_dive" && input.userId &&
      [...this.jobs.values()].some((j) =>
        j.type === "deep_dive" && j.userId === input.userId && j.ticker === input.ticker &&
        j.period === input.period &&
        (j.status === "queued" || j.status === "running")
      );
    if (clash) return Promise.resolve(undefined);
    const job: JobRecord = { ...input, status: "queued", attempts: 0 };
    this.jobs.set(job.id, job);
    return Promise.resolve({ ...job });
  }
  findOpenRunForTicker(ticker: string, excludeUserId: string, period?: string) {
    const open = [...this.jobs.values()]
      .filter((j) =>
        j.type === "deep_dive" && j.ticker === ticker && (j.status === "queued" || j.status === "running") &&
        !j.followsJobId && j.userId !== excludeUserId && j.period === period
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return Promise.resolve(open[0] ? { ...open[0] } : undefined);
  }
  findLastJudgedRun(ticker: string, periods: Array<string | undefined>, refusalOpening: string) {
    const found = [...this.jobs.values()]
      .filter((j) =>
        j.type === "deep_dive" && j.ticker === ticker && !j.followsJobId && periods.includes(j.period) &&
        (j.status === "complete" || (j.status === "failed" && j.errorMessage?.startsWith(refusalOpening)))
      )
      .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))[0];
    return Promise.resolve(found ? { ...found } : undefined);
  }
  countFailed(userId: string, ticker: string, periods: Array<string | undefined>, sinceIso: string) {
    return Promise.resolve(
      [...this.jobs.values()].filter((j) =>
        j.userId === userId && j.ticker === ticker && j.status === "failed" && periods.includes(j.period) &&
        Date.parse(j.completedAt!) >= Date.parse(sinceIso)
      ).length,
    );
  }
  listOpenFollowers(jobId: string) {
    return Promise.resolve(
      [...this.jobs.values()].filter((j) => j.followsJobId === jobId && j.status === "queued").map((j) => ({
        ...j,
      })),
    );
  }
  private update(id: string, ok: (j: JobRecord) => boolean, patch: (j: JobRecord) => Partial<JobRecord>) {
    const j = this.jobs.get(id);
    if (!j || !ok(j)) return Promise.resolve(undefined);
    Object.assign(j, patch(j));
    return Promise.resolve({ ...j });
  }
  markDispatched(id: string, atIso: string, previous?: string | null) {
    return this.update(
      id,
      (j) => j.status === "queued" && (previous === undefined || (j.dispatchedAt ?? null) === previous),
      (j) => ({ attempts: j.attempts + 1, dispatchedAt: atIso }),
    );
  }
  claimJob(id: string, startedAt: string, runUrl?: string) {
    return this.update(id, (j) => j.status === "queued", (j) => ({
      status: "running",
      startedAt: j.startedAt ?? startedAt,
      errorMessage: undefined,
      runUrl: runUrl ?? j.runUrl,
    }));
  }
  markJobFailed(id: string, at: string, errorMessage: string) {
    return this.update(id, () => true, (j) => ({
      status: "failed",
      startedAt: j.startedAt ?? at,
      completedAt: at,
      errorMessage,
    }));
  }
  failIfStatus(id: string, status: "queued" | "running", at: string, errorMessage: string) {
    return this.update(id, (j) => j.status === status, (j) => ({
      status: "failed",
      startedAt: j.startedAt ?? at,
      completedAt: at,
      errorMessage,
    }));
  }
  markJobComplete(id: string, at: string, reportId: string) {
    return this.update(id, (j) => j.status === "queued" || j.status === "running", (j) => ({
      status: "complete",
      startedAt: j.startedAt ?? at,
      completedAt: at,
      errorMessage: undefined,
      reportId,
    }));
  }
  async markChecked(id: string, atIso: string) {
    await this.update(id, () => true, () => ({ checkedAt: atIso }));
  }
  reserveDispatch(day: string, cap: number) {
    const n = this.dispatches.get(day) ?? 0;
    const unused = [...this.jobs.values()]
      .filter((j) =>
        j.status === "failed" && j.errorMessage === MSG_NOT_STARTED && j.dispatchedAt?.startsWith(day)
      )
      .reduce((sum, j) => sum + j.attempts, 0);
    if (n >= cap + Math.min(unused, cap * GIVEN_BACK)) return Promise.resolve(false);
    this.dispatches.set(day, n + 1);
    return Promise.resolve(true);
  }
  releaseDispatch(day: string) {
    this.dispatches.set(day, Math.max(0, (this.dispatches.get(day) ?? 0) - 1));
    return Promise.resolve();
  }
  reserveDailyUsage(userId: string, day: string, limit: number) {
    const k = `${userId}|${day}`;
    const n = this.usage.get(k) ?? 0;
    if (n >= limit) return Promise.resolve(false);
    this.usage.set(k, n + 1);
    return Promise.resolve(true);
  }
  releaseDailyUsage(userId: string, day: string) {
    const k = `${userId}|${day}`;
    this.usage.set(k, Math.max(0, (this.usage.get(k) ?? 0) - 1));
    return Promise.resolve();
  }
  getSubscriptionTier(userId: string) {
    return Promise.resolve(this.tiers.get(userId) ?? "FREE");
  }
  isSupportedTicker(symbol: string) {
    return Promise.resolve(this.tickers.has(symbol));
  }
  getCoverageLatestPeriod(ticker: string) {
    return Promise.resolve(this.coverage.get(ticker));
  }
  createReport(input: ReportRecord) {
    this.reports.set(input.id, { ...input });
    return Promise.resolve({ ...input });
  }
  deleteReport(id: string) {
    this.reports.delete(id);
    return Promise.resolve();
  }
  getReport(id: string) {
    return Promise.resolve(this.reports.get(id));
  }
  findReusableDeepDiveReport(input: ReusableQuery) {
    const found =
      [...this.reports.values()].filter((r) =>
        r.type === "deep_dive" && r.ticker === input.ticker &&
        (r.fingerprint === input.fingerprint ||
          (!!input.anyPeriod && (r.fingerprint ?? "").startsWith(input.anyPeriod.prefix) &&
            (r.freshnessExpiresAt ?? "") > input.anyPeriod.freshAfterIso)) &&
        (input.askedPeriod || (r.isCurrent && (r.freshnessExpiresAt ?? "") > input.nowIso)) &&
        [...this.jobs.values()].some((j) => j.reportId === r.id && j.status === "complete")
      ).sort((a, b) =>
        (b.freshnessExpiresAt ?? "").localeCompare(a.freshnessExpiresAt ?? "") ||
        b.createdAt.localeCompare(a.createdAt)
      )[0];
    return Promise.resolve(found);
  }
  findLatestComparableDeepDiveReport(input: { ticker: string; schemaMajor: number; sinceIso: string }) {
    const found = [...this.reports.values()]
      .filter((r) =>
        r.ticker === input.ticker && r.isCurrent &&
        r.schemaVersion.split(".")[0] === String(input.schemaMajor) &&
        r.createdAt >= input.sinceIso
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return Promise.resolve(found);
  }
}

export class FakePurchases implements PurchaseStore {
  rows: Array<Purchase & { jobId?: string }> = [];
  constructor(private store: FakeStore) {}
  private unused(p: { jobId?: string }) {
    const job = p.jobId ? this.store.jobs.get(p.jobId) : undefined;
    return !job || job.status === "failed";
  }
  save(purchase: Purchase, same?: SameDeepDive) {
    const known = this.rows.find((p) => p.tokenHash === purchase.tokenHash);
    if (known) {
      return Promise.resolve(known.userId === purchase.userId ? "known" as const : "other_user" as const);
    }
    const waits = this.rows.some((p) =>
      p.userId === purchase.userId && p.ticker === purchase.ticker && same?.names.includes(p.period) &&
      this.store.jobs.get(p.jobId ?? "")?.status !== "complete"
    );
    if (waits) return Promise.resolve("already_paid" as const);
    this.rows.push({ ...purchase });
    return Promise.resolve("saved" as const);
  }
  holder(tokenHash: string) {
    return Promise.resolve(this.rows.find((p) => p.tokenHash === tokenHash)?.userId);
  }
  hasAny(userId: string, ticker: string) {
    return Promise.resolve(this.rows.some((p) => p.userId === userId && p.ticker === ticker));
  }
  isPaidJob(jobId: string) {
    return Promise.resolve(this.rows.some((p) => p.jobId === jobId));
  }
  findUnused(userId: string, ticker: string, period?: string) {
    const mine = this.rows.filter((p) => p.userId === userId && p.ticker === ticker && this.unused(p));
    return Promise.resolve(mine.find((p) => p.period === period)?.id);
  }
  async createPaidJob(purchaseId: string, input: NewJob) {
    const row = this.rows.find((p) =>
      p.id === purchaseId && p.userId === input.userId && this.unused(p) &&
      (!p.period || p.period === input.period)
    );
    const job = row && await this.store.createJob(input);
    if (job) row.jobId = job.id;
    return job;
  }
  findPaidJob(userId: string, ticker: string, period?: string) {
    const on = (jobId?: string) =>
      this.store.reports.get(this.store.jobs.get(jobId ?? "")?.reportId ?? "")?.fingerprint?.split("|")[2];
    const job = this.rows.filter((p) => p.userId === userId && p.ticker === ticker && p.jobId)
      .filter((p) => p.period === period || (!p.period && on(p.jobId) === period))
      .map((p) => this.store.jobs.get(p.jobId!)).filter((j) => j?.status === "complete")
      .sort((a, b) => b!.createdAt.localeCompare(a!.createdAt))[0];
    // Made again after a correction.
    const again = job && on(job.id) &&
      [...this.store.jobs.values()].find((j) =>
        j.userId === userId && j.ticker === ticker && j.status === "complete" &&
        j.createdAt > job.createdAt &&
        on(j.id) === on(job.id) && !this.rows.some((p) => p.jobId === j.id)
      );
    if (again) {
      return Promise.resolve({
        job: { ...again },
        fingerprint: this.store.reports.get(again.reportId ?? "")?.fingerprint,
      });
    }
    return Promise.resolve(
      job && { job: { ...job }, fingerprint: this.store.reports.get(job.reportId ?? "")?.fingerprint },
    );
  }
  paidBy(): Promise<{ period?: string; reportId?: string }> {
    return Promise.reject(new Error("not used here"));
  }
  restore(orderId: string, ticker: string, userId: string) {
    const row = this.rows.find((p) => p.orderId === orderId && p.ticker === ticker && !p.isTest);
    if (!row) return Promise.resolve("not_found" as const);
    if (row.userId === userId) return Promise.resolve("mine" as const);
    row.userId = userId;
    const job = row.jobId ? this.store.jobs.get(row.jobId) : undefined;
    if (job && job.status !== "failed") job.userId = userId;
    return Promise.resolve("moved" as const);
  }
}

export class FakeRunner implements Runner {
  dispatched: string[] = [];
  fail = false;
  state: RunState = "active";
  dispatch(jobId: string) {
    if (this.fail) return Promise.reject(new Error("down"));
    this.dispatched.push(jobId);
    return Promise.resolve();
  }
  runState(_runUrl: string) {
    return Promise.resolve(this.state);
  }
}

export class FakeArtifacts implements ArtifactStore {
  objects = new Map<string, AnalysisReport>();
  writeReport(report: AnalysisReport) {
    const key = toArtifactKey(report);
    this.objects.set(key, structuredClone(report));
    return Promise.resolve(key);
  }
  readReport(key: string) {
    const r = this.objects.get(key);
    return Promise.resolve(r ? structuredClone(r) : undefined);
  }
  deleteReport(key: string) {
    this.objects.delete(key);
    return Promise.resolve();
  }
}

export class FakeEffects implements CompletionEffects {
  audits: string[] = [];
  applied: Array<{ reportId: string; includeMonitorSnapshot: boolean }> = [];
  alerts = 0;
  enrichIssuer(report: AnalysisReport) {
    return Promise.resolve(report);
  }
  audit(eventType: string) {
    this.audits.push(eventType);
    return Promise.resolve();
  }
  apply(input: { report: AnalysisReport; includeMonitorSnapshot: boolean }) {
    this.applied.push({
      reportId: input.report.report_id,
      includeMonitorSnapshot: input.includeMonitorSnapshot,
    });
    return Promise.resolve();
  }
  findPrior(_report: AnalysisReport) {
    return Promise.resolve(undefined);
  }
  filingAlerts() {
    this.alerts++;
    return Promise.resolve();
  }
}

export function fakeDeps(overrides: Partial<JobsDeps> = {}) {
  const store = new FakeStore();
  const runner = new FakeRunner();
  const artifacts = new FakeArtifacts();
  const effects = new FakeEffects();
  const clock = { now: new Date("2026-11-25T12:00:00Z") };
  const pending: Promise<unknown>[] = [];
  const deps: JobsDeps = {
    store,
    runner,
    artifacts,
    effects,
    dailyCap: 15,
    now: () => clock.now,
    config: {
      dailyCap: 15,
      reuseFreshnessHours: 24,
      precomputeFreshnessHours: 4380,
      unknownCoverageReuseHours: 2160,
      subscriptionTimezone: "America/New_York",
      buildTickers: ["*"],
    },
    background: (p) => pending.push(p),
    newestReportFiledAt: () => Promise.resolve(undefined),
    periods: () => Promise.resolve({ has: () => true, stale: false }),
    numbersBehind: () => Promise.resolve(false),
    sales: {
      priced: () => false,
      purchases: new FakePurchases(store),
      updatePrices: () => false,
      held: (userId, ticker) => Promise.resolve(store.heldPeriods(userId, ticker)),
    },
    ...overrides,
  };
  return { deps, store, runner, artifacts, effects, clock, pending };
}

// A pack that passed the number check (DECISIONS D22), as a Deep Dive that somebody pays for must have.
export function checkedPack(latest_filing: { form: string; period_label: string } | null = null) {
  const row = { fiscal_year: 2025, period_end: "2025-12-31", revenue: 100, net_income: 10 };
  const [year, part] = (latest_filing?.period_label ?? "2025-FY").split("-");
  const own = { ...row, fiscal_year: Number(year), period_end: `${year}-12-31` };
  const figures = [...new Set(["2025-FY", `${year}-${part}`])].flatMap((period) =>
    ["revenue", "net_income"].map((field) => ({ period, field, status: "same" }))
  );
  return {
    version: 1,
    annual: part === "FY" && year !== "2025" ? [row, own] : [row],
    ...(part === "FY"
      ? {}
      : { quarters: [{ ...own, label: `${year}-${part}`, fiscal_quarter: Number(part[1]) }] }),
    latest_filing,
    customers: { status: "unknown" },
    check: {
      version: 1,
      checked_at: "2026-11-25T12:00:00Z",
      done: true,
      reports: [],
      figures,
      counts: { shown: 2, checked: 2, worked_out: 0, left_out: 0 },
    },
  };
}
