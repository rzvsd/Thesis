// SQL for jobs, reports and Deep Dive limits. Queries copied from apps/product-api/src/store.ts
// (PostgresStore), plus the dispatch columns from migration 20261125080500_m2_jobs.sql.
import type { Sql } from "../../_shared/db.ts";
import { MSG_NOT_STARTED } from "./sweeper.ts";
import type { JobRecord, JobType, ReportRecord } from "./types.ts";

export interface NewJob {
  id: string;
  type: JobType;
  userId?: string;
  ticker?: string;
  createdAt: string;
  followsJobId?: string;
  period?: string;
  // The names this Deep Dive can be asked for by (undefined: the newest one). With them the job follows an open run of
  // somebody else when there is one, and people who ask at the same moment wait for each other: one run, not eight.
  names?: Array<string | undefined>;
}

export interface JobsStore {
  getJob(id: string): Promise<JobRecord | undefined>;
  // The open job on exactly this period; period undefined = the job that asked for the newest one.
  findOpenJob(userId: string, ticker: string, period?: string): Promise<JobRecord | undefined>;
  // Returns undefined when the user already has an open Deep Dive for the ticker and period (unique index
  // jobs_one_open_deep_dive_period, or one of `names`), so two overlapping requests cannot both create a job.
  createJob(input: NewJob): Promise<JobRecord | undefined>;
  // The oldest open Deep Dive run for the ticker and period that a new request can follow: not a follower itself and
  // not the given user's own job.
  findOpenRunForTicker(
    ticker: string,
    excludeUserId: string,
    period?: string,
  ): Promise<JobRecord | undefined>;
  // The newest finished run for the ticker and one of these periods (undefined: asked for as the newest one) that says
  // something about its numbers: a Deep Dive that was delivered, or one that failed with a message that starts like this.
  findLastJudgedRun(
    ticker: string,
    periods: Array<string | undefined>,
    refusalOpening: string,
  ): Promise<JobRecord | undefined>;
  // How many of the user's Deep Dives on the ticker and one of these periods failed since then.
  countFailed(
    userId: string,
    ticker: string,
    periods: Array<string | undefined>,
    sinceIso: string,
  ): Promise<number>;
  // Followers of a job that are still waiting.
  listOpenFollowers(jobId: string): Promise<JobRecord[]>;
  // Counts one more runner start for a still-queued job. When previousDispatchedAt is given, the update only
  // happens if nobody else re-dispatched in the meantime (two polls cannot both start a runner).
  markDispatched(
    id: string,
    atIso: string,
    previousDispatchedAt?: string | null,
  ): Promise<JobRecord | undefined>;
  // Atomic claim: only a queued job becomes running, so two runs cannot take one job.
  claimJob(id: string, startedAt: string, runUrl?: string): Promise<JobRecord | undefined>;
  // Fails the job whatever its status (old /internal/jobs/:id/fail behavior).
  markJobFailed(id: string, failedAt: string, errorMessage: string): Promise<JobRecord | undefined>;
  // Fails the job only if it still has the given status (sweeper; never overwrites a finished job).
  failIfStatus(
    id: string,
    status: "queued" | "running",
    failedAt: string,
    errorMessage: string,
  ): Promise<JobRecord | undefined>;
  markJobComplete(id: string, completedAt: string, reportId: string): Promise<JobRecord | undefined>;
  markChecked(id: string, atIso: string): Promise<void>;

  // Counts one start. The starts of that day that no runner picked up do not count, up to GIVEN_BACK times the cap.
  reserveDispatch(usageDate: string, cap: number): Promise<boolean>;
  releaseDispatch(usageDate: string): Promise<void>;
  reserveDailyUsage(userId: string, usageDate: string, limit: number): Promise<boolean>;
  releaseDailyUsage(userId: string, usageDate: string): Promise<void>;
  getSubscriptionTier(userId: string): Promise<"FREE" | "PRO">;
  isSupportedTicker(symbol: string): Promise<boolean>;
  getCoverageLatestPeriod(ticker: string): Promise<string | undefined>;

  createReport(input: ReportRecord): Promise<ReportRecord>;
  deleteReport(id: string): Promise<void>;
  getReport(id: string): Promise<ReportRecord | undefined>;
  findReusableDeepDiveReport(input: ReusableQuery): Promise<ReportRecord | undefined>;
  // The company's newest Deep Dive. One on an older period (is_current = false) never counts.
  findLatestComparableDeepDiveReport(
    input: { ticker: string; schemaMajor: number; sinceIso: string },
  ): Promise<ReportRecord | undefined>;
}

// A fresh report with this fingerprint. With anyPeriod (filing period unknown), also any fingerprint with that
// prefix whose freshness runs past freshAfterIso. Freshness, not created_at, because copies keep the source's
// freshness but get a new created_at. Matches rank by freshness for the same reason: a new copy of an older
// analysis must not outrank a newer report. Only reports that count as the newest (is_current).
// With askedPeriod the fingerprint alone decides: that period was asked for, and what was known then does not age.
export interface ReusableQuery {
  ticker: string;
  fingerprint: string;
  nowIso: string;
  anyPeriod?: { prefix: string; freshAfterIso: string };
  askedPeriod?: boolean;
}

// Escapes LIKE wildcards so a prefix matches literally.
export function likePrefix(prefix: string): string {
  return prefix.replace(/[\\%_]/g, (c) => `\\${c}`) + "%";
}

// A runner that is down must not use up the day for everybody (F-5). But a start costs a minute when the runner was only
// late, so there is an end to it: with the cap at 15, never more than 60 starts a day.
export const GIVEN_BACK = 3;

type Row = Record<string, unknown>;

// The second name is the index that the first one replaced (migration 20261226185520).
export const OPEN_JOB_CONSTRAINTS = ["jobs_one_open_deep_dive_period", "jobs_one_open_deep_dive"];

function iso(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (value instanceof Date) return value.toISOString();
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

export function mapJob(row: Row): JobRecord {
  return {
    id: String(row.id),
    type: String(row.type) as JobType,
    status: String(row.status) as JobRecord["status"],
    userId: row.user_id ? String(row.user_id) : undefined,
    ticker: row.ticker ? String(row.ticker) : undefined,
    reportId: row.report_id ? String(row.report_id) : undefined,
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    startedAt: iso(row.started_at),
    completedAt: iso(row.completed_at),
    errorMessage: row.error_message ? String(row.error_message) : undefined,
    attempts: Number(row.attempts ?? 0),
    dispatchedAt: iso(row.dispatched_at),
    runUrl: row.run_url ? String(row.run_url) : undefined,
    checkedAt: iso(row.checked_at),
    followsJobId: row.follows_job_id ? String(row.follows_job_id) : undefined,
    period: row.period ? String(row.period) : undefined,
  };
}

export function mapReport(row: Row): ReportRecord {
  return {
    id: String(row.id),
    jobId: String(row.job_id),
    type: String(row.type) as JobType,
    ticker: row.ticker ? String(row.ticker) : undefined,
    schemaVersion: String(row.schema_version),
    artifactKey: String(row.artifact_key),
    fingerprint: row.fingerprint ? String(row.fingerprint) : undefined,
    freshnessExpiresAt: iso(row.freshness_expires_at),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    isCurrent: row.is_current !== false,
    llmUsage: row.llm_usage && typeof row.llm_usage === "object"
      ? row.llm_usage as Record<string, unknown>
      : undefined,
  };
}

const one = (rows: Row[]) => rows[0];

// The user already has an open Deep Dive for this ticker and period.
export function isOpenJobClash(err: unknown): boolean {
  const e = err as { code?: string; constraint_name?: string };
  return e.code === "23505" && OPEN_JOB_CONSTRAINTS.includes(e.constraint_name ?? "");
}

async function insertJob(sql: Sql, input: NewJob, followsJobId = input.followsJobId): Promise<JobRecord> {
  const row = one(
    await sql`insert into jobs (id, type, status, user_id, ticker, created_at, follows_job_id, period)
      values (${input.id}, ${input.type}, 'queued', ${input.userId ?? null}, ${input.ticker ?? null},
              ${input.createdAt}, ${followsJobId ?? null}, ${input.period ?? null})
      returning *`,
  );
  return mapJob(row);
}

// Inside a transaction: look for an open run and create the job, while nobody else does the same for this company. The lock
// ends with the transaction, so it works through the transaction pooler too. Undefined: the user has an open one already.
export async function createJobIn(tx: Sql, input: NewJob): Promise<JobRecord | undefined> {
  if (!input.names) return await insertJob(tx, input);
  await tx`select pg_advisory_xact_lock(hashtextextended(${`deep_dive:${input.ticker}`}, 0))`;
  const named = input.names.filter((name) => name !== undefined);
  const open = await tx`select id, user_id, follows_job_id from jobs
      where type = 'deep_dive' and ticker = ${input.ticker ?? null} and status in ('queued', 'running')
        and (period = any(${named}::text[]) or (${named.length < input.names.length} and period is null))
      order by created_at asc`;
  if (open.some((job) => job.user_id !== null && String(job.user_id) === input.userId)) return undefined;
  const run = open.find((job) => job.follows_job_id === null);
  return await insertJob(tx, input, run && String(run.id));
}

export function postgresJobsStore(sql: Sql): JobsStore {
  return {
    async getJob(id) {
      const row = one(await sql`select * from jobs where id = ${id}`);
      return row ? mapJob(row) : undefined;
    },

    async findOpenJob(userId, ticker, period) {
      const row = one(
        await sql`select * from jobs
          where user_id = ${userId} and ticker = ${ticker} and type = 'deep_dive'
            and status in ('queued', 'running')
            and period is not distinct from ${period ?? null}
          order by created_at desc limit 1`,
      );
      return row ? mapJob(row) : undefined;
    },

    async createJob(input) {
      try {
        if (!input.names) return await insertJob(sql, input);
        return await sql.begin((tx) => createJobIn(tx as unknown as Sql, input)) as JobRecord | undefined;
      } catch (err) {
        if (isOpenJobClash(err)) return undefined;
        throw err;
      }
    },

    async findOpenRunForTicker(ticker, excludeUserId, period) {
      const row = one(
        await sql`select * from jobs
          where type = 'deep_dive' and ticker = ${ticker} and status in ('queued', 'running')
            and follows_job_id is null and user_id is distinct from ${excludeUserId}
            and period is not distinct from ${period ?? null}
          order by created_at asc limit 1`,
      );
      return row ? mapJob(row) : undefined;
    },

    async findLastJudgedRun(ticker, periods, refusalOpening) {
      const names = periods.filter((period) => period !== undefined);
      const row = one(
        await sql`select * from jobs
          where type = 'deep_dive' and ticker = ${ticker} and follows_job_id is null
            and (period = any(${names}::text[]) or (${names.length < periods.length} and period is null))
            and (status = 'complete'
              or (status = 'failed' and error_message like ${likePrefix(refusalOpening)}))
          order by completed_at desc nulls last limit 1`,
      );
      return row ? mapJob(row) : undefined;
    },

    async countFailed(userId, ticker, periods, sinceIso) {
      const names = periods.filter((period) => period !== undefined);
      const [row] = await sql`select count(*)::int as n from jobs
          where user_id = ${userId} and type = 'deep_dive' and ticker = ${ticker} and status = 'failed'
            and (period = any(${names}::text[]) or (${names.length < periods.length} and period is null))
            and completed_at >= ${sinceIso}`;
      return Number(row.n);
    },

    async listOpenFollowers(jobId) {
      const rows = await sql`select * from jobs where follows_job_id = ${jobId} and status = 'queued'
          order by created_at asc limit 500`;
      return rows.map(mapJob);
    },

    async markDispatched(id, atIso, previousDispatchedAt) {
      const guard = previousDispatchedAt === undefined;
      const row = one(
        await sql`update jobs set attempts = attempts + 1, dispatched_at = ${atIso}
          where id = ${id} and status = 'queued'
            and (${guard} or dispatched_at is not distinct from ${previousDispatchedAt ?? null}::timestamptz)
          returning *`,
      );
      return row ? mapJob(row) : undefined;
    },

    async claimJob(id, startedAt, runUrl) {
      const row = one(
        await sql`update jobs
           set status = 'running', started_at = coalesce(started_at, ${startedAt}), error_message = null,
               run_url = coalesce(${runUrl ?? null}, run_url)
         where id = ${id} and status = 'queued'
         returning *`,
      );
      return row ? mapJob(row) : undefined;
    },

    async markJobFailed(id, failedAt, errorMessage) {
      const row = one(
        await sql`update jobs
           set status = 'failed', started_at = coalesce(started_at, ${failedAt}), completed_at = ${failedAt},
               error_message = ${errorMessage}
         where id = ${id}
         returning *`,
      );
      return row ? mapJob(row) : undefined;
    },

    async failIfStatus(id, status, failedAt, errorMessage) {
      const row = one(
        await sql`update jobs
           set status = 'failed', started_at = coalesce(started_at, ${failedAt}), completed_at = ${failedAt},
               error_message = ${errorMessage}
         where id = ${id} and status = ${status}
         returning *`,
      );
      return row ? mapJob(row) : undefined;
    },

    async markJobComplete(id, completedAt, reportId) {
      const row = one(
        await sql`update jobs
           set status = 'complete', started_at = coalesce(started_at, ${completedAt}),
               completed_at = ${completedAt}, error_message = null, report_id = ${reportId}
         where id = ${id} and status in ('queued', 'running')
         returning *`,
      );
      return row ? mapJob(row) : undefined;
    },

    async markChecked(id, atIso) {
      await sql`update jobs set checked_at = ${atIso} where id = ${id}`;
    },

    async reserveDispatch(usageDate, cap) {
      // Paid ones took no place (dispatchJob), so they give none back.
      const [{ unused }] = await sql`select coalesce(sum(j.attempts), 0)::int as unused from jobs j
          where j.status = 'failed' and j.type = 'deep_dive' and j.error_message = ${MSG_NOT_STARTED}
            and j.dispatched_at >= ${usageDate}::date::timestamp at time zone 'utc'
            and j.dispatched_at < (${usageDate}::date + 1)::timestamp at time zone 'utc'
            and not exists (select 1 from deep_dive_purchases p where p.job_id = j.id)`;
      const rows = await sql`insert into deep_dive_dispatch_daily (usage_date, dispatch_count, updated_at)
          values (${usageDate}::date, 1, now())
          on conflict (usage_date) do update set
            dispatch_count = deep_dive_dispatch_daily.dispatch_count + 1, updated_at = now()
          where deep_dive_dispatch_daily.dispatch_count < ${cap + Math.min(Number(unused), cap * GIVEN_BACK)}
          returning dispatch_count`;
      return rows.length > 0;
    },

    async releaseDispatch(usageDate) {
      await sql`update deep_dive_dispatch_daily
          set dispatch_count = greatest(dispatch_count - 1, 0), updated_at = now()
          where usage_date = ${usageDate}::date`;
    },

    async reserveDailyUsage(userId, usageDate, limit) {
      const now = new Date().toISOString();
      const rows =
        await sql`insert into deep_dive_daily_usage (user_id, usage_date, request_count, created_at,
            updated_at)
          values (${userId}, ${usageDate}::date, 1, ${now}, ${now})
          on conflict (user_id, usage_date) do update set
            request_count = deep_dive_daily_usage.request_count + 1, updated_at = excluded.updated_at
          where deep_dive_daily_usage.request_count < ${limit}
          returning request_count`;
      return rows.length > 0;
    },

    async releaseDailyUsage(userId, usageDate) {
      await sql`update deep_dive_daily_usage
          set request_count = greatest(request_count - 1, 0), updated_at = now()
          where user_id = ${userId} and usage_date = ${usageDate}::date`;
    },

    // Read only: the subscriptions table belongs to M4. No row means FREE, as before.
    async getSubscriptionTier(userId) {
      const row = one(await sql`select tier from subscriptions where user_id = ${userId} limit 1`);
      return row && String(row.tier) === "PRO" ? "PRO" : "FREE";
    },

    async isSupportedTicker(symbol) {
      const rows = await sql`select 1 from ticker_registry
          where symbol = ${symbol} and is_supported = true and listing_status = 'active' limit 1`;
      return rows.length > 0;
    },

    async getCoverageLatestPeriod(ticker) {
      const row = one(await sql`select latest_period from ticker_coverage where ticker = ${ticker} limit 1`);
      return row?.latest_period ? String(row.latest_period) : undefined;
    },

    async createReport(input) {
      const row = one(
        await sql`insert into reports (id, job_id, type, ticker, schema_version, artifact_key, fingerprint,
              freshness_expires_at, created_at, is_current, llm_usage)
          values (${input.id}, ${input.jobId}, ${input.type}, ${input.ticker ?? null}, ${input.schemaVersion},
                  ${input.artifactKey}, ${input.fingerprint ?? null}, ${input.freshnessExpiresAt ?? null},
                  ${input.createdAt}, ${input.isCurrent},
                  ${input.llmUsage ? sql.json(input.llmUsage as never) : null})
          returning *`,
      );
      return mapReport(row);
    },

    async deleteReport(id) {
      await sql`delete from reports where id = ${id}`;
    },

    async getReport(id) {
      const row = one(await sql`select * from reports where id = ${id}`);
      return row ? mapReport(row) : undefined;
    },

    async findReusableDeepDiveReport(q) {
      const { ticker, nowIso } = q;
      const match = q.anyPeriod
        ? sql`(r.fingerprint = ${q.fingerprint} or (r.fingerprint like ${likePrefix(q.anyPeriod.prefix)}
            and r.freshness_expires_at > ${q.anyPeriod.freshAfterIso}::timestamptz))`
        : sql`r.fingerprint = ${q.fingerprint}`;
      const usable = q.askedPeriod
        ? sql`true`
        : sql`r.is_current and r.freshness_expires_at > ${nowIso}::timestamptz`;
      const row = one(
        await sql`select r.* from reports r
          where r.type = 'deep_dive' and r.ticker = ${ticker} and ${match} and ${usable}
            and exists (select 1 from jobs j where j.report_id = r.id and j.status = 'complete')
          order by r.freshness_expires_at desc nulls last, r.created_at desc limit 1`,
      );
      return row ? mapReport(row) : undefined;
    },

    async findLatestComparableDeepDiveReport({ ticker, schemaMajor, sinceIso }) {
      const row = one(
        await sql`select r.* from reports r
          where r.type = 'deep_dive' and r.ticker = ${ticker} and r.is_current
            and split_part(r.schema_version, '.', 1) = ${String(schemaMajor)}
            and r.created_at >= ${sinceIso}::timestamptz
            and exists (select 1 from jobs j where j.report_id = r.id and j.status = 'complete')
          order by r.created_at desc limit 1`,
      );
      return row ? mapReport(row) : undefined;
    },
  };
}
