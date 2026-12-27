// Deep Dive runner logic (M2). Runs on Node 22 in GitHub Actions; tested with Deno.
// It talks to the API's internal routes only (H5). It holds the internal token and LLM keys, never a
// database password (D5). Swapping the runner host (D1) reuses this file as is.

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface ApiConfig {
  baseUrl: string; // e.g. https://<ref>.supabase.co/functions/v1/api
  token: string; // THESIS_INTERNAL_TOKEN, sent as x-internal-token
  fetchFn?: typeof fetch;
}

export interface AnalysisRequest {
  request_id: string;
  type: string;
  ticker?: string;
  // "2025-FY" or "2026-Q2": the results this Deep Dive is about. Missing: the newest ones.
  period?: string;
  user_id?: string;
  job_id: string;
  requested_at: string;
}

export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export const jsonLogger: Logger = {
  info: (message, fields = {}) => console.log(JSON.stringify({ level: "info", message, ...fields })),
  error: (message, fields = {}) => console.error(JSON.stringify({ level: "error", message, ...fields })),
};

function post(api: ApiConfig, path: string, body: unknown): Promise<Response> {
  const fetchFn = api.fetchFn ?? fetch;
  return fetchFn(`${api.baseUrl.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-internal-token": api.token,
    },
    body: JSON.stringify(body ?? {}),
  });
}

// Retries network errors and 5xx a few times. 4xx answers are final.
async function postWithRetry(
  api: ApiConfig,
  path: string,
  body: unknown,
  tries = 3,
): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await post(api, path, body);
      if (res.status < 500 || i === tries - 1) return res;
      await res.body?.cancel();
    } catch (err) {
      last = err;
      if (i === tries - 1) throw err;
    }
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  throw last ?? new Error("request failed");
}

export type ClaimResult =
  | { ok: true; request: AnalysisRequest }
  | { ok: false; reason: "not_claimable" | "error"; status?: number };

export async function claim(
  api: ApiConfig,
  jobId: string,
  runUrl?: string,
): Promise<ClaimResult> {
  if (!UUID_RE.test(jobId)) return { ok: false, reason: "error" };
  const res = await postWithRetry(
    api,
    `/internal/jobs/${jobId}/claim`,
    runUrl ? { run_url: runUrl } : {},
  );
  if (res.status === 409) {
    await res.body?.cancel();
    return { ok: false, reason: "not_claimable", status: 409 };
  }
  if (!res.ok) {
    await res.body?.cancel();
    return { ok: false, reason: "error", status: res.status };
  }
  const body = await res.json() as { analysis_request?: AnalysisRequest };
  if (!body.analysis_request || body.analysis_request.job_id !== jobId) {
    return { ok: false, reason: "error" };
  }
  return { ok: true, request: body.analysis_request };
}

export interface PipelineResult {
  report: unknown;
  usage?: unknown;
  // Set when the report must not be stored, in words the reader may see. The job then fails, so nobody gets this
  // report and a payment for it stays open for the next try.
  problem?: string;
  // Made in fixture mode: the api keeps such a report for its own job and never hands it to anybody else.
  testData?: boolean;
}

export type Pipeline = (request: AnalysisRequest) => Promise<PipelineResult>;

export interface RunOutcome {
  outcome: "complete" | "failed";
  error_message?: string;
}

// A Deep Dive needs its AI texts. When half of them or more are missing (the AI engine is gone, busy or answers
// with nothing), the report is not good enough to keep: it would become the one report every reader of this company
// gets until the next filing. sectionIds are the sections the AI engine writes. Undefined means good enough.
export function missingAiTexts(report: unknown, sectionIds: readonly string[]): string | undefined {
  const sections = (report as { sections?: unknown } | null | undefined)?.sections;
  const list = (Array.isArray(sections) ? sections : []) as Array<{ section_id?: string; status?: string }>;
  const written = new Set(
    list.filter((s) => s.status === "complete" || s.status === "data_incomplete").map((s) => s.section_id),
  );
  const missing = sectionIds.filter((id) => !written.has(id)).length;
  if (missing === 0 || missing * 2 < sectionIds.length) return undefined;
  return `This Deep Dive could not be finished: ${missing} of its ${sectionIds.length} texts are missing. ` +
    "Please try again later.";
}

// The same check for a run without AI texts: the page is then only the company's yearly numbers from the SEC, and without
// one year of them the server has nothing to draw. Funds have none, a company that just joined the exchange can have none
// yet, and the SEC can be out of reach.
// With a period asked for, the numbers must also be on that period, never on another one.
// `secDown`: there are no numbers because the SEC did not answer, so nothing is said about the company.
export function missingNumbers(report: unknown, period?: string, secDown = false): string | undefined {
  const pack = (report as { fact_pack?: { annual?: unknown; latest_filing?: { period_label?: string } } } | null)
    ?.fact_pack;
  const annual = pack?.annual;
  if (secDown && !pack) {
    return "This Deep Dive could not be made: the SEC, where the company's numbers come from, did not answer. Please " +
      "try again in a few minutes.";
  }
  if (period && (!pack || pack.latest_filing?.period_label !== period)) {
    return `This Deep Dive could not be made: we did not find this company's report on ${periodText(period)} at the ` +
      "SEC. It may not be out yet, or the SEC did not answer. Please try again later, or pick another period.";
  }
  if (Array.isArray(annual) && annual.length > 0) return undefined;
  return "This Deep Dive could not be made: we found no yearly numbers for this company at the SEC. Funds and companies " +
    "new to the exchange often have none. For any other company, please try again later.";
}

// The number check (DECISIONS D22): main figures that differ from the company's printed report stop the Deep Dive. The
// rule is the server's own (_lib/figure_check/rule.ts); the runner does not know who pays, so a check that could not be
// done is left to the server.
export function wrongNumbers(
  report: unknown,
  rule: (pack: unknown) => { ok: boolean; message: string },
): string | undefined {
  const pack = (report as { fact_pack?: unknown } | null)?.fact_pack;
  const { ok, message } = pack ? rule(pack) : { ok: true, message: "" };
  return ok ? undefined : message;
}

// "2025-FY" is "the year 2025", "2026-Q2" is "the second quarter of 2026" (the company's own fiscal year).
function periodText(period: string): string {
  const [year, part] = period.split("-");
  const quarter = ["first", "second", "third", "fourth"][Number(part?.slice(1)) - 1];
  return quarter ? `the ${quarter} quarter of ${year}` : `the year ${year}`;
}

// Runs the pipeline for a claimed job, then reports complete or fail. Returns the final outcome.
export async function runClaimed(
  api: ApiConfig,
  request: AnalysisRequest,
  pipeline: Pipeline,
  log: Logger = jsonLogger,
): Promise<"complete" | "failed"> {
  return (await runClaimedDetailed(api, request, pipeline, log)).outcome;
}

// Same as runClaimed, plus the error message of a failed run (for the run log).
export async function runClaimedDetailed(
  api: ApiConfig,
  request: AnalysisRequest,
  pipeline: Pipeline,
  log: Logger = jsonLogger,
): Promise<RunOutcome> {
  const jobId = request.job_id;
  let result: PipelineResult;
  try {
    result = await pipeline(request);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.error("Pipeline failed", { job_id: jobId });
    await reportFailure(api, jobId, message, log);
    return { outcome: "failed", error_message: message.slice(0, 2000) };
  }
  if (result.problem) {
    log.error("Report not stored", { job_id: jobId, reason: result.problem });
    await reportFailure(api, jobId, result.problem, log);
    return { outcome: "failed", error_message: result.problem };
  }
  const res = await postWithRetry(api, `/internal/jobs/${jobId}/complete`, {
    report: result.report,
    llm_usage: result.usage,
    ...(result.testData ? { test_data: true } : {}),
  });
  if (res.ok) {
    await res.body?.cancel();
    log.info("Job complete", { job_id: jobId });
    return { outcome: "complete" };
  }
  const text = (await res.text()).slice(0, 500);
  log.error("Completion rejected", { job_id: jobId, status: res.status });
  const message = `Completion callback failed (${res.status}): ${text}`;
  await reportFailure(api, jobId, message, log);
  return { outcome: "failed", error_message: message };
}

// ---- Run log (owner's Deep Dive audit) ----
// One record per runner run: when it ran, which engine, how long each step and AI call took, how it ended.
// Stored by the API in app.deep_dive_runs, and written as a table to the Actions run summary.

export interface RunStepLog {
  step: string;
  started_at: string;
  duration_ms: number;
  status: string;
  detail?: string;
}

export interface LlmCallLog {
  provider: string;
  model: string;
  label?: string;
  started_at?: string;
  latency_ms?: number;
  status?: string;
  error?: string;
  retries?: number;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
}

export interface RunLog {
  job_id: string;
  ticker?: string;
  run_url?: string;
  outcome: "complete" | "failed";
  error_message?: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  fixture_mode: boolean;
  // The engine that answered (first successful call), else the first one configured.
  provider?: string;
  model?: string;
  llm_call_count: number;
  llm_failed_call_count: number;
  llm_retry_count: number;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
  steps: RunStepLog[];
  llm_calls: LlmCallLog[];
}

// The usage object from apps/dexter-worker/src/llm-usage.ts (LlmRunUsage), read defensively.
interface UsageLike {
  calls?: LlmCallLog[];
  steps?: RunStepLog[];
  failed_call_count?: number;
  input_tokens?: number;
  cached_input_tokens?: number;
  output_tokens?: number;
  estimated_cost_usd?: number;
}

export function buildRunLog(input: {
  request: AnalysisRequest;
  outcome: RunOutcome;
  startedAt: Date;
  finishedAt: Date;
  fixtureMode: boolean;
  configured?: { provider: string; model: string };
  usage?: unknown;
  runUrl?: string;
}): RunLog {
  const usage = (input.usage && typeof input.usage === "object" ? input.usage : {}) as UsageLike;
  const calls = Array.isArray(usage.calls) ? usage.calls.slice(0, 100) : [];
  const answered = calls.find((call) => call.status !== "error");
  const engine = answered ?? input.configured;
  return {
    job_id: input.request.job_id,
    ticker: input.request.ticker,
    run_url: input.runUrl,
    outcome: input.outcome.outcome,
    error_message: input.outcome.error_message?.slice(0, 2000),
    started_at: input.startedAt.toISOString(),
    finished_at: input.finishedAt.toISOString(),
    duration_ms: input.finishedAt.getTime() - input.startedAt.getTime(),
    fixture_mode: input.fixtureMode,
    provider: input.fixtureMode ? "fixture" : engine?.provider,
    model: input.fixtureMode ? undefined : engine?.model,
    llm_call_count: calls.length,
    llm_failed_call_count: Number(usage.failed_call_count ?? 0),
    llm_retry_count: calls.reduce((sum, call) => sum + Number(call.retries ?? 0), 0),
    input_tokens: Number(usage.input_tokens ?? 0) + Number(usage.cached_input_tokens ?? 0),
    output_tokens: Number(usage.output_tokens ?? 0),
    estimated_cost_usd: Number(usage.estimated_cost_usd ?? 0),
    steps: Array.isArray(usage.steps) ? usage.steps.slice(0, 100) : [],
    llm_calls: calls,
  };
}

const seconds = (ms: number | undefined) => ms === undefined ? "" : `${(ms / 1000).toFixed(1)} s`;
const cell = (value: unknown) => String(value ?? "").replace(/[|\r\n]+/g, " ").slice(0, 160);

// Markdown for the Actions run summary ($GITHUB_STEP_SUMMARY). No secrets: ticker, engine, timings, errors.
export function runLogMarkdown(log: RunLog): string {
  const lines = [
    `## Deep Dive ${cell(log.ticker)}: ${log.outcome}`,
    "",
    `| | |`,
    `| --- | --- |`,
    `| Job | \`${log.job_id}\` |`,
    `| Engine | ${cell(log.provider ?? "no AI")}${log.model ? ` · ${cell(log.model)}` : ""} |`,
    `| Started | ${log.started_at} |`,
    `| Duration | ${seconds(log.duration_ms)} |`,
    `| AI calls | ${log.llm_call_count} (${log.llm_failed_call_count} failed, ${log.llm_retry_count} retries) |`,
    `| Tokens | ${log.input_tokens} in · ${log.output_tokens} out |`,
  ];
  if (log.error_message) lines.push(`| Error | ${cell(log.error_message)} |`);
  if (log.steps.length > 0) {
    lines.push("", "### Steps", "", "| Step | Status | Time | Note |", "| --- | --- | --- | --- |");
    for (const step of log.steps) {
      lines.push(
        `| ${cell(step.step)} | ${cell(step.status)} | ${seconds(step.duration_ms)} | ${cell(step.detail)} |`,
      );
    }
  }
  if (log.llm_calls.length > 0) {
    lines.push("", "### AI calls", "", "| For | Engine | Status | Time | Retries | Tokens out | Error |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const call of log.llm_calls) {
      lines.push(
        `| ${cell(call.label)} | ${cell(call.provider)} · ${cell(call.model)} | ${cell(call.status)} | ` +
          `${seconds(call.latency_ms)} | ${call.retries ?? 0} | ${call.output_tokens} | ${
            cell(call.error)
          } |`,
      );
    }
  }
  return lines.join("\n") + "\n";
}

// Best effort: a lost run log must never change the job's outcome.
export async function postRunLog(api: ApiConfig, log: RunLog, logger: Logger = jsonLogger): Promise<boolean> {
  try {
    const res = await postWithRetry(api, `/internal/jobs/${log.job_id}/run-log`, log, 2);
    await res.body?.cancel();
    if (!res.ok) logger.error("Run log rejected", { job_id: log.job_id, status: res.status });
    return res.ok;
  } catch {
    logger.error("Run log not sent", { job_id: log.job_id });
    return false;
  }
}

export async function reportFailure(
  api: ApiConfig,
  jobId: string,
  message: string,
  log: Logger = jsonLogger,
) {
  try {
    const res = await postWithRetry(api, `/internal/jobs/${jobId}/fail`, {
      error_message: message.slice(0, 2000),
    });
    await res.body?.cancel();
    if (!res.ok) {
      log.error("Fail callback rejected", {
        job_id: jobId,
        status: res.status,
      });
    }
  } catch {
    log.error("Fail callback failed", { job_id: jobId });
  }
}
