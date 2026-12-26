// Runs only when THESIS_TEST_DB_URL points at a Postgres with the migrations (CI has none).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { db } from "../store/common.ts";
import { pgStoryStore, type StoryRow } from "./store.ts";

Deno.test({
  name: "postgres: company stories",
  ignore: !Deno.env.get("THESIS_TEST_DB_URL"),
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = db();
    const id = crypto.randomUUID();
    const ticker = "ZZSTORY";
    const clean = async () => {
      await sql`delete from company_stories where ticker = ${ticker}`;
      await sql`update jobs set report_id = null where id = ${id}`;
      await sql`delete from reports where id = ${id}`;
      await sql`delete from jobs where id = ${id}`;
      await sql`delete from users where id = ${id}`;
    };
    try {
      await sql`insert into users (id, email, created_at) values (${id}, ${`${id}@example.invalid`}, now())`;
      await sql`insert into jobs (id, user_id, type, status, ticker, created_at)
                values (${id}, ${id}, 'deep_dive', 'complete', ${ticker}, now())`;
      await sql`insert into reports (id, job_id, type, ticker, schema_version, artifact_key, created_at)
                values (${id}, ${id}, 'deep_dive', ${ticker}, '2.0', 'x', now())`;
      await sql`update jobs set report_id = ${id} where id = ${id}`;
      const row: StoryRow = {
        ticker,
        week: "2026-12-27",
        name: "Zz",
        factKey: "kept:2026-09-26",
        headline: "A headline.",
        text: "A text.",
        figure: "28¢",
        bars: [{ label: "2025", value: 1, text: "1" }, { label: "2026", value: 2, text: "2" }],
        source: { title: "Yearly report (10-K)", url: null, date: null },
        model: "m",
      };
      assertEquals(await pgStoryStore.companiesOf(id), [ticker]);
      assertEquals(await pgStoryStore.waiting(row.week, "ZZSTOR", 5), [ticker]);
      assertEquals([await pgStoryStore.add(row), await pgStoryStore.add(row)], [true, false]);
      assertEquals(await pgStoryStore.waiting(row.week, "ZZSTOR", 5), []);
      assertEquals(await pgStoryStore.since([ticker], "2026-12-06"), [row]);
      assertEquals(await pgStoryStore.since([ticker], "2027-01-03"), []);
      assertEquals(await pgStoryStore.told(ticker), [{
        week: row.week,
        key: row.factKey,
        headline: row.headline,
      }]);
    } finally {
      await clean();
      await sql.end();
    }
  },
});
