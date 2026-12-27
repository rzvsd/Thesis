// Runs only when THESIS_TEST_DB_URL points at a Postgres with the migrations (CI has none).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { pgCheckStore } from "../checks/store_pg.ts";
import { check, figuresOf } from "../checks/testing.ts";
import { db } from "../store/common.ts";
import {
  deleteCompanyNote,
  getCompanyNote,
  listCompanyNotes,
  saveCompanyNote,
} from "../store/company_notes.ts";
import { pgAuthStore } from "../store/auth.ts";
import { pgFollowStore } from "./follows_pg.ts";
import { PostgresEvaluatorStore } from "../evaluators/store_pg.ts";
import { type CompanySecRow, pgCompanySecStore } from "./store.ts";

Deno.test({
  name: "postgres: company rows, due companies, followers, checks and notes",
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

      // One reader at a time (F-10): the second waits for the first, and nobody reads what was just read.
      const zed = { ticker: "ZZSEC", cik: "0000000042", name: "Zed Inc" };
      const { beingRead, claim, release } = pgCompanySecStore;
      assertEquals(await claim!(zed, "2020-01-01T00:00:00.000Z"), false);
      assertEquals(await claim!(zed, undefined), false);
      const all = await Promise.all(Array.from({ length: 5 }, () => claim!(zed, now)));
      assertEquals(all.filter(Boolean).length, 1);
      assertEquals(await beingRead!("ZZSEC"), true);
      await release!("ZZSEC");
      assertEquals(await beingRead!("ZZSEC"), false);
      assertEquals(await claim!(zed, now), false);
      const free = () => sql`update company_sec set updated_at = now() where ticker = 'ZZSEC'`;
      await free();
      assertEquals(await claim!(zed, now), true);
      await pgCompanySecStore.save(full);
      assertEquals(await claim!(zed, now), true);
      await free();
      // The first read of a company: a row that holds nothing yet is not a copy.
      const first = { ticker: "ZZNO", cik: "0000000043", name: "No CIK Inc" };
      assertEquals([await claim!(first, undefined), await claim!(first, undefined)], [true, false]);
      assertEquals(await pgCompanySecStore.get("ZZNO"), undefined);

      // The symbol goes to another company: its copy is not shown any more, and may be read anew (F-1).
      await sql`update ticker_registry set raw_payload = '{"cik": 77}' where symbol = 'ZZSEC'`;
      assertEquals(await pgCompanySecStore.get("ZZSEC"), undefined);
      assertEquals(await claim!({ ...zed, cik: "0000000077" }, undefined), true);
      await sql`update ticker_registry set raw_payload = '{"cik": 42}' where symbol = 'ZZSEC'`;
      assertEquals((await pgCompanySecStore.get("ZZSEC"))?.companyName, "Zed Inc");
      await free();

      // It leaves the list (F-12).
      assertEquals(await pgCompanySecStore.unlisted!("ZZSEC"), undefined);
      await sql`update ticker_registry set listing_status = 'delisted', last_synced_at = '2026-12-21T06:00:00Z'
                 where symbol = 'ZZSEC'`;
      assertEquals(await pgCompanySecStore.company("ZZSEC"), undefined);
      assertEquals(await pgCompanySecStore.unlisted!("ZZSEC"), {
        name: "Zed Inc",
        exchange: "NYSE",
        since: "2026-12-21",
      });
      await sql`update ticker_registry set listing_status = 'active' where symbol = 'ZZSEC'`;

      const checks = figuresOf("2026-09-30", "2026-10-28", { net_margin: [12.5, null] });
      await pgCompanySecStore.save({ ...full, checks });
      assertEquals(await pgCompanySecStore.get("ZZSEC"), { ...full, checks });

      // A company somebody only has checks on is swept too, and once.
      await sql`delete from watchlists where user_id = ${user} and ticker = 'ZZSEC'`;
      assertEquals((await pgFollowStore.dueTickers(later, 500)).includes("ZZSEC"), false);
      const list = [check("net_margin", "above", 12.5), check("free_cash_flow", "below", -3)];
      await pgCheckStore.save(user, "ZZSEC", list, null);
      assertEquals((await pgFollowStore.dueTickers(later, 500)).filter((t) => t === "ZZSEC"), ["ZZSEC"]);
      assertEquals((await pgFollowStore.checkedCompanies("ZZS", 500)).includes("ZZSEC"), true);
      assertEquals((await pgFollowStore.checkedCompanies("ZZSEC", 500)).includes("ZZSEC"), false);

      // What the alert jobs read from it.
      const evaluators = new PostgresEvaluatorStore(db);
      const report = { ...row.filings[0], form: "10-Q", accepted_at: "2026-10-30T20:00:00.000Z" };
      await pgCompanySecStore.save({ ...full, filings: [row.filings[0], report] });
      assertEquals(
        await evaluators.listCompanyDates(["ZZSEC", "ZZNONE"]),
        new Map([["ZZSEC", {
          newestReportAt: report.accepted_at,
          resultsDates: [now],
        }]]),
      );
      assertEquals((await evaluators.listCompanyDates([])).size, 0);

      const saved = {
        userId: user,
        checks: list,
        seen: null,
        savedOn: new Date().toISOString().slice(0, 10),
      };
      assertEquals(await pgCheckStore.onCompany("ZZSEC"), [saved]);
      await pgCheckStore.markSeen(user, "ZZSEC", "2026-09-30");
      await pgCheckStore.markSeen(user, "ZZSEC", "2026-06-30");
      assertEquals((await pgCheckStore.onCompany("ZZSEC"))[0].seen, "2026-09-30");
      await pgCheckStore.save(user, "ZZSEC", [list[1]], "2026-06-30");
      assertEquals(await pgCheckStore.onCompany("ZZSEC"), [{
        ...saved,
        checks: [list[1]],
        seen: "2026-06-30",
      }]);
      assertEquals(await pgCheckStore.get(user, "ZZNO"), []);
      await pgCheckStore.save(user, "ZZSEC", [], null);
      assertEquals(await pgCheckStore.get(user, "ZZSEC"), []);
      // "Delete my data" takes them along.
      await pgCheckStore.save(user, "ZZSEC", list, null);
      await pgAuthStore.deleteUserRows(user);
      assertEquals(await pgCheckStore.onCompany("ZZSEC"), []);
      await sql`insert into users (id, email, created_at) values (${user}, ${`${user}@x.invalid`}, now())`;

      await saveCompanyNote(user, "ZZSEC", "one");
      await saveCompanyNote(user, "ZZSEC", "two");
      assertEquals((await listCompanyNotes(user)).map((n) => n.content), ["two"]);
      await deleteCompanyNote(user, "ZZSEC");
      assertEquals(await getCompanyNote(user, "ZZSEC"), undefined);
    } finally {
      await sql`delete from users where id = ${user}`;
      await sql`delete from watchlists where user_id = ${user}`;
      await sql`delete from company_sec where ticker in ('ZZSEC', 'ZZNO')`;
      await sql`delete from ticker_registry where symbol in ('ZZSEC', 'ZZNO')`;
    }
  },
});
