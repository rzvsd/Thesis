// Periods against a real Postgres with the migrations applied. Only when TEST_DB_URL is set (like store_test.ts).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import postgres from "npm:postgres@3.4.5";
import type { Sql } from "../../_shared/db.ts";
import { postgresPurchaseStore } from "../billing/deep_dive_sales.ts";
import { PostgresEvaluatorStore } from "../evaluators/store_pg.ts";
import { PostgresResearchStore } from "../research/store.ts";
import { postgresEffectsStore } from "./effects/store.ts";
import { completeJob, createDeepDiveJob } from "./service.ts";
import { postgresJobsStore } from "./store.ts";
import { checkedPack, fakeDeps } from "./testdata/fakes.ts";
import fullReport from "./testdata/report-valid.json" with { type: "json" };

const url = Deno.env.get("TEST_DB_URL");

Deno.test({
  name: "postgres periods: open jobs, reuse, newest Deep Dive and payments keep each period apart",
  ignore: !url,
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = postgres(url!, {
      prepare: false,
      max: 3,
      connection: { search_path: "app, extensions, public" },
    }) as unknown as Sql;
    const store = postgresJobsStore(sql);
    const purchases = postgresPurchaseStore(sql);
    const [u, other] = [`test-period-${crypto.randomUUID()}`, `test-period-${crypto.randomUUID()}`];
    const ticker = "Z" +
      Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => String.fromCharCode(65 + n % 26)).join("");
    const now = new Date().toISOString();
    const job = (period?: string, userId = u) => ({
      id: crypto.randomUUID(),
      type: "deep_dive" as const,
      userId,
      ticker,
      period,
      createdAt: new Date().toISOString(),
    });
    const finish = async (jobId: string, period: string, isCurrent: boolean, daysLeft: number) => {
      const id = crypto.randomUUID();
      await store.createReport({
        id,
        jobId,
        type: "deep_dive",
        ticker,
        schemaVersion: "2.1",
        artifactKey: `test/${id}`,
        fingerprint: `${ticker}|2.1|${period}`,
        freshnessExpiresAt: new Date(Date.now() + daysLeft * 86_400_000).toISOString(),
        createdAt: new Date().toISOString(),
        isCurrent,
      });
      await store.markJobComplete(jobId, new Date().toISOString(), id);
      return id;
    };
    const pay = async (period?: string, orderId?: string) => {
      const id = crypto.randomUUID();
      await purchases.save({
        id,
        userId: u,
        ticker,
        period,
        tokenHash: id,
        orderId,
        isTest: false,
        purchasedAt: new Date().toISOString(),
      });
      return id;
    };
    try {
      for (const id of [u, other]) {
        await sql`insert into users (id, email, created_at) values (${id}, ${
          id + "@example.invalid"
        }, now())`;
      }
      const newest = (await store.createJob(job()))!;
      const old = (await store.createJob(job("2024-FY")))!;
      assertEquals([newest.period, old.period], [undefined, "2024-FY"]);
      assertEquals([await store.createJob(job()), await store.createJob(job("2024-FY"))], [
        undefined,
        undefined,
      ]);
      assertEquals((await store.findOpenJob(u, ticker))?.id, newest.id);
      assertEquals((await store.findOpenJob(u, ticker, "2024-FY"))?.id, old.id);
      assertEquals(await store.findOpenJob(u, ticker, "2024-Q4"), undefined);
      assertEquals((await store.findOpenRunForTicker(ticker, other))?.id, newest.id);
      assertEquals((await store.findOpenRunForTicker(ticker, other, "2024-FY"))?.id, old.id);

      const newestReport = await finish(newest.id, "2026-Q1", true, 100);
      // Stored later than the newest one, and past its expiry.
      const oldReport = await finish(old.id, "2024-FY", false, -1);
      const reuse = async (period: string, askedPeriod?: boolean) =>
        (await store.findReusableDeepDiveReport({
          ticker,
          fingerprint: `${ticker}|2.1|${period}`,
          nowIso: now,
          askedPeriod,
        }))?.id;
      assertEquals([await reuse("2024-FY", true), await reuse("2024-FY")], [oldReport, undefined]);
      assertEquals([await reuse("2026-Q1", true), await reuse("2026-Q1")], [newestReport, newestReport]);

      const latest = { ticker, schemaMajor: 2, sinceIso: new Date(0).toISOString() };
      assertEquals((await store.findLatestComparableDeepDiveReport(latest))?.id, newestReport);
      const effects = postgresEffectsStore(sql);
      assertEquals((await effects.findLatestComparableDeepDiveReport(latest))?.id, newestReport);
      const evaluators = new PostgresEvaluatorStore(() => sql);
      assertEquals((await evaluators.listCurrentDeepDivesByUser(u)).map((r) => r.id), [newestReport]);
      const research = new PostgresResearchStore(() => sql);
      assertEquals((await research.listCurrentReportsByUser(u)).map((r) => r.id), [newestReport]);

      const order = `GPA.${ticker}`;
      const [plain, quarter] = [await pay(), await pay("2025-Q4", order)];
      assertEquals(await purchases.findUnused(u, ticker), plain);
      assertEquals(await purchases.findUnused(u, ticker, "2025-Q4"), quarter);
      assertEquals(await purchases.findUnused(u, ticker, "2025-FY"), undefined);
      assertEquals(await purchases.findUnused(u, ticker, "2026-Q1"), undefined);
      assertEquals(await purchases.createPaidJob(quarter, job("2025-FY")), undefined);
      assertEquals(await purchases.createPaidJob(quarter, job()), undefined);
      const paidQuarter = (await purchases.createPaidJob(quarter, job("2025-Q4")))!;
      const paidPlain = (await purchases.createPaidJob(plain, job("2026-Q1")))!;

      // The other person's own run on another period is not in the way of a restore; one on the same period is.
      const same = (await store.createJob(job("2025-Q4", other)))!;
      await store.createJob(job("2023-FY", other));
      assertEquals(await purchases.restore(order, ticker, other), "busy");
      await store.markJobFailed(same.id, now, "x");
      assertEquals(await purchases.restore(order, ticker, other), "moved");
      assertEquals(await purchases.paidBy(order, ticker, other), {
        period: "2025-Q4",
        reportId: undefined,
      });
      const quarterReport = await finish(paidQuarter.id, "2025-Q4", false, 10);
      assertEquals(await purchases.paidBy(order, ticker, other), {
        period: "2025-Q4",
        reportId: quarterReport,
      });
      assertEquals((await purchases.findPaidJob(other, ticker, "2025-Q4"))?.job.id, paidQuarter.id);
      assertEquals(await purchases.findPaidJob(other, ticker), undefined);

      await finish(paidPlain.id, "2026-Q1", true, 10);
      assertEquals((await purchases.findPaidJob(u, ticker))?.job.id, paidPlain.id);
      assertEquals((await purchases.findPaidJob(u, ticker, "2026-Q1"))?.job.id, paidPlain.id);
      assertEquals(await purchases.findPaidJob(u, ticker, "2025-Q4"), undefined);

      // What the number check said last: broken-down runs, followers and other periods do not count.
      const run = async (more: Parameters<typeof store.createJob>[0], at: string, message?: string) => {
        const made = (await store.createJob(more))!;
        const day = `2030-01-${at}T00:00:00.000Z`;
        if (message) await store.markJobFailed(made.id, day, message);
        else await store.markJobComplete(made.id, day, quarterReport);
        return made.id;
      };
      const judged = async (...periods: Array<string | undefined>) =>
        (await store.findLastJudgedRun(ticker, periods, "100% refused."))?.id;
      const first = await run(job("2022-FY"), "01", "100% refused. Because.");
      await run(job("2022-FY"), "02", "100 x refused. No.");
      await run({ ...job("2022-FY"), followsJobId: first }, "03", "100% refused. Because.");
      const plainOne = await run(job(), "04", "100% refused. Because.");
      assertEquals([await judged("2022-FY"), await judged(undefined)], [first, plainOne]);
      assertEquals([await judged("2022-FY", undefined), await judged("2021-FY")], [plainOne, undefined]);
      const good = await run(job("2022-FY"), "05");
      assertEquals(await judged("2022-FY", undefined), good);

      const refused = await sql`insert into jobs (id, type, status, ticker, period, created_at)
        values (${crypto.randomUUID()}, 'deep_dive', 'queued', ${ticker}, '2025', now())`
        .then(() => "", (err: { constraint_name?: string }) => err.constraint_name);
      assertEquals(refused, "jobs_period_check");
    } finally {
      await sql`delete from deep_dive_purchases where ticker = ${ticker}`;
      await sql`update jobs set report_id = null where ticker = ${ticker}`;
      await sql`delete from reports where ticker = ${ticker}`;
      await sql`delete from jobs where ticker = ${ticker}`;
      await sql`delete from users where id in (${u}, ${other})`;
      await sql.end();
    }
  },
});

Deno.test({
  name: "postgres periods: one payment gives the newest period under both names, and never an older one",
  ignore: !url,
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = postgres(url!, {
      prepare: false,
      max: 3,
      connection: { search_path: "app, extensions, public" },
    }) as unknown as Sql;
    const purchases = postgresPurchaseStore(sql);
    const letters = () =>
      String.fromCharCode(...crypto.getRandomValues(new Uint8Array(8)).map((n) => 65 + n % 26));
    const tickers: string[] = [];
    const user = `test-period-${crypto.randomUUID()}`;
    try {
      await sql`insert into users (id, email, created_at) values (${user}, ${
        user + "@example.invalid"
      }, now())`;
      for (const [paid, asked] of [[undefined, "2026-Q3"], ["2026-Q3", undefined], [undefined, undefined]]) {
        const ticker = "Z" + letters();
        tickers.push(ticker);
        await sql`insert into ticker_registry (symbol, company_name, exchange, listing_status, source_feed,
            source_updated_at, last_synced_at) values (${ticker}, 'T', 'NYSE', 'active', 't', now(), now())`;
        const t = fakeDeps({
          store: postgresJobsStore(sql),
          sales: { ...fakeDeps().deps.sales, priced: () => true, purchases },
        });
        t.clock.now = new Date();
        t.deps.dailyCap = 1e6;
        t.deps.periods = () =>
          Promise.resolve({
            newest: "2026-Q3",
            has: (period) => ["2026-Q3", "2026-Q2"].includes(period),
            stale: false,
          });
        const start = async (period?: string) => {
          const res = await createDeepDiveJob(t.deps, { userId: user, ticker, period, requestId: "r" });
          return { status: res.status, body: await res.json() };
        };
        await purchases.save({
          id: crypto.randomUUID(),
          userId: user,
          ticker,
          period: paid,
          tokenHash: crypto.randomUUID(),
          isTest: false,
          purchasedAt: new Date().toISOString(),
        });
        assertEquals((await start("2026-Q2")).status, 402);
        // Two taps at once, under both names: one Deep Dive.
        const both = await Promise.all([start(asked), start(asked ? undefined : "2026-Q3")]);
        const [job] = both.map((r) => r.body.job_id).filter(Boolean);
        assertEquals(both.every((r) => !r.body.job_id || r.body.job_id === job), true);
        assertEquals(both.some((r) => r.status === 202), true);
        for (const name of [undefined, "2026-Q3"]) assertEquals((await start(name)).body.job_id, job);
        const report = {
          ...structuredClone(fullReport),
          report_id: crypto.randomUUID(),
          job_id: job,
          ticker,
          schema_version: "2.1",
          generated_at: new Date().toISOString(),
          fact_pack: checkedPack({ form: "10-Q", period_label: "2026-Q3" }),
        };
        assertEquals(
          (await completeJob(t.deps, { jobId: job, body: { report }, requestId: "r" })).status,
          200,
        );
        for (const name of [undefined, "2026-Q3"]) {
          const again = await start(name);
          assertEquals([again.status, again.body.job_id], [200, job]);
        }
        assertEquals((await start("2026-Q2")).status, 402);
      }
    } finally {
      await sql`delete from deep_dive_purchases where user_id = ${user}`;
      await sql`update jobs set report_id = null where user_id = ${user}`;
      await sql`delete from reports where ticker = any(${tickers})`;
      await sql`delete from jobs where user_id = ${user}`;
      await sql`delete from ticker_registry where symbol = any(${tickers})`;
      await sql`delete from users where id = ${user}`;
      await sql.end();
    }
  },
});
