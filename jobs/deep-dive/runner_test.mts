import { assertEquals } from "jsr:@std/assert@1.0.13";
import { verdict } from "../../supabase/functions/_lib/figure_check/rule.ts";
import {
  type AnalysisRequest,
  buildRunLog,
  claim,
  type Logger,
  missingAiTexts,
  missingNumbers,
  postRunLog,
  runClaimed,
  runClaimedDetailed,
  runLogMarkdown,
  UUID_RE,
  wrongNumbers,
} from "./runner.mts";

const JOB = "0b7b2f2e-3c5d-4c8e-9a1b-2f3e4d5c6b7a";
const quiet: Logger = { info: () => {}, error: () => {} };

function fakeApi(
  handler: (path: string, body: Record<string, unknown>) => Response,
) {
  const calls: Array<
    { path: string; body: Record<string, unknown>; token: string | null }
  > = [];
  const fetchFn = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body ?? "{}"));
    const path = url.pathname.replace(/^\/api/, "");
    calls.push({
      path,
      body,
      token: new Headers(init?.headers).get("x-internal-token"),
    });
    return Promise.resolve(handler(path, body));
  }) as typeof fetch;
  return {
    api: { baseUrl: "https://example.test/api", token: "t0ken", fetchFn },
    calls,
  };
}

const request: AnalysisRequest = {
  request_id: "r1",
  type: "deep_dive",
  ticker: "AAPL",
  user_id: "u1",
  job_id: JOB,
  requested_at: "2026-11-25T00:00:00Z",
};

Deno.test("job ids must be UUIDs", () => {
  assertEquals(UUID_RE.test(JOB), true);
  assertEquals(UUID_RE.test("1; rm -rf /"), false);
  assertEquals(UUID_RE.test(JOB.toUpperCase()), false);
});

Deno.test("claim sends the token and run url and returns the request", async () => {
  const { api, calls } = fakeApi(() =>
    Response.json({ job: { job_id: JOB }, analysis_request: request }, {
      status: 200,
    })
  );
  const r = await claim(api, JOB, "https://github.com/o/r/actions/runs/1");
  assertEquals(r.ok, true);
  assertEquals(calls[0].path, `/internal/jobs/${JOB}/claim`);
  assertEquals(calls[0].token, "t0ken");
  assertEquals(calls[0].body.run_url, "https://github.com/o/r/actions/runs/1");
});

Deno.test("claim of a taken job is not_claimable", async () => {
  const { api } = fakeApi(() => Response.json({ error: "job_not_claimable" }, { status: 409 }));
  assertEquals(await claim(api, JOB), {
    ok: false,
    reason: "not_claimable",
    status: 409,
  });
});

Deno.test("claim refuses a bad job id without calling the API", async () => {
  const { api, calls } = fakeApi(() => new Response(null, { status: 500 }));
  assertEquals((await claim(api, "nope")).ok, false);
  assertEquals(calls.length, 0);
});

Deno.test("a good run posts complete with report and usage", async () => {
  const { api, calls } = fakeApi(() => Response.json({ status: "ok" }));
  const out = await runClaimed(
    api,
    request,
    () => Promise.resolve({ report: { a: 1 }, usage: { c: 2 } }),
    quiet,
  );
  assertEquals(out, "complete");
  assertEquals(calls.map((c) => c.path), [`/internal/jobs/${JOB}/complete`]);
  assertEquals(calls[0].body, { report: { a: 1 }, llm_usage: { c: 2 } });
});

Deno.test("a pipeline error posts fail with the message", async () => {
  const { api, calls } = fakeApi(() => Response.json({ status: "ok" }));
  const out = await runClaimed(
    api,
    request,
    () => Promise.reject(new Error("Forced failure for ticker FAIL")),
    quiet,
  );
  assertEquals(out, "failed");
  assertEquals(calls.map((c) => c.path), [`/internal/jobs/${JOB}/fail`]);
  assertEquals(calls[0].body.error_message, "Forced failure for ticker FAIL");
});

const AI_SECTIONS = ["a", "b", "c", "d", "e", "f"];
// The first `written` AI sections have their text, the rest have `status`. "valuation" is not an AI section.
const reportWith = (written: number, status = "failed") => ({
  sections: [
    { section_id: "valuation", status: "complete" },
    ...AI_SECTIONS.map((id, i) => ({ section_id: id, status: i < written ? "complete" : status })),
  ],
});

Deno.test("a report is good enough while more than half of its AI texts are there", () => {
  assertEquals(missingAiTexts(reportWith(6), AI_SECTIONS), undefined);
  assertEquals(missingAiTexts(reportWith(4), AI_SECTIONS), undefined);
  assertEquals(missingAiTexts(reportWith(0, "data_incomplete"), AI_SECTIONS), undefined);
  assertEquals(
    missingAiTexts(reportWith(3), AI_SECTIONS),
    "This Deep Dive could not be finished: 3 of its 6 texts are missing. Please try again later.",
  );
  assertEquals(missingAiTexts(reportWith(0, "data_unavailable"), AI_SECTIONS)?.includes("6 of its 6"), true);
  assertEquals(missingAiTexts({}, AI_SECTIONS)?.includes("6 of its 6"), true);
});

Deno.test("a report without its AI texts fails the job and is never stored", async () => {
  const { api, calls } = fakeApi(() => Response.json({ status: "ok" }));
  const report = reportWith(0);
  const problem = missingAiTexts(report, AI_SECTIONS);
  const out = await runClaimedDetailed(api, request, () => Promise.resolve({ report, problem }), quiet);
  assertEquals(out, { outcome: "failed", error_message: problem });
  assertEquals(calls.map((c) => c.path), [`/internal/jobs/${JOB}/fail`]);
  assertEquals(calls[0].body.error_message, problem);
});

Deno.test("without AI texts a report needs at least one year of SEC numbers", () => {
  assertEquals(missingNumbers({ fact_pack: { annual: [{ fiscal_year: 2025 }] } }), undefined);
  for (const report of [{}, undefined, { fact_pack: null }, { fact_pack: { annual: [], latest_filing: {} } }]) {
    assertEquals(missingNumbers(report)?.startsWith("This Deep Dive could not be made: we found no yearly"), true);
  }
});

Deno.test("when the SEC did not answer, the reader is told so, and not that the company may be a fund", () => {
  for (const period of [undefined, "2026-Q3"]) {
    const message = missingNumbers({}, period, true);
    assertEquals(message?.includes("did not answer"), true);
    assertEquals(/fund|not find/i.test(message!), false);
  }
  assertEquals(missingNumbers({ fact_pack: { annual: [{ fiscal_year: 2025 }] } }, undefined, true), undefined);
});

Deno.test("a period that was asked for is never answered with another one", () => {
  const on = (period_label: string) => ({ fact_pack: { annual: [{ fiscal_year: 2025 }], latest_filing: { period_label } } });
  assertEquals(missingNumbers(on("2025-Q4"), "2025-Q4"), undefined);
  for (const report of [on("2026-Q2"), {}, null]) {
    assertEquals(missingNumbers(report, "2026-Q3")?.includes("report on the third quarter of 2026"), true);
  }
  assertEquals(missingNumbers({}, "2024-FY")?.includes("report on the year 2024"), true);
});

Deno.test("the run log of a run without AI shows no engine and no cost", () => {
  const log = buildRunLog({
    request,
    outcome: { outcome: "complete" },
    startedAt: new Date("2026-12-24T10:00:00Z"),
    finishedAt: new Date("2026-12-24T10:00:05Z"),
    fixtureMode: false,
    usage: { steps: [{ step: "fact_pack", status: "ok", duration_ms: 900 }], calls: [] },
  });
  assertEquals([log.provider, log.model, log.llm_call_count, log.estimated_cost_usd], [undefined, undefined, 0, 0]);
  assertEquals(runLogMarkdown(log).includes("| Engine | no AI |"), true);
});

Deno.test("a run on test data says so when it hands in the report", async () => {
  const { api, calls } = fakeApi(() => Response.json({ status: "ok" }));
  await runClaimed(api, request, () => Promise.resolve({ report: {}, testData: true }), quiet);
  await runClaimed(api, request, () => Promise.resolve({ report: {}, testData: false }), quiet);
  assertEquals(calls.map((c) => c.body.test_data), [true, undefined]);
});

Deno.test("a rejected report posts fail", async () => {
  const { api, calls } = fakeApi((path) =>
    path.endsWith("/complete")
      ? Response.json({ error: "validation_failed" }, { status: 422 })
      : Response.json({ status: "ok" })
  );
  const out = await runClaimed(
    api,
    request,
    () => Promise.resolve({ report: {} }),
    quiet,
  );
  assertEquals(out, "failed");
  assertEquals(calls.map((c) => c.path.split("/").pop()), ["complete", "fail"]);
});

Deno.test("runClaimedDetailed returns the pipeline error for the run log", async () => {
  const { api } = fakeApi(() => new Response("{}", { status: 200 }));
  const r = await runClaimedDetailed(
    api,
    request,
    () => Promise.reject(new Error("HTTP 429: slow down")),
    quiet,
  );
  assertEquals(r, { outcome: "failed", error_message: "HTTP 429: slow down" });
});

Deno.test("run log: engine from the first answered call, totals, markdown and post", async () => {
  const usage = {
    calls: [
      {
        provider: "compatible",
        model: "m1",
        label: "section:a",
        status: "error",
        error: "HTTP 429: x",
        latency_ms: 900,
        input_tokens: 0,
        cached_input_tokens: 0,
        output_tokens: 0,
      },
      {
        provider: "openrouter",
        model: "x:free",
        label: "section:a",
        status: "ok",
        latency_ms: 12000,
        retries: 1,
        input_tokens: 100,
        cached_input_tokens: 0,
        output_tokens: 50,
      },
    ],
    steps: [{ step: "fact_pack", started_at: "2026-12-09T18:00:00Z", duration_ms: 3000, status: "ok" }],
    failed_call_count: 1,
    input_tokens: 100,
    cached_input_tokens: 20,
    output_tokens: 50,
    estimated_cost_usd: 0,
  };
  const log = buildRunLog({
    request,
    outcome: { outcome: "complete" },
    startedAt: new Date("2026-12-09T18:00:00Z"),
    finishedAt: new Date("2026-12-09T18:01:00Z"),
    fixtureMode: false,
    configured: { provider: "compatible", model: "m1" },
    usage,
    runUrl: "https://github.com/o/r/actions/runs/1",
  });
  assertEquals(log.provider, "openrouter");
  assertEquals(log.model, "x:free");
  assertEquals(log.duration_ms, 60_000);
  assertEquals(log.llm_call_count, 2);
  assertEquals(log.llm_failed_call_count, 1);
  assertEquals(log.llm_retry_count, 1);
  assertEquals(log.input_tokens, 120);
  const md = runLogMarkdown(log);
  assertEquals(md.includes("## Deep Dive AAPL: complete"), true);
  assertEquals(md.includes("| fact_pack | ok | 3.0 s |"), true);
  assertEquals(md.includes("HTTP 429: x"), true);

  const { api, calls } = fakeApi(() => new Response("{}", { status: 201 }));
  assertEquals(await postRunLog(api, log, quiet), true);
  assertEquals(calls[0].path, `/internal/jobs/${JOB}/run-log`);
  assertEquals(calls[0].body.outcome, "complete");
});

Deno.test("run log: fixture runs name the fixture engine; a failed post never throws", async () => {
  const log = buildRunLog({
    request,
    outcome: { outcome: "failed", error_message: "boom" },
    startedAt: new Date(0),
    finishedAt: new Date(1000),
    fixtureMode: true,
  });
  assertEquals(log.provider, "fixture");
  assertEquals(log.steps, []);
  const { api } = fakeApi(() => new Response("no", { status: 500 }));
  assertEquals(await postRunLog(api, log, quiet), false);
});

Deno.test("wrongNumbers: a main figure that is not the printed one stops it, a check that was not done does not", () => {
  const rule = (pack: unknown) =>
    verdict(pack as Parameters<typeof verdict>[0], { strictness: "main", priced: false });
  const pack = (status: string, done = true) => ({
    fact_pack: {
      annual: [{ fiscal_year: 2025, period_end: "2025-12-31" }],
      check: { version: 1, done, figures: [{ period: "2025-FY", field: "revenue", status }] },
    },
  });
  assertEquals(wrongNumbers(pack("same"), rule), undefined);
  assertEquals(wrongNumbers(pack("not_found", false), rule), undefined);
  assertEquals(wrongNumbers({}, rule), undefined);
  assertEquals(wrongNumbers(pack("different"), rule)?.includes("(sales 2025-FY)"), true);
});
