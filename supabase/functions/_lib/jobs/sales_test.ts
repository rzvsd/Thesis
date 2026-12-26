import { assertEquals } from "jsr:@std/assert@1.0.13";
import { freeTickers } from "../billing/deep_dive_sales.ts";
import { completeJob, createDeepDiveJob, failJob, isBuildAllowed, parseBuildTickers } from "./service.ts";
import { fakeDeps, FakePurchases } from "./testdata/fakes.ts";
import type { AnalysisReport } from "./types.ts";
import fullReport from "./testdata/report-valid.json" with { type: "json" };

function onSale() {
  const t = fakeDeps();
  const purchases = new FakePurchases(t.store);
  t.deps.sales = { priced: (ticker) => ticker !== "AAPL", purchases };
  const pay = (userId: string, ticker: string) =>
    purchases.save({
      id: crypto.randomUUID(),
      userId,
      ticker,
      tokenHash: crypto.randomUUID(),
      isTest: false,
      purchasedAt: "2026-11-25T11:00:00Z",
    });
  const start = async (userId: string, ticker: string) => {
    const res = await createDeepDiveJob(t.deps, { userId, ticker, requestId: "r" });
    return { status: res.status, body: await res.json() };
  };
  const finish = (jobId: string, extra: Record<string, unknown> = {}) =>
    completeJob(t.deps, {
      jobId,
      body: {
        report: {
          ...structuredClone(fullReport as unknown as AnalysisReport),
          report_id: crypto.randomUUID(),
          job_id: jobId,
          ticker: "MSFT",
          schema_version: "2.1",
        },
        ...extra,
      },
      requestId: "r",
    });
  return { ...t, purchases, pay, start, finish };
}

Deno.test("on sale: no payment is 402 and starts nothing; the free company still starts", async () => {
  const t = onSale();
  const res = await t.start("u1", "MSFT");
  assertEquals([res.status, res.body.error], [402, "payment_required"]);
  assertEquals([t.runner.dispatched.length, t.store.jobs.size], [0, 0]);
  assertEquals((await t.start("u1", "AAPL")).status, 202);
});

Deno.test("on sale: nobody is asked to pay for a Deep Dive that cannot be made", async () => {
  const t = onSale();
  t.deps.config = { ...t.deps.config, buildTickers: ["AAPL"] };
  assertEquals((await t.start("u1", "MSFT")).body.error, "deep_dive_not_available");
});

Deno.test("on sale: one payment gives one Deep Dive, which opens again without paying", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  const job = await t.start("u1", "MSFT");
  assertEquals(job.status, 202);
  assertEquals((await t.finish(job.body.job_id)).status, 200);

  const again = await t.start("u1", "MSFT");
  assertEquals([again.status, again.body.job_id], [200, job.body.job_id]);

  // Somebody else pays too, also when the report is already there.
  assertEquals((await t.start("u2", "MSFT")).status, 402);
  await t.pay("u2", "MSFT");
  assertEquals((await t.start("u2", "MSFT")).status, 200);
  assertEquals(t.runner.dispatched.length, 1);

  // Time passing or a new report format is no reason to pay again for the same filing.
  t.store.coverage.set("MSFT", "2026-fy");
  for (const r of t.store.reports.values()) {
    r.freshnessExpiresAt = "2026-01-01T00:00:00Z";
    r.fingerprint = "MSFT|2.0|2026-FY";
  }
  assertEquals((await t.start("u1", "MSFT")).body.job_id, job.body.job_id);

  // A newer filing makes a new Deep Dive, with its own payment.
  t.store.coverage.set("MSFT", "2099-FY");
  assertEquals((await t.start("u1", "MSFT")).status, 402);
});

Deno.test("a report filed after the Deep Dive was made ends it, before ticker_coverage knows", async () => {
  const t = onSale();
  t.store.coverage.set("MSFT", "2026-Q1");
  await t.pay("u1", "MSFT");
  const job = await t.start("u1", "MSFT");
  await t.finish(job.body.job_id);
  const report = [...t.store.reports.values()][0];
  report.fingerprint = "MSFT|2.1|2026-Q1";

  // Filed before the Deep Dive was made: still the newest one.
  t.deps.newestReportFiledAt = () => Promise.resolve("2026-11-01T21:00:00.000Z");
  assertEquals((await t.start("u1", "MSFT")).body.job_id, job.body.job_id);

  // Filed a day later: the paid one is no longer the newest, and the next buyer gets a new build, not the old copy.
  t.clock.now = new Date("2026-11-28T12:00:00Z");
  t.deps.newestReportFiledAt = () => Promise.resolve("2026-11-26T21:00:00.000Z");
  assertEquals((await t.start("u1", "MSFT")).status, 402);
  await t.pay("u2", "MSFT");
  assertEquals((await t.start("u2", "MSFT")).status, 202);
  assertEquals(t.runner.dispatched.length, 2);

  // While it is free the same rule holds, but a company that may not be built keeps its older report.
  t.deps.sales = { ...t.deps.sales, priced: () => false };
  t.deps.config = { ...t.deps.config, buildTickers: ["AAPL"] };
  assertEquals((await t.start("u3", "MSFT")).status, 200);
});

Deno.test("a report made on test data is never given to anybody else", async () => {
  const t = onSale();
  t.deps.sales = { ...t.deps.sales, priced: () => false };
  const job = await t.start("u1", "MSFT");
  assertEquals((await t.finish(job.body.job_id, { test_data: true })).status, 200);
  assertEquals([...t.store.reports.values()][0].fingerprint, undefined);
  assertEquals((await t.start("u2", "MSFT")).status, 202);
  assertEquals(t.runner.dispatched.length, 2);
});

Deno.test("on sale: a Deep Dive that fails gives the payment back", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  t.runner.fail = true;
  assertEquals((await t.start("u1", "MSFT")).status, 503);
  t.runner.fail = false;
  const job = await t.start("u1", "MSFT");
  assertEquals(job.status, 202);
  await failJob(t.deps, { jobId: job.body.job_id, errorMessage: "stopped", requestId: "r" });
  assertEquals((await t.start("u1", "MSFT")).status, 202);
});

Deno.test("on sale: a payment another request used first starts nothing", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  t.purchases.createPaidJob = () => Promise.resolve(undefined);
  assertEquals((await t.start("u1", "MSFT")).status, 503);
  assertEquals([t.runner.dispatched.length, t.store.jobs.size], [0, 0]);
});

Deno.test("free companies: Apple unless told otherwise", () => {
  assertEquals(freeTickers(undefined), ["AAPL"]);
  assertEquals(freeTickers("msft, nvda"), ["MSFT", "NVDA"]);
  assertEquals(freeTickers("BRK-B"), ["BRK.B"]);
});

Deno.test("BRK-B and BRK.B are one company: one payment, one Deep Dive, one build list", async () => {
  const t = onSale();
  await t.pay("u1", "BRK.B");
  const job = await t.start("u1", "BRK-B");
  assertEquals([job.status, job.body.ticker], [202, "BRK.B"]);
  assertEquals((await t.start("u1", "brk.b")).body.job_id, job.body.job_id);
  await t.finish(job.body.job_id);
  for (const spelling of ["BRK-B", "BRK.B"]) {
    const again = await t.start("u1", spelling);
    assertEquals([again.status, again.body.job_id], [200, job.body.job_id]);
  }
  assertEquals(isBuildAllowed(parseBuildTickers("BRK-B"), "BRK.B"), true);

  // Nothing paid: the second person follows the first one's run, whichever spelling they use.
  const free = fakeDeps();
  for (const [userId, ticker] of [["u1", "BRK.B"], ["u2", "BRK-B"]]) {
    assertEquals((await createDeepDiveJob(free.deps, { userId, ticker, requestId: "r" })).status, 202);
  }
  assertEquals(free.runner.dispatched.length, 1);
});
