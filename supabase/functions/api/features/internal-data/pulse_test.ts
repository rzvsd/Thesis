// POST /internal/pulse/dispatch: build, store, dedup, failures, missing inputs and alerts.
// Uses memory stores for jobs, reports and Storage. The inputs file was made by jobs/data/run_pulse.py in
// fixture mode (as_of 2026-03-27), with RSS headlines from the news fixtures.
import { assert, assertEquals, assertExists } from "jsr:@std/assert@1.0.13";
import { artifactKeyFor } from "../../../_lib/reports/artifacts.ts";
import { isMarketPulseReport } from "../../../_lib/pulse/validate.ts";
import type { EvaluatorDeps } from "../../../_lib/evaluators/deps.ts";
import { MemoryPulseArtifacts, MemoryPulseJobStore } from "../../../_lib/evaluators/pulse/store_memory.ts";
import inputs from "../../../_lib/evaluators/pulse/testdata/inputs.json" with { type: "json" };
import { setPulseDeps } from "./index.ts";
import { addUser, call, NOW, post, recordingPush, setup, snapshot } from "./test_support.ts";

const ROUTE = "/internal/pulse/dispatch";
const CYCLE = { cycle_start: "2026-03-26T10:30:00.000Z", cycle_end: "2026-03-27T10:30:00.000Z" };

function pulseSetup(overrides: Partial<EvaluatorDeps> = {}) {
  const { store, deps } = setup(overrides);
  const jobs = new MemoryPulseJobStore();
  const artifacts = new MemoryPulseArtifacts();
  setPulseDeps({
    evaluator: deps,
    jobs,
    artifacts,
    tickers: ["AAPL", "MSFT", "TSLA"],
    schemaVersion: "1.0.0",
  });
  return { store, jobs, artifacts };
}

type Job = Record<string, string | undefined>;

Deno.test("pulse: fresh build stores the artifact and the reports row, then answers 202 with a complete job", async () => {
  const push = recordingPush();
  const { store, jobs, artifacts } = pulseSetup({ push });
  addUser(store, "free1", { device: true });
  addUser(store, "pro1", { tier: "PRO", device: true, tickers: ["AAPL"] });
  store.snapshots.push(snapshot("pro1", "AAPL", {
    freshnessState: "stale",
    freshnessReason: "Old.",
    lastDeepDiveAt: "2026-01-02T00:00:00.000Z",
  }));

  const res = await post(ROUTE, { ...CYCLE, inputs });
  assertEquals(res.status, 202);
  assertEquals(res.body.deduplicated, false);
  const job = res.body.job as Job;
  assertEquals(job.status, "complete");
  assertEquals(job.type, "market_pulse");
  assertExists(job.report_id);

  assertEquals(jobs.reports.length, 1);
  const row = jobs.reports[0];
  assertEquals(row.id, job.report_id);
  assertEquals(row.jobId, job.job_id);
  assertEquals(row.createdAt, CYCLE.cycle_end);
  const body = artifacts.objects.get(row.artifactKey) as Record<string, unknown>;
  assert(isMarketPulseReport(body));
  assertEquals(row.artifactKey, artifactKeyFor(body as { generated_at: string; report_id: string }));
  assert(row.artifactKey.startsWith("market_pulse/"));
  assertEquals(body.cycle_start, CYCLE.cycle_start);
  const flags = body.flags as string[];
  assert(!flags.includes("data_unavailable:market_tape"));
  assert(!flags.includes("data_incomplete:what_to_watch"));

  // Free user gets market_pulse_ready, Pro user the briefing. Inbox rows carry the pulse date.
  const types = store.alerts.map((a) => `${a.userId}:${a.notificationType}`).sort();
  assertEquals(types, ["free1:market_pulse_ready", "pro1:morning_exception_briefing"]);
  for (const alert of store.alerts) assertEquals(alert.context.pulse_date, "2026-03-27");
  const briefing = store.alerts.find((a) => a.userId === "pro1")!;
  assertEquals(briefing.title, "AAPL needs a look");
  assertEquals(briefing.body, "Your AAPL Deep Dive is out of date.");
  assertEquals(store.alerts.find((a) => a.userId === "free1")!.title, "Morning markets is ready");
  assertEquals(push.sent.length, 2);
  assert(store.audit.some((a) => a.eventType === "market_pulse.push_delivery"));
});

Deno.test("pulse: the same cycle_start is deduplicated with 200 and no second build", async () => {
  const { store, jobs } = pulseSetup();
  addUser(store, "free1");
  const first = await post(ROUTE, { ...CYCLE, inputs });
  const again = await post(ROUTE, { ...CYCLE, inputs });
  assertEquals(again.status, 200);
  assertEquals(again.body.deduplicated, true);
  assertEquals((again.body.job as Job).job_id, (first.body.job as Job).job_id);
  assertEquals(jobs.jobs.length, 1);
  assertEquals(jobs.reports.length, 1);
  assertEquals(store.alerts.length, 1);
});

Deno.test("pulse: a later run updates the issue of the day: same id, one row, no second alert", async () => {
  const push = recordingPush();
  const { store, jobs, artifacts } = pulseSetup({ push });
  addUser(store, "free1", { device: true });
  addUser(store, "pro1", { tier: "PRO", device: true, tickers: ["AAPL"] });
  const day = { ...CYCLE, refresh: true, inputs };
  const yesterday = await post(ROUTE, {
    cycle_start: "2026-03-25T10:30:00.000Z",
    cycle_end: "2026-03-26T10:30:00.000Z",
    inputs,
  });
  store.alerts.length = 0;
  push.sent.length = 0;

  const early = await post(ROUTE, { ...day, cycle_end: "2026-03-27T04:30:00.000Z", early: true });
  assertEquals([early.status, (early.body.job as Job).status], [202, "complete"]);
  const id = (early.body.job as Job).report_id!;
  // The Morning briefing waits for the checks of the daily job.
  assertEquals(store.alerts.map((a) => a.userId), ["free1"]);

  artifacts.reads.length = 0;
  const later = await post(ROUTE, day);
  assertEquals([later.status, later.body.deduplicated], [202, false]);
  assertEquals((later.body.job as Job).report_id, id);
  assertEquals(jobs.reports.length, 2);
  const row = jobs.reports.find((r) => r.id === id)!;
  assertEquals(row.createdAt, CYCLE.cycle_end);
  assertEquals((artifacts.objects.get(row.artifactKey) as { cycle_end: string }).cycle_end, CYCLE.cycle_end);
  // It is compared with yesterday's issue, not with its own early version.
  const before = jobs.reports.find((r) => r.id === (yesterday.body.job as Job).report_id)!;
  assertEquals(artifacts.reads, [before.artifactKey]);
  assertEquals(store.alerts.map((a) => a.userId).sort(), ["free1", "pro1"]);
  assertEquals(push.sent.length, 2);

  // The same start made twice, and a caller that does not ask for an update, change nothing.
  assertEquals((await post(ROUTE, day)).body.deduplicated, true);
  const older = await post(ROUTE, { ...CYCLE, cycle_end: "2026-03-27T17:00:00.000Z", inputs });
  assertEquals(older.body.deduplicated, true);
});

Deno.test("pulse: an update that fails leaves the issue as it was, and the next one updates it", async () => {
  const { store, jobs, artifacts } = pulseSetup();
  addUser(store, "free1");
  const early = await post(ROUTE, { ...CYCLE, cycle_end: "2026-03-27T04:30:00.000Z", refresh: true, inputs });
  const id = (early.body.job as Job).report_id!;
  const stored = structuredClone(artifacts.objects.get(jobs.reports[0].artifactKey));
  const failed = await post(ROUTE, { ...CYCLE, refresh: true, force_fail: true, inputs });
  assertEquals((failed.body.job as Job).status, "failed");
  assertEquals(jobs.reports.map((r) => r.id), [id]);
  assertEquals(artifacts.objects.get(jobs.reports[0].artifactKey), stored);

  const next = await post(ROUTE, { ...CYCLE, refresh: true, inputs });
  assertEquals((next.body.job as Job).report_id, id);
  assertEquals(jobs.reports.length, 1);
  assertEquals(store.alerts.length, 1);
});

Deno.test("pulse: a build cut off mid-way is failed and rebuilt; a fresh open one is deduplicated", async () => {
  const { store, jobs } = pulseSetup();
  addUser(store, "free1");
  const base = { type: "market_pulse" as const, cycleStart: CYCLE.cycle_start, cycleEnd: CYCLE.cycle_end };
  const now = NOW.getTime();
  jobs.jobs.push({
    ...base,
    id: "fresh",
    status: "running",
    createdAt: new Date(now - 60_000).toISOString(),
  });
  const open = await post(ROUTE, { ...CYCLE, inputs });
  assertEquals([open.status, open.body.deduplicated], [200, true]);

  jobs.jobs[0].createdAt = new Date(now - 10 * 60_000).toISOString();
  const rebuilt = await post(ROUTE, { ...CYCLE, inputs });
  assertEquals([rebuilt.status, rebuilt.body.deduplicated], [202, false]);
  assertEquals((rebuilt.body.job as Job).status, "complete");
  assertEquals(jobs.jobs.find((j) => j.id === "fresh")?.status, "failed");
});

Deno.test("pulse: force_fail fails the job; a failed cycle can run again", async () => {
  const { store, jobs, artifacts } = pulseSetup();
  addUser(store, "free1");
  const res = await post(ROUTE, { ...CYCLE, force_fail: true, inputs });
  assertEquals(res.status, 202);
  const job = res.body.job as Job;
  assertEquals(job.status, "failed");
  assertEquals(job.ticker, "FORCE_FAIL");
  assertEquals(job.error_message, "Forced market pulse failure");
  assertEquals(jobs.reports.length, 0);
  assertEquals(artifacts.objects.size, 0);
  assertEquals(store.alerts.length, 0);
  assert(store.audit.some((a) => a.eventType === "job.failed"));

  const retry = await post(ROUTE, { ...CYCLE, inputs });
  assertEquals(retry.status, 202);
  assertEquals((retry.body.job as Job).status, "complete");
  assertEquals(jobs.jobs.length, 2);
});

Deno.test("pulse: missing inputs take the data_unavailable paths and still store an issue", async () => {
  const { jobs, artifacts } = pulseSetup();
  const res = await post(ROUTE, CYCLE);
  assertEquals(res.status, 202);
  assertEquals((res.body.job as Job).status, "complete");
  const body = artifacts.objects.get(jobs.reports[0].artifactKey) as Record<string, unknown>;
  const flags = body.flags as string[];
  for (
    const flag of [
      "data_incomplete:what_to_watch",
      "data_unavailable:market_tape",
      "data_unavailable:official_macro_pressure",
      "data_unavailable:market_moves",
      "data_unavailable:bounded_context",
      "data_unavailable:canonical_events",
    ]
  ) assert(flags.includes(flag), flag);
  const sections = body.sections as Record<string, { status: string; body: string }>;
  assertEquals(sections.market_tape.status, "data_unavailable");
  assertEquals(sections.market_tape.body, "Market tape was unavailable for this cycle.");
  assertEquals((body.macro_news as { state?: string }).state !== undefined, true);
  assertEquals(body.market_tape, undefined);
});

Deno.test("pulse: an error envelope counts as a failed source", async () => {
  const { jobs, artifacts } = pulseSetup();
  const broken = {
    ...inputs,
    market_tape: { ok: false, data: null, error_flag: true, error_message: "HTTP 503" },
  };
  await post(ROUTE, { ...CYCLE, inputs: broken });
  const body = artifacts.objects.get(jobs.reports[0].artifactKey) as Record<string, unknown>;
  assert((body.flags as string[]).includes("data_unavailable:market_tape"));
  assert(!(body.flags as string[]).includes("data_unavailable:official_macro_pressure"));
});

Deno.test("pulse: alerts are sent once per user and pulse date, and the next issue reads the previous one", async () => {
  const { store, jobs, artifacts } = pulseSetup();
  addUser(store, "free1");
  addUser(store, "pro1", { tier: "PRO" });
  await post(ROUTE, { ...CYCLE, inputs });
  assertEquals(store.alerts.length, 2);

  // A second cycle that ends on the same date: a new issue, no new alerts.
  const second = await post(ROUTE, {
    cycle_start: "2026-03-26T11:30:00.000Z",
    cycle_end: "2026-03-27T11:30:00.000Z",
    inputs,
  });
  assertEquals(second.status, 202);
  assertEquals(jobs.reports.length, 2);
  assertEquals(store.alerts.length, 2);
  const audit = store.audit.filter((a) => a.eventType === "market_pulse.push_delivery");
  assertEquals([audit[1].payload.free_sent, audit[1].payload.free_deduped], [0, 1]);
  assertEquals([audit[1].payload.pro_sent, audit[1].payload.pro_deduped], [0, 1]);

  // The second issue was built with the first one as the previous issue (editorial delta).
  assertEquals(artifacts.reads, [jobs.reports[0].artifactKey]);
  const latest = artifacts.objects.get(jobs.reports[1].artifactKey) as { editorial_issue?: unknown };
  assertExists(latest.editorial_issue);
});

Deno.test("pulse: a briefing identical to the last one is not sent again; a change is", async () => {
  const { store } = pulseSetup();
  addUser(store, "pro1", { tier: "PRO", tickers: ["AAPL", "MSFT"] });
  store.snapshots.push(
    snapshot("pro1", "AAPL", { freshnessState: "stale", lastDeepDiveAt: "2026-01-02T00:00:00.000Z" }),
  );
  await post(ROUTE, { ...CYCLE, inputs });
  assertEquals(store.alerts.length, 1);

  // Next issue, same flagged name in the same state: no briefing.
  await post(ROUTE, {
    cycle_start: "2026-03-27T10:30:00.000Z",
    cycle_end: "2026-03-28T10:30:00.000Z",
    inputs,
  });
  assertEquals(store.alerts.length, 1);
  const audit = store.audit.filter((a) => a.eventType === "market_pulse.push_delivery");
  assertEquals([audit[1].payload.pro_sent, audit[1].payload.pro_unchanged], [0, 1]);

  // A second name is flagged: the briefing is sent.
  store.snapshots.push(snapshot("pro1", "MSFT", { state: "weakened" }));
  await post(ROUTE, {
    cycle_start: "2026-03-28T10:30:00.000Z",
    cycle_end: "2026-03-29T10:30:00.000Z",
    inputs,
  });
  assertEquals(store.alerts.length, 2);
  assertEquals(store.alerts[1].title, "2 companies need a look");
  assertEquals(store.alerts[1].body, "Your AAPL Deep Dive is out of date. 1 more company needs a look.");
});

Deno.test("pulse: bad bodies are 422 and the route needs the internal token", async () => {
  pulseSetup();
  assertEquals((await post(ROUTE, { cycle_start: "nope" })).status, 422);
  assertEquals((await post(ROUTE, { cycle_start: 5 })).status, 422);
  assertEquals(
    (await post(ROUTE, { cycle_start: CYCLE.cycle_end, cycle_end: CYCLE.cycle_start })).status,
    422,
  );
  assertEquals((await call("POST", ROUTE, CYCLE, null)).status, 401);
});

Deno.test("pulse: an update that fails after its body is stored leaves the page people read as it was", async () => {
  const { jobs, artifacts } = pulseSetup();
  await post(ROUTE, { ...CYCLE, cycle_end: "2026-03-27T04:30:00.000Z", refresh: true, inputs });
  const row = structuredClone(jobs.reports[0]);
  const body = structuredClone(artifacts.objects.get(row.artifactKey));

  const update = jobs.updateReport.bind(jobs);
  jobs.updateReport = () => Promise.reject(new Error("database away"));
  const failed = await post(ROUTE, { ...CYCLE, refresh: true, inputs });
  assertEquals((failed.body.job as Job).status, "failed");
  assertEquals(jobs.reports, [row]);
  assertEquals(artifacts.objects.get(row.artifactKey), body);

  jobs.updateReport = update;
  const next = await post(ROUTE, { ...CYCLE, refresh: true, inputs });
  assertEquals((next.body.job as Job).report_id, row.id);
  assertEquals(jobs.reports.length, 1);
  assertEquals(jobs.reports[0].createdAt, CYCLE.cycle_end);
  const newBody = artifacts.objects.get(jobs.reports[0].artifactKey) as Record<string, unknown>;
  assertEquals(newBody.cycle_end, CYCLE.cycle_end);
});
