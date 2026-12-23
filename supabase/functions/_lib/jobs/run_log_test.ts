import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import {
  listRunLogs,
  parseRunLog,
  recordRunLog,
  type RunLogRecord,
  type RunLogStore,
  startTestRuns,
} from "./run_log.ts";
import { MSG_CAP } from "./service.ts";
import { fakeDeps } from "./testdata/fakes.ts";

class MemoryRunLogs implements RunLogStore {
  rows: RunLogRecord[] = [];
  insertRunLog(record: RunLogRecord) {
    this.rows.push(record);
    return Promise.resolve();
  }
  listRunLogs(limit: number) {
    return Promise.resolve(this.rows.slice(0, limit).map((r) => ({ job_id: r.jobId })));
  }
}

function sampleLog(jobId: string) {
  return {
    job_id: jobId,
    ticker: "aapl",
    outcome: "complete",
    started_at: "2026-12-09T18:00:00Z",
    finished_at: "2026-12-09T18:01:30Z",
    duration_ms: 90_000,
    fixture_mode: false,
    provider: "openrouter",
    model: "openai/gpt-oss-120b:free",
    llm_call_count: 9,
    llm_failed_call_count: 1,
    llm_retry_count: 2,
    input_tokens: 30_000,
    output_tokens: 6_000,
    steps: [{ step: "section:debt_liquidity", status: "complete", duration_ms: 21_000, nested: { no: 1 } }],
    llm_calls: [{ label: "kill_switches", status: "error", error: "HTTP 429: rate limited" }],
  };
}

Deno.test("run log: stored for a known job, with nested values dropped", async () => {
  const { deps, store } = fakeDeps();
  const job = await store.createJob({
    id: crypto.randomUUID(),
    type: "deep_dive",
    ticker: "AAPL",
    createdAt: "x",
  });
  const runLogs = new MemoryRunLogs();
  const res = await recordRunLog({ store: deps.store, runLogs }, {
    jobId: job!.id,
    body: sampleLog(job!.id),
  });
  assertEquals(res.status, 201);
  assertEquals(runLogs.rows.length, 1);
  const row = runLogs.rows[0];
  assertEquals(row.ticker, "AAPL");
  assertEquals(row.durationMs, 90_000);
  assertEquals(row.provider, "openrouter");
  assertEquals(row.steps, [{ step: "section:debt_liquidity", status: "complete", duration_ms: 21_000 }]);
});

Deno.test("run log: unknown job 404, bad body 422, mismatched job id 422", async () => {
  const { deps } = fakeDeps();
  const runLogs = new MemoryRunLogs();
  const id = crypto.randomUUID();
  assertEquals(
    (await recordRunLog({ store: deps.store, runLogs }, { jobId: id, body: sampleLog(id) })).status,
    404,
  );
  assertEquals((await recordRunLog({ store: deps.store, runLogs }, { jobId: id, body: null })).status, 422);
  assertEquals(
    (await recordRunLog({ store: deps.store, runLogs }, { jobId: id, body: sampleLog("other") })).status,
    422,
  );
  assertEquals(typeof parseRunLog(id, { ...sampleLog(id), outcome: "maybe" }), "string");
  assertEquals(typeof parseRunLog(id, { ...sampleLog(id), started_at: "soon" }), "string");
  assertEquals(runLogs.rows.length, 0);
});

Deno.test("run log list caps the limit", async () => {
  const runLogs = new MemoryRunLogs();
  for (let i = 0; i < 5; i++) {
    await runLogs.insertRunLog(parseRunLog(`j${i}`, sampleLog(`j${i}`)) as RunLogRecord);
  }
  const res = await listRunLogs({ runLogs }, new URL("https://x/internal/deep-dive/runs?limit=2"));
  assertEquals((await res.json()).runs.length, 2);
});

Deno.test("test runs: fresh user-less jobs, dispatched even when a report could be reused", async () => {
  const { deps, runner, store } = fakeDeps();
  const res = await startTestRuns(deps, { tickers: ["aapl", "AAPL", "MSFT", "ZZZZ"] });
  assertEquals(res.status, 202);
  const { runs } = await res.json();
  assertEquals(runs.map((r: { ticker: string; status: string }) => `${r.ticker}:${r.status}`), [
    "AAPL:queued",
    "MSFT:queued",
    "ZZZZ:skipped",
  ]);
  assertEquals(runner.dispatched.length, 2);
  const job = await store.getJob(runs[0].job_id);
  assertEquals(job?.userId, undefined);
  assertEquals(job?.attempts, 1);
});

Deno.test("test runs: comma string accepted; bad input 422; global cap still applies", async () => {
  const { deps, runner, store } = fakeDeps({ dailyCap: 1 });
  assertEquals((await startTestRuns(deps, {})).status, 422);
  assertEquals((await startTestRuns(deps, { tickers: ["a b"] })).status, 422);
  assertEquals((await startTestRuns(deps, { tickers: "A,B,C,D,E,F,G,H,I,J,K" })).status, 422);
  const { runs } = await (await startTestRuns(deps, { tickers: "AAPL, MSFT" })).json();
  assertEquals(runs[0].status, "queued");
  assertEquals(runs[1].status, "failed");
  assertEquals(runs[1].error_message, MSG_CAP);
  assertEquals((await store.getJob(runs[1].job_id))?.status, "failed");
  assert(runner.dispatched.length === 1);
});
