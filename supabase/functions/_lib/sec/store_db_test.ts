// Runs only when THESIS_TEST_DB_URL points at a Postgres with the migrations (CI has none).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { db } from "../store/common.ts";
import {
  deleteCompanyNote,
  getCompanyNote,
  listCompanyNotes,
  saveCompanyNote,
} from "../store/company_notes.ts";
import { pgFollowStore } from "./follows_pg.ts";
import { type CompanySecRow, pgCompanySecStore } from "./store.ts";

Deno.test({
  name: "postgres: company rows, due companies, followers and notes",
  ignore: !Deno.env.get("THESIS_TEST_DB_URL"),
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async () => {
    const sql = db();
    const user = `sec-test-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    try {
      await sql`insert into users (id, email, created_at) values (${user}, ${`${user}@x.invalid`}, now())`;
      await sql`
        insert into ticker_registry (symbol, company_name, exchange, listing_status, source_feed,
                                     source_updated_at, last_synced_at, raw_payload)
        values ('ZZSEC', 'Zed Inc', 'NYSE', 'active', 'test', now(), now(), '{"cik": 42}'),
               ('ZZNO', 'No CIK Inc', 'NYSE', 'active', 'test', now(), now(), '{}')`;
      await sql`
        insert into watchlists (id, user_id, ticker, added_at)
        values (${crypto.randomUUID()}, ${user}, 'ZZSEC', ${now}), (${crypto.randomUUID()}, ${user}, 'ZZNO', ${now})`;

      assertEquals(await pgCompanySecStore.company("ZZSEC"), {
        name: "Zed Inc",
        exchange: "NYSE",
        cik: "42",
      });
      assertEquals((await pgFollowStore.dueTickers(now, 500)).filter((t) => t.startsWith("ZZ")), ["ZZSEC"]);
      assertEquals(await pgFollowStore.followers("ZZSEC"), [{ userId: user, since: now }]);

      const row: CompanySecRow = {
        ticker: "ZZSEC",
        cik: "0000000042",
        companyName: "Zed Inc",
        filings: [{ accession: "a", form: "8-K", title: "t", accepted_at: now, period_end: null, url: "u" }],
        filingsFetchedAt: now,
        keyNumbers: null,
        numbersAccession: null,
        numbersFetchedAt: null,
        resultsDates: [now],
      };
      await pgCompanySecStore.save(row);
      assertEquals(await pgCompanySecStore.get("ZZSEC"), row);
      const full = {
        ...row,
        keyNumbers: { currency: "USD", years: [], quarter: null },
        numbersFetchedAt: now,
      };
      await pgCompanySecStore.save(full);
      assertEquals(await pgCompanySecStore.get("ZZSEC"), full);
      const quarter = {
        start: "2026-07-01",
        end: "2026-09-30",
        sales: 5,
        year_ago: null,
        year_ago_start: null,
        year_ago_end: null,
        filed: "2026-10-30",
        tag: "Revenues",
      };
      for (const quarters of [[], [quarter]]) {
        await pgCompanySecStore.save({ ...full, quarters });
        assertEquals(await pgCompanySecStore.get("ZZSEC"), { ...full, quarters });
      }
      // Read for somebody's screen is not told to the followers: due until the sweep says so, and again later.
      assertEquals((await pgFollowStore.dueTickers(now, 500)).includes("ZZSEC"), true);
      await pgFollowStore.markChecked("ZZSEC", now);
      assertEquals((await pgFollowStore.dueTickers(now, 500)).includes("ZZSEC"), false);
      await pgCompanySecStore.save(full);
      assertEquals((await pgFollowStore.dueTickers(now, 500)).includes("ZZSEC"), false);
      const later = new Date(Date.parse(now) + 1000).toISOString();
      assertEquals((await pgFollowStore.dueTickers(later, 500)).includes("ZZSEC"), true);

      await saveCompanyNote(user, "ZZSEC", "one");
      await saveCompanyNote(user, "ZZSEC", "two");
      assertEquals((await listCompanyNotes(user)).map((n) => n.content), ["two"]);
      await deleteCompanyNote(user, "ZZSEC");
      assertEquals(await getCompanyNote(user, "ZZSEC"), undefined);
    } finally {
      await sql`delete from users where id = ${user}`;
      await sql`delete from watchlists where user_id = ${user}`;
      await sql`delete from company_sec where ticker = 'ZZSEC'`;
      await sql`delete from ticker_registry where symbol in ('ZZSEC', 'ZZNO')`;
    }
  },
});
