import { assertEquals } from "jsr:@std/assert@1.0.13";
import { freeTickers } from "../billing/deep_dive_sales.ts";
import {
  completeJob,
  createDeepDiveJob,
  failJob,
  getDeepDiveJob,
  isBuildAllowed,
  parseBuildTickers,
} from "./service.ts";
import { judgePayment, notOffered } from "./number_check.ts";
import { storedKind } from "./wiring.ts";
import { checkedPack, fakeDeps, FakePurchases } from "./testdata/fakes.ts";
import type { AnalysisReport } from "./types.ts";
import fullReport from "./testdata/report-valid.json" with { type: "json" };

function onSale() {
  const t = fakeDeps();
  const purchases = new FakePurchases(t.store);
  t.deps.sales = { ...t.deps.sales, priced: (ticker) => ticker !== "AAPL", purchases };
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
  const finish = (jobId: string, extra: Record<string, unknown> = {}, change: Record<string, unknown> = {}) =>
    completeJob(t.deps, {
      jobId,
      body: {
        report: {
          ...structuredClone(fullReport as unknown as AnalysisReport),
          report_id: crypto.randomUUID(),
          job_id: jobId,
          ticker: "MSFT",
          schema_version: "2.1",
          fact_pack: checkedPack(),
          ...change,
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

Deno.test("on sale: a new buyer gets a Deep Dive with the chapter the screen promises, who paid keeps the old one", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  const job = await t.start("u1", "MSFT");
  await t.finish(job.body.job_id, {}, { fact_pack: { ...checkedPack(), customers: undefined } });
  assertEquals((await t.start("u1", "MSFT")).body.job_id, job.body.job_id);
  await t.pay("u2", "MSFT");
  assertEquals((await t.start("u2", "MSFT")).status, 202);
  assertEquals(t.runner.dispatched.length, 2);
});

Deno.test("a symbol that moved to another company: the old company's Deep Dive is not handed out", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  await t.finish((await t.start("u1", "MSFT")).body.job_id);
  t.clock.now = new Date("2026-11-28T12:00:00Z");
  t.deps.symbolMovedAt = () => Promise.resolve("2026-11-27T00:00:00.000Z");
  await t.pay("u2", "MSFT");
  assertEquals((await t.start("u2", "MSFT")).status, 202);
  assertEquals(t.runner.dispatched.length, 2);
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

Deno.test("on sale: numbers that were not checked or differ are not delivered, and the payment stays good", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  const good = checkedPack();
  const wrong = {
    ...good,
    annual: [{ fiscal_year: 2025, period_end: "2025-12-31", net_income: 10 }],
    check: {
      ...good.check,
      figures: [
        { period: "2025-FY", field: "revenue", status: "different", ours: 100, printed: 90 },
        good.check.figures[1],
      ],
    },
  };
  for (
    const [fact_pack, words] of [
      [{ ...good, check: undefined }, "could not open the company's report"],
      [
        { ...good, check: { ...good.check, done: false, why: "sec_refused" } },
        "could not open the company's report",
      ],
      [{ ...good, check: { version: 9 } }, "could not open the company's report"],
      [wrong, "not the ones in the company's report (sales 2025-FY)"],
      [undefined, "could not open the company's report"],
    ] as const
  ) {
    const job = await t.start("u1", "MSFT");
    // The same payment starts the next try.
    assertEquals(job.status, 202);
    assertEquals((await t.finish(job.body.job_id, {}, { fact_pack })).status, 422);
    const failed = await t.store.getJob(job.body.job_id);
    assertEquals([failed?.status, failed?.errorMessage?.includes(words)], ["failed", true]);
  }
  assertEquals(t.store.reports.size, 0);
  const job = await t.start("u1", "MSFT");
  assertEquals((await t.finish(job.body.job_id)).status, 200);
});

Deno.test("a free company: numbers that were not checked are delivered, wrong ones are not; neither is sold later", async () => {
  const t = onSale();
  let priced = false;
  t.deps.sales = { ...t.deps.sales, priced: () => priced };
  const { check: _check, ...unchecked } = checkedPack();
  const first = await t.start("u1", "MSFT");
  assertEquals((await t.finish(first.body.job_id, {}, { fact_pack: unchecked })).status, 200);
  assertEquals((await t.start("u2", "MSFT")).status, 200);
  // Now it costs money: the stored one is not handed to somebody who pays.
  priced = true;
  await t.pay("u3", "MSFT");
  assertEquals((await t.start("u3", "MSFT")).status, 202);
});

Deno.test("a free Deep Dive whose main numbers nobody confirmed: once it costs money, it is not offered", async () => {
  const t = onSale();
  let priced = false;
  t.deps.sales = { ...t.deps.sales, priced: () => priced };
  const free = await t.start("u1", "MSFT");
  assertEquals((await t.finish(free.body.job_id, {}, { fact_pack: pages("not_found") })).status, 200);
  priced = true;
  const res = await t.start("u2", "MSFT");
  assertEquals([res.status, res.body.error], [403, "deep_dive_not_available"]);
  assertEquals((await notOffered(t.deps, "MSFT", undefined))?.status, 403);
});

Deno.test("on sale: a Deep Dive on test data does not use up the payment", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  const job = await t.start("u1", "MSFT");
  assertEquals((await t.finish(job.body.job_id, { test_data: true })).status, 422);
  assertEquals((await t.start("u1", "MSFT")).status, 202);
});

const pages = (status: string) => {
  const good = checkedPack({ form: "10-Q", period_label: "2026-Q2" });
  const figures = [{ ...good.check.figures[0], status }, ...good.check.figures.slice(1)];
  return { ...good, check: { ...good.check, figures } };
};

Deno.test("on sale: nobody is asked to pay for what the check refused, until something changed", async () => {
  const t = onSale();
  t.deps.periods = () =>
    Promise.resolve({ newest: "2026-Q2", has: (period) => /^2026-Q[12]$/.test(period), stale: false });
  const ask = async (userId: string, period?: string) => {
    const res = await createDeepDiveJob(t.deps, { userId, ticker: "MSFT", period, requestId: "r" });
    const { error, error_message } = await res.json();
    const offer = await notOffered(t.deps, "MSFT", period);
    // The screen that sells and POST /jobs say the same.
    assertEquals(offer && await offer.json(), res.status === 402 ? undefined : { error, error_message });
    return [res.status, error, error_message];
  };
  const forSale = async (period?: string) => (await ask("u2", period))[0] === 402;
  await t.pay("u1", "MSFT");
  const refuse = async (fact_pack: unknown) => {
    const job = await t.start("u1", "MSFT");
    assertEquals([job.status, (await t.finish(job.body.job_id, {}, { fact_pack })).status], [202, 422]);
  };
  await refuse(pages("not_found"));
  const no = [
    403,
    "deep_dive_not_available",
    "This Deep Dive is not for sale now: we could not confirm its main numbers in the company's report.",
  ];
  // Under both names of the newest one; another period is another Deep Dive.
  assertEquals([await ask("u2"), await ask("u2", "2026-Q2")], [no, no]);
  assertEquals(await forSale("2026-Q1"), true);
  assertEquals((await ask("u2", "2019-FY")).slice(0, 2), [422, "period_not_available"]);

  // A run that broke down says nothing about the numbers. Weeks go by: still not for sale.
  const broken = await t.start("u1", "MSFT");
  await failJob(t.deps, { jobId: broken.body.job_id, errorMessage: "stopped", requestId: "r" });
  t.clock.now = new Date("2026-12-20T12:00:00Z");
  assertEquals(await forSale(), false);
  // Our rules changed after it.
  t.deps.config = { ...t.deps.config, figuresFixedAt: "2026-12-01T00:00:00Z" };
  assertEquals(await forSale(), true);
  t.deps.config = { ...t.deps.config, figuresFixedAt: undefined };
  // The company published a newer report.
  t.deps.newestReportFiledAt = () => Promise.resolve("2026-12-10T21:00:00Z");
  assertEquals(await forSale(), true);
  t.deps.newestReportFiledAt = () => Promise.resolve(undefined);
  assertEquals(await forSale(), false);

  // A report that could not be opened: the day after it may be tried again.
  await refuse(undefined);
  assertEquals(
    (await ask("u2"))[2],
    "This Deep Dive is not for sale now: the company's report can't be opened at the SEC. Try again tomorrow.",
  );
  t.clock.now = new Date("2026-12-21T12:00:00Z");
  assertEquals(await forSale(), true);

  // Who paid can always try again, and once it works it is for sale again.
  await refuse(pages("not_found"));
  assertEquals(await forSale(), false);
  t.clock.now = new Date("2026-12-21T13:00:00Z");
  const job = await t.start("u1", "MSFT");
  assertEquals((await t.finish(job.body.job_id, {}, { fact_pack: pages("same") })).status, 200);
  assertEquals(await forSale(), true);
});

const NEWEST = { newest: "2026-Q2", has: (p: string) => /^2026-Q[12]$/.test(p), stale: false };

Deno.test("on sale: a request in the moment the payment is tied to its job gets that job, not a 402", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  // The first request ties the payment right after the second one has looked for an open job.
  let first: Awaited<ReturnType<typeof t.start>> | undefined;
  const look = t.purchases.findUnused.bind(t.purchases);
  let looks = 0;
  t.purchases.findUnused = async (...asked) => {
    if (looks++ === 0) first = await t.start("u1", "MSFT");
    return await look(...asked);
  };
  const second = await t.start("u1", "MSFT");
  assertEquals([first?.status, second.status, second.body.job_id], [202, 202, first?.body.job_id]);

  // The same when the first one was ready at once (a stored report).
  assertEquals((await t.finish(second.body.job_id)).status, 200);
  await t.pay("u2", "MSFT");
  looks = 0;
  t.purchases.findUnused = async (...asked) => {
    if (looks++ === 0) first = await t.start("u2", "MSFT");
    return await look(...asked);
  };
  const again = await t.start("u2", "MSFT");
  assertEquals([first?.status, again.status, again.body.job_id], [200, 200, first?.body.job_id]);
  assertEquals(t.runner.dispatched.length, 1);
});

Deno.test("on sale: the newest one is not sold while a newer report has no numbers yet; by its name it is", async () => {
  const t = onSale();
  t.deps.periods = () => Promise.resolve(NEWEST);
  t.deps.numbersBehind = () => Promise.resolve(true);
  const words = "This Deep Dive is not for sale now: " +
    "the SEC does not have the numbers of this report yet. Try again tomorrow.";
  const asked = await t.start("u1", "MSFT");
  assertEquals([asked.status, asked.body.error_message], [403, words]);
  assertEquals((await (await notOffered(t.deps, "MSFT", undefined))!.json()).error_message, words);
  assertEquals(await notOffered(t.deps, "MSFT", "2026-Q2"), undefined);
  // Who has paid is not held up.
  await t.pay("u2", "MSFT");
  const job = await t.start("u2", "MSFT");
  assertEquals([job.status, (await t.finish(job.body.job_id, {}, { fact_pack: pages("same") })).status], [
    202,
    200,
  ]);
  // That one is stored now, and it is still not the newest report.
  assertEquals((await t.start("u1", "MSFT")).status, 403);
});

Deno.test("on sale: after a correction of our figures the buyer gets a new one for free, or keeps the old one", async () => {
  const t = onSale();
  t.deps.periods = () => Promise.resolve(NEWEST);
  await t.pay("u1", "MSFT");
  const pack = { fact_pack: pages("same") };
  const old = (await t.start("u1", "MSFT")).body.job_id;
  await t.finish(old, {}, pack);
  t.deps.config = { ...t.deps.config, figuresFixedAt: "2026-11-26T00:00:00Z" };
  // Before that moment nothing is made again: it would be from before it too.
  assertEquals((await t.start("u1", "MSFT")).body.job_id, old);

  t.clock.now = new Date("2026-11-27T12:00:00Z");
  t.runner.fail = true;
  const kept = await t.start("u1", "MSFT");
  assertEquals([kept.status, kept.body.job_id], [200, old]);
  t.runner.fail = false;
  // Not tried again on the same day.
  assertEquals((await t.start("u1", "MSFT")).body.job_id, old);
  t.clock.now = new Date("2026-11-28T12:00:01Z");
  const made = await t.start("u1", "MSFT");
  assertEquals([made.status, made.body.period], [202, "2026-Q2"]);
  assertEquals((await t.finish(made.body.job_id, {}, pack)).status, 200);
  for (let i = 0; i < 2; i++) {
    const res = await t.start("u1", "MSFT");
    assertEquals([res.status, res.body.job_id], [200, made.body.job_id]);
  }
  assertEquals([t.purchases.rows.length, t.runner.dispatched.length], [1, 2]);
});

Deno.test("on sale: a paid Deep Dive is not held back by the shared daily limit, and leaves the free places alone", async () => {
  const t = onSale();
  t.deps.dailyCap = 1;
  assertEquals((await t.start("u1", "AAPL")).status, 202);
  assertEquals((await t.start("u2", "AAPL")).status, 202); // waits on the first one
  await t.pay("u3", "MSFT");
  const job = await t.start("u3", "MSFT");
  assertEquals([job.status, t.store.dispatches.get("2026-11-25")], [202, 1]);

  // A paid one that keeps failing has three tries a day of its own, then it needs a shared place like all others.
  let last = job;
  await failJob(t.deps, { jobId: job.body.job_id, errorMessage: "Stopped.", requestId: "r" });
  const seen = await (await getDeepDiveJob(t.deps, { userId: "u3", jobId: job.body.job_id })).json();
  assertEquals(
    seen.error_message,
    "Stopped. Your payment stays valid: you can start it again without paying.",
  );
  for (let i = 0; i < 3; i++) {
    await failJob(t.deps, { jobId: last.body.job_id, errorMessage: "stopped", requestId: "r" });
    last = await t.start("u3", "MSFT");
  }
  assertEquals([last.status, last.body.error_message], [
    503,
    "Deep Dives are busy today. Please try again tomorrow. " +
    "Your payment stays valid: you can start it again without paying.",
  ]);
});

Deno.test("sales switched off again: a waiting payment keeps its owner out of the free limit and stays unused", async () => {
  const t = onSale();
  t.store.tiers.set("u1", "FREE");
  const limited = Deno.env.get("DEEP_DIVE_FREE_DAILY_LIMIT");
  Deno.env.set("DEEP_DIVE_FREE_DAILY_LIMIT", "1");
  try {
    await t.pay("u1", "MSFT");
    t.deps.sales = { ...t.deps.sales, priced: () => false };
    assertEquals((await t.start("u1", "AAPL")).status, 202);
    const other = await t.start("u1", "FAIL");
    assertEquals([other.status, other.body.error_message], [
      403,
      "You can get one new Deep Dive a day. Please try again tomorrow.",
    ]);
    assertEquals((await t.start("u1", "MSFT")).status, 202);
    assertEquals(t.purchases.rows[0].jobId, undefined);
  } finally {
    if (limited === undefined) Deno.env.delete("DEEP_DIVE_FREE_DAILY_LIMIT");
    else Deno.env.set("DEEP_DIVE_FREE_DAILY_LIMIT", limited);
  }
});

Deno.test("a company that left the exchange: what was paid for opens and starts, nothing new is sold", async () => {
  const t = onSale();
  await t.pay("u1", "MSFT");
  const job = await t.start("u1", "MSFT");
  await t.finish(job.body.job_id, {}, { fact_pack: pages("same") });
  await t.pay("u2", "MSFT");
  t.purchases.rows.push({
    ...t.purchases.rows[0],
    jobId: undefined,
    id: "old",
    tokenHash: "old",
    userId: "u4",
    period: "2024-FY",
  });
  t.store.tickers.delete("MSFT");
  t.deps.periods = () => Promise.resolve({ has: () => false, stale: false });
  for (const priced of [true, false]) {
    t.deps.sales = { ...t.deps.sales, priced: () => priced };
    assertEquals((await t.start("u1", "MSFT")).body.job_id, job.body.job_id);
    assertEquals((await t.start("u3", "MSFT")).status, 404);
  }
  assertEquals((await t.start("u2", "MSFT")).status, 200);
  const ask = async (period: string) =>
    (await createDeepDiveJob(t.deps, { userId: "u4", ticker: "MSFT", period, requestId: "r" })).status;
  assertEquals([await ask("2023-FY"), await ask("2024-FY")], [404, 202]);
});

Deno.test("a new payment: kept only for what is sold and what the person does not have", async () => {
  const t = onSale();
  t.deps.periods = () => Promise.resolve(NEWEST);
  const judge = async (user: string, ticker: string, period?: string) => {
    const answer = await judgePayment(t.deps, user, ticker, period);
    return "refused" in answer
      ? [answer.refused.status, ...Object.values(await answer.refused.json())]
      : answer.same.names;
  };
  const back = "Google gives this payment back in about three days.";
  assertEquals(await judge("u1", "MSFT"), [undefined, "2026-Q2"]);
  assertEquals(await judge("u1", "MSFT", "2026-Q1"), ["2026-Q1"]);
  assertEquals(await judge("u1", "AAPL"), [
    409,
    "already_paid",
    `Deep Dives on this company are free. ${back}`,
  ]);
  assertEquals((await judge("u1", "ZZZZ"))[0], 409);
  assertEquals((await judge("u1", "MSFT", "1999-FY"))[0], 409);
  // The SEC does not answer: no reason to send the money back.
  t.deps.periods = () => Promise.resolve({ has: () => false, stale: true });
  assertEquals(await judge("u1", "MSFT", "1999-FY"), ["1999-FY"]);
  t.deps.periods = () => Promise.resolve(NEWEST);

  await t.pay("u1", "MSFT");
  const job = await t.start("u1", "MSFT");
  await t.finish(job.body.job_id, {}, { fact_pack: pages("same") });
  // Under both names of the newest one, and only for this person.
  const mine = [409, "already_paid", `You already have this Deep Dive. ${back}`];
  assertEquals([await judge("u1", "MSFT"), await judge("u1", "MSFT", "2026-Q2")], [mine, mine]);
  assertEquals(await judge("u1", "MSFT", "2026-Q1"), ["2026-Q1"]);
  assertEquals(await judge("u2", "MSFT"), [undefined, "2026-Q2"]);
  // Newer results are out: that is another Deep Dive.
  t.deps.periods = () => Promise.resolve({ newest: "2026-Q3", has: () => true, stale: false });
  assertEquals(await judge("u1", "MSFT"), [undefined, "2026-Q3"]);
});

Deno.test("on sale: the Deep Dive of a bank is not sold, and a payment for one goes back (finding 07)", async () => {
  const t = onSale();
  t.deps.financialKind = (ticker) => Promise.resolve(ticker === "MSFT" ? "bank" : null);
  const res = await t.start("u1", "MSFT");
  assertEquals([res.status, res.body.error], [403, "deep_dive_not_available"]);
  assertEquals((await notOffered(t.deps, "MSFT", undefined))?.status, 403);
  const judged = await judgePayment(t.deps, "u1", "MSFT", undefined);
  assertEquals("refused" in judged && judged.refused.status, 409);
  // Paid before the rule: the person still gets it.
  await t.pay("u2", "MSFT");
  assertEquals((await t.start("u2", "MSFT")).status, 202);
  // Not on sale: as before.
  t.deps.financialKind = () => Promise.resolve("bank");
  assertEquals((await t.start("u1", "AAPL")).status, 202);
});

Deno.test("on sale: nobody is asked to pay while the kind of company is not known", async () => {
  const t = onSale();
  t.deps.financialKind = () => Promise.resolve("unknown");
  assertEquals((await t.start("u1", "MSFT")).status, 503);
  // A payment that was made is not sent back for it, as for the periods.
  assertEquals("same" in await judgePayment(t.deps, "u1", "MSFT", undefined), true);
});

Deno.test("the kind of company comes from the stored copy, and an unread copy is no ordinary company", async () => {
  const kind = (row: unknown) => storedKind(() => Promise.resolve(row as never), "X");
  assertEquals(await kind({ stress: { sic: 6021 } }), "bank");
  assertEquals([await kind({ stress: { sic: 3571 } }), await kind({ stress: null })], [null, null]);
  assertEquals([await kind(undefined), await kind({})], ["unknown", "unknown"]);
  assertEquals(await storedKind(() => Promise.reject(new Error("down")), "X"), "unknown");
});
