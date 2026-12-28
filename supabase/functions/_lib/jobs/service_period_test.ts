// A Deep Dive on one quarter or one year (DECISIONS D21).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { claimJob, completeJob, createDeepDiveJob } from "./service.ts";
import { judgePayment } from "./number_check.ts";
import type { ProductId } from "../billing/products.ts";
import { checkedPack, fakeDeps, FakePurchases } from "./testdata/fakes.ts";
import type { AnalysisReport } from "./types.ts";
import fullReport from "./testdata/report-valid.json" with { type: "json" };

// The SEC's lists of a company, newest first.
const lists = (...periods: string[]) => () =>
  Promise.resolve({ newest: periods[0], has: (period: string) => periods.includes(period), stale: false });
const OUT_OF_REACH = () => Promise.resolve({ has: () => false, stale: true });

function setup(priced = false) {
  const t = fakeDeps();
  const purchases = new FakePurchases(t.store);
  t.deps.sales = { ...t.deps.sales, priced: () => priced, purchases };
  const pay = (userId: string, period?: string) =>
    purchases.save({
      id: crypto.randomUUID(),
      userId,
      ticker: "MSFT",
      period,
      tokenHash: crypto.randomUUID(),
      isTest: false,
      purchasedAt: "2026-11-25T11:00:00Z",
    });
  const start = async (userId: string, period?: unknown) => {
    const res = await createDeepDiveJob(t.deps, { userId, ticker: "MSFT", period, requestId: "r" });
    return { status: res.status, body: await res.json() };
  };
  const finish = async (
    jobId: string,
    period: string,
    older = false,
    extra: Record<string, unknown> = {},
  ) => {
    const report = {
      ...structuredClone(fullReport as unknown as AnalysisReport),
      report_id: crypto.randomUUID(),
      job_id: jobId,
      ticker: "MSFT",
      schema_version: "2.1",
      fact_pack: {
        ...checkedPack({ form: "10-K", period_label: period }),
        as_of: { period, filed: "2024-11-01", older },
      },
    };
    const res = await completeJob(t.deps, { jobId, body: { report, ...extra }, requestId: "r" });
    await res.body?.cancel();
    await Promise.all(t.pending);
    return { status: res.status, report: t.store.reports.get(report.report_id) };
  };
  return { ...t, purchases, pay, start, finish };
}

Deno.test("period: malformed is 422, unknown for the company is 422, nothing starts", async () => {
  const t = setup();
  for (const bad of ["2025", "2025-Q5", "", 2025]) {
    assertEquals((await t.start("u1", bad)).body.error, "validation_failed");
  }
  t.deps.periods = lists();
  const res = await t.start("u1", "2030-Q1");
  assertEquals([res.status, res.body.error], [422, "period_not_available"]);
  assertEquals(res.body.error_message, "MSFT has no report for Q1 2030 that a Deep Dive can be made from.");
  assertEquals([t.store.jobs.size, t.runner.dispatched.length], [0, 0]);
  // The newest one needs no such check.
  assertEquals((await t.start("u1")).status, 202);
});

Deno.test("period: two years of one company run side by side, each once, and the runner hears which", async () => {
  const t = setup();
  const a = await t.start("u1", "2025-FY");
  const b = await t.start("u1", "2024-fy");
  const newest = await t.start("u1");
  assertEquals([a, b, newest].map((r) => [r.status, r.body.period]), [
    [202, "2025-FY"],
    [202, "2024-FY"],
    [202, null],
  ]);
  assertEquals((await t.start("u1", "2024-FY")).body.job_id, b.body.job_id);
  // Another person waits on the run of the same period only.
  const follower = await t.start("u2", "2024-FY");
  assertEquals((await t.store.getJob(follower.body.job_id))?.followsJobId, b.body.job_id);
  assertEquals(t.runner.dispatched.length, 3);

  const claim = async (id: string) =>
    (await (await claimJob(t.deps, { jobId: id, requestId: "r" })).json()).analysis_request;
  assertEquals((await claim(b.body.job_id)).period, "2024-FY");
  assertEquals("period" in await claim(newest.body.job_id), false);
});

Deno.test("an older period is stored apart from the newest one and changes nothing around it", async () => {
  const t = setup();
  t.store.coverage.set("MSFT", "2026-Q1");
  const job = await t.start("u1", "2024-FY");
  const waiting = await t.start("u2", "2024-FY");
  const done = await t.finish(job.body.job_id, "2024-FY", true);
  assertEquals([done.status, done.report?.isCurrent, done.report?.fingerprint], [
    200,
    false,
    "MSFT|2.1|2024-FY",
  ]);
  const copy = (await t.store.getJob(waiting.body.job_id))!;
  assertEquals([copy.status, t.store.reports.get(copy.reportId!)?.isCurrent], ["complete", false]);
  assertEquals([t.effects.applied.length, t.effects.alerts], [0, 0]);
  assertEquals(t.effects.audits.includes("job.complete"), true);

  // Years later it is still the answer for that period, and never the answer for the newest one.
  t.clock.now = new Date("2029-01-01T00:00:00Z");
  t.deps.newestReportFiledAt = () => Promise.resolve("2028-11-01T00:00:00Z");
  const again = await t.start("u3", "2024-FY");
  assertEquals(again.status, 200);
  assertEquals(t.store.reports.get(again.body.report_id)?.isCurrent, false);
  assertEquals(t.effects.applied.length, 0);
  t.store.coverage.set("MSFT", "2024-FY");
  assertEquals((await t.start("u3")).status, 202);
});

Deno.test("a report that was the newest once is copied as an older one after the next report", async () => {
  const t = setup();
  t.store.coverage.set("MSFT", "2026-Q1");
  const job = await t.start("u1", "2026-Q1");
  assertEquals((await t.finish(job.body.job_id, "2026-Q1")).report?.isCurrent, true);
  assertEquals([t.effects.applied.length, t.effects.alerts], [1, 1]);
  const copied = async (user: string) => {
    const res = await t.start(user, "2026-Q1");
    assertEquals(res.status, 200);
    return t.store.reports.get(res.body.report_id)?.isCurrent;
  };
  assertEquals(await copied("u2"), true);
  // ticker_coverage does not know the next report yet, the SEC does.
  t.deps.newestReportFiledAt = () => Promise.resolve("2026-11-26T00:00:00Z");
  assertEquals(await copied("u3"), false);
  t.deps.newestReportFiledAt = () => Promise.resolve(undefined);
  t.store.coverage.set("MSFT", "2026-Q2");
  assertEquals(await copied("u4"), false);
  assertEquals([t.effects.applied.length, t.runner.dispatched.length], [2, 1]);
});

Deno.test("a report from before the figures were fixed is not reused for a period, also not on a closed build list", async () => {
  const t = setup();
  const job = await t.start("u1", "2025-FY");
  await t.finish(job.body.job_id, "2025-FY");
  t.deps.config = { ...t.deps.config, figuresFixedAt: "2026-11-25T13:00:00Z" };
  t.deps.config.buildTickers = ["AAPL"];
  assertEquals((await t.start("u2", "2025-FY")).status, 403);
  t.deps.config.buildTickers = ["*"];
  assertEquals((await t.start("u2", "2025-FY")).status, 202);
});

Deno.test("a report on another period than asked fails the job and those that wait on it", async () => {
  const t = setup();
  const job = await t.start("u1", "2024-FY");
  const waiting = await t.start("u2", "2024-FY");
  assertEquals((await t.finish(job.body.job_id, "2025-FY")).status, 422);
  assertEquals([t.store.reports.size, t.artifacts.objects.size], [0, 0]);
  for (const id of [job.body.job_id, waiting.body.job_id]) {
    assertEquals((await t.store.getJob(id))?.status, "failed");
  }
  // Made-up test data is on no period: it is stored, for this person only, and never as the newest.
  const test = await t.start("u1", "2024-FY");
  const stored = await t.finish(test.body.job_id, "2025-FY", false, { test_data: true });
  assertEquals([stored.status, stored.report?.isCurrent, stored.report?.fingerprint], [
    200,
    false,
    undefined,
  ]);
});

Deno.test("on sale: one payment opens one period, for good", async () => {
  const t = setup(true);
  const refused = await t.start("u1", "2025-FY");
  assertEquals([refused.status, refused.body.error_message], [
    402,
    "The MSFT 2025 Deep Dive has not been paid for yet.",
  ]);
  await t.pay("u1", "2025-FY");
  assertEquals((await t.start("u1", "2024-FY")).status, 402);
  assertEquals((await t.start("u1", "2025-Q4")).status, 402);
  assertEquals((await t.start("u1")).status, 402);
  const job = await t.start("u1", "2025-FY");
  assertEquals(job.status, 202);
  await t.finish(job.body.job_id, "2025-FY");
  // The newest one is that same Deep Dive, as long as it is the newest.
  t.store.coverage.set("MSFT", "2025-FY");
  assertEquals((await t.start("u1")).body.job_id, job.body.job_id);

  t.store.coverage.set("MSFT", "2026-Q1");
  t.deps.newestReportFiledAt = () => Promise.resolve("2027-02-01T00:00:00Z");
  t.deps.periods = OUT_OF_REACH;
  t.clock.now = new Date("2029-01-01T00:00:00Z");
  const again = await t.start("u1", "2025-FY");
  assertEquals([again.status, again.body.job_id], [200, job.body.job_id]);
  assertEquals((await t.start("u1")).status, 402);
});

Deno.test("on sale: a payment without a period fits the newest one, and stays good for the period it gave", async () => {
  const t = setup(true);
  t.store.coverage.set("MSFT", "2026-Q1");
  await t.pay("u1");
  assertEquals((await t.start("u1", "2025-FY")).status, 402);
  const job = await t.start("u1", "2026-Q1");
  assertEquals(job.status, 202);
  await t.finish(job.body.job_id, "2026-Q1");
  assertEquals((await t.start("u1")).body.job_id, job.body.job_id);
  t.store.coverage.set("MSFT", "2026-Q2");
  assertEquals((await t.start("u1", "2026-Q1")).body.job_id, job.body.job_id);
  assertEquals((await t.start("u1")).status, 402);
});

Deno.test("on sale: nobody pays for a period while the SEC cannot be asked whether it exists", async () => {
  const t = setup(true);
  t.deps.periods = OUT_OF_REACH;
  const res = await t.start("u1", "2025-FY");
  assertEquals([res.status, res.body.error], [503, "sec_unavailable"]);
  assertEquals((await t.start("u1")).status, 402);
  const free = setup();
  free.deps.periods = OUT_OF_REACH;
  assertEquals((await free.start("u1", "2025-FY")).status, 202);
});

Deno.test("on sale: one newest period, asked for and paid for by name or without, while ticker_coverage lags", async () => {
  const shop = () => {
    const t = setup(true);
    t.store.coverage.set("MSFT", "2026-Q2");
    t.deps.periods = lists("2026-Q3", "2026-Q2", "2025-FY");
    return t;
  };
  for (const [paid, asked] of [[undefined, "2026-Q3"], ["2026-Q3", undefined]]) {
    const t = shop();
    await t.pay("u1", paid);
    // Never spent on an older one.
    assertEquals((await t.start("u1", "2026-Q2")).status, 402);
    const job = await t.start("u1", asked);
    assertEquals([job.status, job.body.period], [202, "2026-Q3"]);
    // Running, and ready: the same one under both names.
    for (const name of [paid, asked]) {
      assertEquals((await t.start("u1", name)).body.job_id, job.body.job_id);
    }
    await t.finish(job.body.job_id, "2026-Q3");
    for (const name of [paid, asked]) {
      const again = await t.start("u1", name);
      assertEquals([again.status, again.body.job_id], [200, job.body.job_id]);
    }
    assertEquals((await t.start("u1", "2025-FY")).status, 402);
  }
  // Started without a period, then asked for by name.
  const t = shop();
  await t.pay("u1");
  const job = await t.start("u1");
  assertEquals([job.status, job.body.period], [202, null]);
  assertEquals((await t.start("u1", "2026-Q3")).body.job_id, job.body.job_id);
  await t.finish(job.body.job_id, "2026-Q3");
  assertEquals((await t.start("u1", "2026-Q3")).body.job_id, job.body.job_id);
});

Deno.test("on sale: a newer report without a period of its own does not end what was paid for", async () => {
  const t = setup(true);
  t.deps.periods = lists("2026-FY");
  await t.pay("u1");
  const job = await t.start("u1");
  await t.finish(job.body.job_id, "2026-FY");
  t.deps.newestReportFiledAt = () => Promise.resolve("2028-01-01T00:00:00Z");
  assertEquals((await t.start("u1")).body.job_id, job.body.job_id);
  t.deps.periods = lists("2027-Q1", "2026-FY");
  assertEquals((await t.start("u1")).status, 402);
});

Deno.test("on sale: what was paid for by name is not the newest one after a report that only the SEC knows", async () => {
  const t = setup(true);
  t.store.coverage.set("MSFT", "2026-Q2");
  t.deps.periods = OUT_OF_REACH;
  await t.pay("u1", "2026-Q2");
  t.deps.periods = lists("2026-Q2");
  const job = await t.start("u1", "2026-Q2");
  await t.finish(job.body.job_id, "2026-Q2");
  t.deps.periods = OUT_OF_REACH;
  assertEquals((await t.start("u1")).body.job_id, job.body.job_id);
  // Too old to be reused by others, and a newer report is out.
  t.clock.now = new Date("2029-01-01T00:00:00Z");
  t.deps.newestReportFiledAt = () => Promise.resolve("2028-11-01T00:00:00Z");
  assertEquals((await t.start("u1")).status, 402);
  assertEquals((await t.start("u1", "2026-Q2")).body.job_id, job.body.job_id);
});

Deno.test("someone who waits by name on a run on the newest one gets that period or nothing", async () => {
  for (const [made, status] of [["2026-Q3", "complete"], ["2026-Q4", "failed"]]) {
    const t = setup();
    t.deps.periods = lists("2026-Q3");
    const run = await t.start("u1");
    const waiting = await t.start("u2", "2026-Q3");
    assertEquals((await t.store.getJob(waiting.body.job_id))?.followsJobId, run.body.job_id);
    await t.finish(run.body.job_id, made);
    assertEquals((await t.store.getJob(waiting.body.job_id))?.status, status);
  }
});

Deno.test("no period asked: a report on the fourth quarter is not the newest one, the year is", async () => {
  const t = setup();
  const quarter = await t.start("u1", "2025-Q4");
  await t.finish(quarter.body.job_id, "2025-Q4");
  t.deps.periods = lists("2025-FY", "2025-Q4");
  assertEquals((await t.start("u2")).status, 202);
  assertEquals((await t.start("u2", "2025-Q4")).status, 200);
});

Deno.test("update prices: a newer period than the ones they have is an update, only while switched on", async () => {
  const t = setup(true);
  t.deps.periods = lists("2026-Q3", "2026-Q2", "2025-FY", "2024-FY");
  const product = async (period?: string, user = "u1") => (await t.start(user, period)).body.product;
  await t.pay("u1", "2025-FY");
  await t.finish((await t.start("u1", "2025-FY")).body.job_id, "2025-FY", true);
  assertEquals(await product("2026-Q2"), "deep_dive");
  t.deps.sales.updatePrices = () => true;
  assertEquals([await product("2026-Q2"), await product(), await product("2024-FY")], [
    "deep_dive_update_quarter",
    "deep_dive_update_quarter",
    "deep_dive",
  ]);
  assertEquals(await product("2026-Q2", "u2"), "deep_dive");

  // The payment itself is held against the same rule, also after the prices were switched off again.
  t.deps.sales.updatePrices = () => false;
  const judge = async (user: string, period: string | undefined, as: ProductId) =>
    "same" in await judgePayment(t.deps, user, "MSFT", period, as);
  assertEquals(await judge("u1", "2026-Q2", "deep_dive_update_quarter"), true);
  assertEquals(await judge("u1", undefined, "deep_dive_update_quarter"), true);
  assertEquals(await judge("u1", "2026-Q2", "deep_dive_update_year"), false);
  assertEquals(await judge("u1", "2024-FY", "deep_dive_update_year"), false);
  assertEquals(await judge("u2", "2026-Q2", "deep_dive_update_quarter"), false);
  assertEquals(await judge("u1", "2026-Q2", "deep_dive"), true);
});
