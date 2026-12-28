// Getting a bought Deep Dive back, and refunds, against a real Postgres with the migrations applied. Only when
// TEST_DB_URL is set (like deep_dive_sales_test.ts).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import postgres from "npm:postgres@3.4.5";
import type { Sql } from "../../_shared/db.ts";
import { completeJob, createDeepDiveJob, getDeepDiveJob } from "../jobs/service.ts";
import { postgresJobsStore } from "../jobs/store.ts";
import { checkedPack, fakeDeps } from "../jobs/testdata/fakes.ts";
import type { AnalysisReport } from "../jobs/types.ts";
import fullReport from "../jobs/testdata/report-valid.json" with { type: "json" };
import type { UserFeedbackQueueRecord } from "../research/types.ts";
import { postgresPurchaseStore, sha256 } from "./deep_dive_sales.ts";
import { markRefunded } from "./refunds.ts";
import { saveWouldPay, wouldPayId } from "./would_pay.ts";

const url = Deno.env.get("TEST_DB_URL");

async function withDb(work: (t: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const t = await setup();
  try {
    await work(t);
  } finally {
    await t.clean();
  }
}

async function setup() {
  const sql = postgres(url!, {
    prepare: false,
    max: 6,
    connection: { search_path: "app, extensions, public" },
  }) as unknown as Sql;
  const tag = `test-restore-${crypto.randomUUID()}`;
  // Tickers may hold letters only, and each test needs its own company.
  const ticker = "Z" +
    Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => String.fromCharCode(65 + n % 26)).join("");
  const [old, fresh, third] = [`${tag}-old`, `${tag}-new`, `${tag}-third`];
  for (const id of [old, fresh, third]) {
    await sql`insert into users (id, email, created_at) values (${id}, ${id + "@example.invalid"}, now())`;
  }
  await sql`insert into ticker_registry (symbol, company_name, exchange, listing_status, source_feed,
              source_updated_at, last_synced_at)
            values (${ticker}, 'Test', 'NYSE', 'active', 'test', now(), now())`;
  const purchases = postgresPurchaseStore(sql);
  const { deps } = fakeDeps({
    store: postgresJobsStore(sql),
    sales: { ...fakeDeps().deps.sales, priced: () => true, purchases },
    dailyCap: 1_000_000,
    now: () => new Date(),
  });
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(17)), (n) => n % 10).join("");
  const order = `GPA.${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}-${digits.slice(12)}`;
  const pay = async (extra: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID();
    await purchases.save({
      id,
      userId: old,
      ticker,
      tokenHash: await sha256(id),
      orderId: order,
      isTest: false,
      purchasedAt: new Date().toISOString(),
      ...extra,
    });
    return id;
  };
  const start = async (userId: string, priced = true) => {
    deps.sales = { ...deps.sales, priced: () => priced, purchases };
    const res = await createDeepDiveJob(deps, { userId, ticker, requestId: "r" });
    return { status: res.status, body: await res.json() };
  };
  const finish = async (jobId: string, pack = checkedPack()) => {
    const report = {
      ...structuredClone(fullReport as unknown as AnalysisReport),
      report_id: crypto.randomUUID(),
      job_id: jobId,
      ticker,
      schema_version: "2.1",
      fact_pack: pack,
    };
    assertEquals((await completeJob(deps, { jobId, body: { report }, requestId: "r" })).status, 200);
    return report.report_id;
  };
  // The question GET /reports/:id asks (hasReportAccessForUser in _lib/store/reports.ts).
  const canOpen = async (userId: string, reportId: string) =>
    (await sql`select 1 from jobs where user_id = ${userId} and status = 'complete' and report_id = ${reportId}`)
      .length > 0;
  const clean = async () => {
    await sql`delete from deep_dive_purchases where ticker = ${ticker}`;
    await sql`update jobs set report_id = null, follows_job_id = null where ticker = ${ticker}`;
    await sql`delete from reports where ticker = ${ticker}`;
    await sql`delete from jobs where ticker = ${ticker}`;
    await sql`delete from ticker_registry where symbol = ${ticker}`;
    await sql`delete from users where id in (${old}, ${fresh}, ${third})`;
    await sql.end();
  };
  return { sql, deps, purchases, ticker, order, old, fresh, third, pay, start, finish, canOpen, clean };
}

const options = { ignore: !url, sanitizeResources: false, sanitizeOps: false };

Deno.test({
  name: "postgres restore: the finished Deep Dive of the old ID opens for the new one, and only there",
  ...options,
  fn: () =>
    withDb(async (t) => {
      await t.pay();
      const job = await t.start(t.old);
      assertEquals(job.status, 202);
      const reportId = await t.finish(job.body.job_id);
      assertEquals((await t.start(t.fresh)).status, 402);

      assertEquals(await t.purchases.restore(t.order, "MSFT", t.fresh), "not_found");
      assertEquals(await t.purchases.restore("GPA.0000-0000-0000-00000", t.ticker, t.fresh), "not_found");
      const watched = async () =>
        (await t.sql`select user_id, state from kill_switch_rules where report_id = ${reportId}`)
          .map((r) => [r.user_id, r.state]);
      await t.sql`
        insert into kill_switch_rules (id, user_id, ticker, report_id, condition_id, condition_text, signal_type,
                                       rationale, prompt_version, state, source)
        values (${crypto.randomUUID()}, ${t.old}, ${t.ticker}, ${reportId}, 'ks_1', 'x', 'thesis_state', 'x', 'v',
                'active', 'dexter_prompt')`;
      // Older lines of the new ID for the same company stop: only those of the newest Deep Dive are watched.
      await t.sql`
        insert into kill_switch_rules (id, user_id, ticker, report_id, condition_id, condition_text, signal_type,
                                       rationale, prompt_version, state, source, created_at)
        values (${crypto.randomUUID()}, ${t.fresh}, ${t.ticker}, null, 'ks_1', 'x', 'thesis_state', 'x', 'v',
                'active', 'dexter_prompt', now() - interval '90 days')`;
      assertEquals(await t.purchases.paidBy(t.order, t.ticker, t.fresh), {
        period: undefined,
        reportId: undefined,
      });
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "moved");
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "mine");
      assertEquals(await t.purchases.paidBy(t.order, t.ticker, t.fresh), {
        period: undefined,
        reportId,
      });
      assertEquals(await watched(), [[t.fresh, "active"]]);
      const older = await t
        .sql`select state from kill_switch_rules where user_id = ${t.fresh} and report_id is null`;
      assertEquals(older.map((r) => r.state), ["inactive"]);

      const again = await t.start(t.fresh);
      assertEquals([again.status, again.body.job_id, again.body.report_id], [200, job.body.job_id, reportId]);
      assertEquals(
        (await getDeepDiveJob(t.deps, { userId: t.fresh, jobId: job.body.job_id })).status,
        200,
      );
      assertEquals([await t.canOpen(t.fresh, reportId), await t.canOpen(t.old, reportId)], [true, false]);
      // Moved, not copied: the old ID has to pay again.
      assertEquals((await t.start(t.old)).status, 402);
      // A refund stops the warning lines too.
      assertEquals(await markRefunded(t.sql, [{ orderId: t.order }]), 1);
      assertEquals(await watched(), [[t.fresh, "inactive"]]);
      await t.sql`delete from kill_switch_rules where ticker = ${t.ticker}`;
    }),
});

Deno.test({
  name: "postgres restore: an unused payment moves too, and a start of the old ID that is late gets nothing",
  ...options,
  fn: () =>
    withDb(async (t) => {
      const id = await t.pay();
      assertEquals(await t.purchases.findUnused(t.old, t.ticker), id);
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "moved");
      // The old ID had looked before the move and starts after it.
      const late = { id: crypto.randomUUID(), type: "deep_dive" as const, userId: t.old, ticker: t.ticker };
      const createdAt = new Date().toISOString();
      assertEquals(await t.purchases.createPaidJob(id, { ...late, createdAt }), undefined);
      assertEquals((await t.start(t.fresh)).status, 202);
    }),
});

Deno.test({
  name: "postgres restore: a running Deep Dive moves along and finishes for the new ID",
  ...options,
  fn: () =>
    withDb(async (t) => {
      const id = await t.pay();
      const job = await t.start(t.old);
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "moved");
      // The new ID gets the running one back instead of a second run.
      assertEquals((await t.start(t.fresh)).body.job_id, job.body.job_id);
      const reportId = await t.finish(job.body.job_id);
      assertEquals([await t.canOpen(t.fresh, reportId), await t.canOpen(t.old, reportId)], [true, false]);

      // Back to the old ID, whose own Deep Dive is still being made: it waits, and nothing changes.
      await t.sql`update jobs set status = 'running' where id = ${job.body.job_id}`;
      await t.sql`insert into jobs (id, type, user_id, ticker, status, created_at)
                  values (${crypto.randomUUID()}, 'deep_dive', ${t.old}, ${t.ticker}, 'queued', now())`;
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.old), "busy");
      assertEquals(await t.purchases.findUnused(t.old, t.ticker), undefined);
      const [row] = await t.sql`select user_id, job_id from deep_dive_purchases where id = ${id}`;
      assertEquals([row.user_id, row.job_id], [t.fresh, job.body.job_id]);
      await t.sql`update jobs set status = 'failed' where user_id = ${t.old}`;
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.old), "moved");
    }),
});

Deno.test({
  name: "postgres restore: two IDs at once leave one owner; three moves in 12 months and no more",
  ...options,
  fn: () =>
    withDb(async (t) => {
      const id = await t.pay();
      const job = await t.start(t.old);
      await t.finish(job.body.job_id);
      const both = await Promise.all(
        [t.fresh, t.third].map((u) => t.purchases.restore(t.order, t.ticker, u)),
      );
      assertEquals(both, ["moved", "moved"]);
      const [row] = await t.sql`
        select p.user_id, j.user_id as job_user, cardinality(p.moved_at) as moves
          from deep_dive_purchases p join jobs j on j.id = p.job_id where p.id = ${id}`;
      assertEquals([row.user_id === row.job_user, Number(row.moves)], [true, 2]);

      assertEquals(await t.purchases.restore(t.order, t.ticker, t.old), "moved");
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "too_often");
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.old), "mine");
      // Moves of more than a year ago no longer count.
      await t.sql`update deep_dive_purchases
                     set moved_at = array(select m - interval '13 months' from unnest(moved_at) m) where id = ${id}`;
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "moved");
    }),
});

Deno.test({
  name: "postgres restore: a test purchase and one without an order number cannot be moved",
  ...options,
  fn: () =>
    withDb(async (t) => {
      await t.pay({ isTest: true });
      await t.pay({ orderId: undefined });
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "not_found");
    }),
});

Deno.test({
  name: "postgres refunds: a refunded payment starts, opens and restores nothing",
  ...options,
  fn: () =>
    withDb(async (t) => {
      const id = await t.pay();
      const job = await t.start(t.old);
      const reportId = await t.finish(job.body.job_id);
      assertEquals((await t.start(t.old)).status, 200);
      // Google sends the purchase token; only its hash is stored.
      assertEquals(await markRefunded(t.sql, [{ token: "somebody else" }, {}]), 0);
      assertEquals(await markRefunded(t.sql, [{ token: id }]), 1);
      assertEquals(await markRefunded(t.sql, [{ token: id, orderId: t.order }]), 0);
      assertEquals((await t.start(t.old)).status, 402);
      assertEquals(await t.canOpen(t.old, reportId), false);
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "not_found");

      // Refunded before it was used, found by its order number.
      const other = await t.pay({ orderId: `${t.order}0` });
      assertEquals(await t.purchases.findUnused(t.old, t.ticker), other);
      assertEquals(await markRefunded(t.sql, [{ orderId: `${t.order}0` }]), 1);
      assertEquals((await t.start(t.old)).status, 402);
      assertEquals(await markRefunded(t.sql, []), 0);
    }),
});

Deno.test({
  name: "postgres would you pay: one row per person and report, the later answer wins",
  ...options,
  fn: () =>
    withDb(async (t) => {
      const at = new Date().toISOString();
      const answer = async (code: string, message: string): Promise<void> =>
        await saveWouldPay({
          id: await wouldPayId(t.old, `${t.old}-report`),
          userId: t.old,
          feedbackType: "report",
          code: code as UserFeedbackQueueRecord["code"],
          severity: "normal",
          sourceSurface: "deep_dive_end",
          userTier: "PRO",
          ticker: t.ticker,
          message,
          metadata: { request_id: "r" },
          triageStatus: "resolved",
          routeStatus: "not_applicable",
          createdAt: at,
          updatedAt: at,
        }, t.sql);
      const rows = async () =>
        (await t.sql`select code, message, metadata->>'request_id' as rid from user_feedback_queue
                      where user_id = ${t.old}`).map((r) => [r.code, r.message, r.rid]);
      await answer("would_pay_no", "Too much.");
      await answer("would_pay_no", "");
      assertEquals(await rows(), [["would_pay_no", "Too much.", "r"]]);
      await answer("would_pay_yes", "");
      assertEquals(await rows(), [["would_pay_yes", "", "r"]]);
    }),
});

Deno.test({
  name: "postgres shares: links stop working after a move and after a refund, those of others stay",
  ...options,
  fn: () =>
    withDb(async (t) => {
      const share = async (userId: string, reportId: string) => {
        await t.sql`insert into report_shares (token, report_id, created_by)
                    values (${crypto.randomUUID()}, ${reportId}, ${userId})`;
      };
      const links = async () =>
        (await t.sql`select s.created_by from report_shares s join reports r on r.id = s.report_id
                      where r.ticker = ${t.ticker}`).map((row) => row.created_by);
      await t.pay();
      const reportId = await t.finish((await t.start(t.old)).body.job_id);
      await share(t.old, reportId);
      await t.pay({ userId: t.third, orderId: undefined });
      await share(t.third, (await t.start(t.third)).body.report_id);
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "moved");
      assertEquals(await links(), [t.third]);
      await share(t.fresh, reportId);
      assertEquals(await markRefunded(t.sql, [{ orderId: t.order }]), 1);
      assertEquals(await links(), [t.third]);
    }),
});

Deno.test({
  name: "postgres made again after a correction: it stands for the paid one, moves and is refunded with it",
  ...options,
  fn: () =>
    withDb(async (t) => {
      // One the person got before paying is not part of it.
      const pack = checkedPack({ form: "10-K", period_label: "2025-FY" });
      const free = await t.finish((await t.start(t.old, false)).body.job_id, pack);
      await t.pay();
      const paid = await t.start(t.old);
      assertEquals(paid.status, 200);
      const day = (n: number) => new Date(Date.now() + n * 86_400_000);
      t.deps.now = () => day(2);
      t.deps.config = { ...t.deps.config, figuresFixedAt: day(1).toISOString() };
      const made = await t.start(t.old);
      assertEquals([made.status, made.body.period], [202, "2025-FY"]);
      const corrected = await t.finish(made.body.job_id, pack);
      const again = await t.start(t.old);
      assertEquals([again.status, again.body.report_id], [200, corrected]);
      assertEquals(await t.purchases.restore(t.order, t.ticker, t.fresh), "moved");
      assertEquals((await t.purchases.paidBy(t.order, t.ticker, t.fresh)).reportId, corrected);
      assertEquals((await t.start(t.fresh)).body.report_id, corrected);
      const opens = (userId: string) =>
        Promise.all([free, paid.body.report_id, corrected].map((id) => t.canOpen(userId, id)));
      assertEquals([await opens(t.old), await opens(t.fresh)], [[true, false, false], [false, true, true]]);
      assertEquals(await markRefunded(t.sql, [{ orderId: t.order }]), 1);
      assertEquals([await opens(t.old), await opens(t.fresh)], [[true, false, false], [false, false, false]]);
    }),
});

Deno.test({
  name: "postgres payments: two phones that pay at the same moment keep one payment",
  ...options,
  fn: () =>
    withDb(async (t) => {
      const save = (tokenHash: string, period?: string, sinceIso = new Date().toISOString()) =>
        t.purchases.save({
          id: crypto.randomUUID(),
          userId: t.old,
          ticker: t.ticker,
          period,
          tokenHash,
          isTest: false,
          purchasedAt: new Date().toISOString(),
        }, { names: period === "2024-FY" ? [period] : [undefined, "2025-FY"], sinceIso });
      const token = () => crypto.randomUUID();
      const [a, b] = [token(), token()];
      const both = await Promise.all([save(a), save(b, "2025-FY")]);
      assertEquals(both.toSorted(), ["already_paid", "saved"]);
      const kept = await t.purchases.holder(a) ? a : b;
      assertEquals([await save(kept), await save(token())], ["known", "already_paid"]);
      assertEquals(await save(token(), "2024-FY"), "saved");
      // Finished since we looked: it stands in the way. Finished before that: the caller has judged it.
      const looked = new Date().toISOString();
      await t.sql`update deep_dive_purchases set period = null where token_hash = ${kept}`;
      await t.finish((await t.start(t.old)).body.job_id);
      assertEquals(await save(token(), undefined, looked), "already_paid");
      assertEquals(await save(token(), undefined, new Date(Date.now() + 1000).toISOString()), "saved");
    }),
});
