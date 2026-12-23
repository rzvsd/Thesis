// Deep Dive run log and owner test runs (2026-12-09). Owner: M2.
// - POST /internal/jobs/:id/run-log   the runner reports when it ran, the engine, step and AI-call timings, outcome
// - GET  /internal/deep-dive/runs     the newest run logs, for the "Deep Dive test runs" workflow's report
// - POST /internal/deep-dive/test-runs starts fresh runs for the owner's tickers: no user, no reuse, no follow,
//   no per-user limit. Each run still counts against the global daily dispatch cap (DEEP_DIVE_DAILY_CAP).
// All three sit behind the internal token. A run log never holds keys: the runner sends names and numbers only.
import type { Sql } from "../../_shared/db.ts";
import { apiError, json } from "../../_shared/http.ts";
import { logInfo } from "../../_shared/log.ts";
import { type JobsDeps, MSG_CAP, TICKER_RE } from "./service.ts";
import { dispatchJob } from "./sweeper.ts";

export interface RunLogRecord {
  jobId: string;
  ticker?: string;
  outcome: "complete" | "failed";
  errorMessage?: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  fixtureMode: boolean;
  provider?: string;
  model?: string;
  llmCallCount: number;
  llmFailedCallCount: number;
  llmRetryCount: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  steps: unknown[];
  llmCalls: unknown[];
  runUrl?: string;
}

export interface RunLogStore {
  insertRunLog(record: RunLogRecord): Promise<void>;
  listRunLogs(limit: number): Promise<Record<string, unknown>[]>;
}

const MAX_ITEMS = 100;
const MAX_JSON_BYTES = 64_000;

function str(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim().slice(0, max) : undefined;
}

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), 2_000_000_000) : 0;
}

function isoOrUndefined(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

// Keeps only short scalar fields of each item, so a run log cannot grow into a second report.
function compactItems(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [];
  const items = value.slice(0, MAX_ITEMS).map((item) => {
    if (!item || typeof item !== "object") return {};
    const out: Record<string, string | number | boolean> = {};
    for (const [key, v] of Object.entries(item as Record<string, unknown>).slice(0, 20)) {
      if (typeof v === "string") out[key.slice(0, 40)] = v.slice(0, 300);
      else if (typeof v === "number" && Number.isFinite(v)) out[key.slice(0, 40)] = v;
      else if (typeof v === "boolean") out[key.slice(0, 40)] = v;
    }
    return out;
  });
  return JSON.stringify(items).length > MAX_JSON_BYTES ? items.slice(0, 20) : items;
}

export function parseRunLog(jobId: string, body: unknown): RunLogRecord | string {
  if (!body || typeof body !== "object") return "A run log body is required.";
  const b = body as Record<string, unknown>;
  if (b.job_id !== undefined && b.job_id !== jobId) return "job_id does not match the route.";
  if (b.outcome !== "complete" && b.outcome !== "failed") return "outcome must be complete or failed.";
  const startedAt = isoOrUndefined(b.started_at);
  const finishedAt = isoOrUndefined(b.finished_at);
  if (!startedAt || !finishedAt) return "started_at and finished_at must be timestamps.";
  return {
    jobId,
    ticker: str(b.ticker, 12)?.toUpperCase(),
    outcome: b.outcome,
    errorMessage: str(b.error_message, 2000),
    startedAt,
    finishedAt,
    durationMs: count(b.duration_ms),
    fixtureMode: b.fixture_mode === true,
    provider: str(b.provider, 40),
    model: str(b.model, 120),
    llmCallCount: count(b.llm_call_count),
    llmFailedCallCount: count(b.llm_failed_call_count),
    llmRetryCount: count(b.llm_retry_count),
    inputTokens: count(b.input_tokens),
    outputTokens: count(b.output_tokens),
    estimatedCostUsd: Number.isFinite(Number(b.estimated_cost_usd))
      ? Math.max(0, Number(b.estimated_cost_usd))
      : 0,
    steps: compactItems(b.steps),
    llmCalls: compactItems(b.llm_calls),
    runUrl: str(b.run_url, 300),
  };
}

// POST /internal/jobs/:id/run-log
export async function recordRunLog(
  deps: { store: Pick<JobsDeps["store"], "getJob">; runLogs: RunLogStore },
  input: { jobId: string; body: unknown },
): Promise<Response> {
  const parsed = parseRunLog(input.jobId, input.body);
  if (typeof parsed === "string") return apiError(422, "validation_failed", parsed);
  if (!(await deps.store.getJob(input.jobId))) return apiError(404, "job_not_found", "Job was not found.");
  await deps.runLogs.insertRunLog(parsed);
  logInfo("Deep Dive run log stored", {
    job_id: parsed.jobId,
    outcome: parsed.outcome,
    duration_ms: parsed.durationMs,
    provider: parsed.provider,
  });
  return json({ status: "ok" }, 201);
}

// GET /internal/deep-dive/runs?limit=
export async function listRunLogs(deps: { runLogs: RunLogStore }, url: URL): Promise<Response> {
  const raw = Number.parseInt(url.searchParams.get("limit") ?? "30", 10);
  const limit = Number.isFinite(raw) ? Math.min(Math.max(raw, 1), 200) : 30;
  return json({ runs: await deps.runLogs.listRunLogs(limit) }, 200);
}

export const MAX_TEST_TICKERS = 10;

// POST /internal/deep-dive/test-runs { tickers: ["AAPL", "MSFT"] }
export async function startTestRuns(deps: JobsDeps, body: unknown): Promise<Response> {
  const given = body && typeof body === "object" ? (body as { tickers?: unknown }).tickers : undefined;
  const list = (Array.isArray(given) ? given : typeof given === "string" ? given.split(",") : [])
    .map((t) => (typeof t === "string" ? t.trim().toUpperCase() : ""))
    .filter(Boolean);
  const tickers = [...new Set(list)];
  if (tickers.length === 0 || tickers.length > MAX_TEST_TICKERS) {
    return apiError(422, "validation_failed", `Give 1 to ${MAX_TEST_TICKERS} tickers.`);
  }
  const bad = tickers.filter((t) => !TICKER_RE.test(t));
  if (bad.length > 0) return apiError(422, "validation_failed", `Not a valid US symbol: ${bad.join(", ")}`);

  const now = () => (deps.now ?? (() => new Date()))().toISOString();
  const results: Array<{ ticker: string; status: string; job_id?: string; error_message?: string }> = [];
  for (const ticker of tickers) {
    if (!(await deps.store.isSupportedTicker(ticker))) {
      results.push({ ticker, status: "skipped", error_message: "Ticker not in the supported list." });
      continue;
    }
    const job = await deps.store.createJob({
      id: crypto.randomUUID(),
      type: "deep_dive",
      ticker,
      createdAt: now(),
    });
    if (!job) {
      results.push({ ticker, status: "skipped", error_message: "Job could not be created." });
      continue;
    }
    const dispatched = await dispatchJob(deps, job, null);
    if (dispatched !== "started") {
      const message = dispatched === "cap_reached" ? MSG_CAP : "Runner could not be started.";
      await deps.store.markJobFailed(job.id, now(), message);
      results.push({ ticker, status: "failed", job_id: job.id, error_message: message });
      continue;
    }
    results.push({ ticker, status: "queued", job_id: job.id });
  }
  logInfo("Deep Dive test runs started", {
    queued: results.filter((r) => r.status === "queued").length,
    requested: tickers.length,
  });
  return json({ runs: results }, 202);
}

export function postgresRunLogStore(sql: Sql): RunLogStore {
  return {
    async insertRunLog(r) {
      await sql`insert into deep_dive_runs
          (job_id, ticker, outcome, error_message, started_at, finished_at, duration_ms, fixture_mode, provider, model,
           llm_call_count, llm_failed_call_count, llm_retry_count, input_tokens, output_tokens, estimated_cost_usd,
           steps, llm_calls, run_url)
        values (${r.jobId}, ${r.ticker ?? null}, ${r.outcome}, ${r.errorMessage ?? null}, ${r.startedAt},
                ${r.finishedAt}, ${r.durationMs}, ${r.fixtureMode}, ${r.provider ?? null}, ${r.model ?? null},
                ${r.llmCallCount}, ${r.llmFailedCallCount}, ${r.llmRetryCount}, ${r.inputTokens}, ${r.outputTokens},
                ${r.estimatedCostUsd}, ${sql.json(r.steps as never)}, ${sql.json(r.llmCalls as never)},
                ${r.runUrl ?? null})`;
    },
    async listRunLogs(limit) {
      const rows =
        await sql`select started_at, ticker, outcome, provider, model, runner_seconds, queue_seconds,
            total_seconds, ai_calls, ai_failed_calls, ai_retries, input_tokens, output_tokens, sections_complete,
            sections_total, error_message, customer_run, job_id, report_id, run_url
          from deep_dive_run_audit limit ${limit}`;
      return rows.map((row) => ({ ...row }));
    },
  };
}
