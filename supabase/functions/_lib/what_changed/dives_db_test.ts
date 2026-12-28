// Runs only when THESIS_TEST_DB_URL points at a Postgres with the migrations (CI has none).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { db } from "../store/common.ts";
import { pgHeldDives } from "./dives.ts";

Deno.test({
  name: "postgres: the Deep Dives a person has, by company and period",
  ignore: !Deno.env.get("THESIS_TEST_DB_URL"),
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = db();
    const user = `held-test-${crypto.randomUUID()}`;
    const reports: string[] = [];
    const have = async (ticker: string, name: string, at: string, status = "complete", paidAt?: string) => {
      const [job, report] = [crypto.randomUUID(), crypto.randomUUID()];
      await sql`insert into jobs (id, type, status, user_id, ticker, created_at)
                values (${job}, 'deep_dive', ${status}, ${user}, ${ticker}, ${at})`;
      if (status === "complete") {
        await sql`insert into reports (id, job_id, type, ticker, schema_version, artifact_key, fingerprint, created_at)
                  values (${report}, ${job}, 'deep_dive', ${ticker}, '2.1', ${report}, ${`${ticker}|2.1|${name}`}, ${at})`;
        await sql`update jobs set report_id = ${report} where id = ${job}`;
        reports.push(report);
      }
      if (paidAt) {
        await sql`insert into deep_dive_purchases (id, user_id, ticker, token_hash, job_id, purchased_at)
                  values (${job}, ${user}, ${ticker}, ${job}, ${job}, ${paidAt})`;
      }
      return report;
    };
    try {
      await sql`insert into users (id, email, created_at) values (${user}, ${`${user}@x.invalid`}, now())`;
      await sql`
        insert into ticker_registry (symbol, company_name, exchange, listing_status, source_feed,
                                     source_updated_at, last_synced_at, raw_payload)
        values ('ZZHELD', 'Zed', 'NYSE', 'active', 'test', now(), now(), '{"cik": 42}'),
               ('ZZMOVED', 'New Zed', 'NYSE', 'active', 'test', now(), now(),
                '{"cik": 43, "cik_before": 7, "cik_changed_at": "2026-06-01T00:00:00Z"}')`;
      await have("ZZHELD", "2026-Q2", "2026-08-20T10:00:00Z");
      const newer = await have(
        "ZZHELD",
        "2026-Q2",
        "2026-09-20T10:00:00Z",
        "complete",
        "2026-09-14T10:00:00Z",
      );
      const year = await have("ZZHELD", "2025-FY", "2026-03-01T10:00:00Z");
      await have("ZZHELD", "LATEST_UNKNOWN", "2026-04-01T10:00:00Z");
      await have("ZZHELD", "2026-Q3", "2026-11-20T10:00:00Z", "failed");
      // About the company that had the symbol before.
      await have("ZZMOVED", "2025-FY", "2026-03-01T10:00:00Z");
      const own = await have("ZZMOVED", "2026-Q2", "2026-08-01T10:00:00Z");
      const [first, second] = await pgHeldDives(user, "ZZHELD");
      assertEquals([first, second], [
        {
          ticker: "ZZHELD",
          period: "2025-FY",
          report_id: year,
          got_at: "2026-03-01T10:00:00.000Z",
          paid: false,
        },
        {
          ticker: "ZZHELD",
          period: "2026-Q2",
          report_id: newer,
          got_at: "2026-09-14T10:00:00.000Z",
          paid: true,
        },
      ]);
      assertEquals((await pgHeldDives(user)).map((d) => d.report_id), [year, newer, own]);
      assertEquals(await pgHeldDives("nobody"), []);
    } finally {
      await sql`delete from deep_dive_purchases where user_id = ${user}`;
      await sql`delete from jobs where user_id = ${user}`;
      await sql`delete from reports where id = any(${reports})`;
      await sql`delete from ticker_registry where symbol in ('ZZHELD', 'ZZMOVED')`;
      await sql`delete from users where id = ${user}`;
    }
  },
});
