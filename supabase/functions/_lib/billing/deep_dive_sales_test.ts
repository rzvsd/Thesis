// Runs against a real Postgres with the migrations applied, only when TEST_DB_URL is set (like _lib/jobs/store_test.ts).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import postgres from "npm:postgres@3.4.5";
import { postgresPurchaseStore } from "./deep_dive_sales.ts";

const url = Deno.env.get("TEST_DB_URL");

Deno.test({
  name: "postgres purchases: stored once, used once, given back when the job fails",
  ignore: !url,
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = postgres(url!, {
      prepare: false,
      max: 2,
      connection: { search_path: "app, extensions, public" },
    });
    const store = postgresPurchaseStore(sql);
    const [userId, otherId] = [`test-buy-${crypto.randomUUID()}`, `test-buy-${crypto.randomUUID()}`];
    const now = new Date().toISOString();
    const purchase = {
      id: crypto.randomUUID(),
      userId,
      ticker: "MSFT",
      tokenHash: crypto.randomUUID(),
      isTest: true,
      purchasedAt: now,
    };
    const addJob = async (status: string) => {
      const id = crypto.randomUUID();
      await sql`insert into jobs (id, type, user_id, ticker, status, created_at)
                values (${id}, 'deep_dive', ${userId}, 'MSFT', ${status}, now())`;
      return id;
    };
    try {
      for (const id of [userId, otherId]) {
        await sql`insert into users (id, email, created_at) values (${id}, ${id + "@example.test"}, now())`;
      }
      assertEquals(await store.save(purchase), "saved");
      assertEquals(await store.save({ ...purchase, id: crypto.randomUUID() }), "known");
      assertEquals(
        await store.save({ ...purchase, id: crypto.randomUUID(), userId: otherId }),
        "other_user",
      );
      assertEquals(await store.findUnused(userId, "MSFT"), purchase.id);
      assertEquals(await store.findUnused(userId, "AAPL"), undefined);
      assertEquals(await store.findUnused(otherId, "MSFT"), undefined);

      const newJob = () => ({
        id: crypto.randomUUID(),
        type: "deep_dive" as const,
        userId,
        ticker: "MSFT",
        createdAt: new Date().toISOString(),
      });
      const jobCount = async () =>
        Number((await sql`select count(*) as n from jobs where user_id = ${userId}`)[0].n);
      // Two requests at once: one job, one payment used.
      const both = await Promise.all([
        store.createPaidJob(purchase.id, newJob()),
        store.createPaidJob(purchase.id, newJob()),
      ]);
      const failed = both.filter(Boolean)[0]!.id;
      assertEquals([both.filter(Boolean).length, await jobCount()], [1, 1]);
      assertEquals(await store.findUnused(userId, "MSFT"), undefined);
      await sql`update jobs set status = 'failed' where id = ${failed}`;
      assertEquals(await store.findUnused(userId, "MSFT"), purchase.id);

      // An open job without a payment is in the way: nothing is created and the payment stays unused.
      const open = await addJob("queued");
      assertEquals(await store.createPaidJob(purchase.id, newJob()), undefined);
      assertEquals([await store.findUnused(userId, "MSFT"), await jobCount()], [purchase.id, 2]);
      await sql`update jobs set status = 'failed' where id = ${open}`;

      const reportId = crypto.randomUUID();
      const done = (await store.createPaidJob(purchase.id, newJob()))!.id;
      await sql`insert into reports (id, job_id, type, ticker, schema_version, artifact_key, created_at, fingerprint)
                values (${reportId}, ${done}, 'deep_dive', 'MSFT', '2.1', ${
        "test/" + reportId
      }, now(), 'fp-1')`;
      await sql`update jobs set report_id = ${reportId}, status = 'complete' where id = ${done}`;
      const paid = await store.findPaidJob(userId, "MSFT");
      assertEquals([paid?.job.id, paid?.fingerprint], [done, "fp-1"]);
      assertEquals(await store.findPaidJob(userId, "AAPL"), undefined);
      assertEquals(await store.findPaidJob(otherId, "MSFT"), undefined);
    } finally {
      await sql`delete from deep_dive_purchases where user_id in (${userId}, ${otherId})`;
      await sql`update jobs set report_id = null where user_id = ${userId}`;
      await sql`delete from reports where job_id in (select id from jobs where user_id = ${userId})`;
      await sql`delete from jobs where user_id = ${userId}`;
      await sql`delete from users where id in (${userId}, ${otherId})`;
      await sql.end();
    }
  },
});
