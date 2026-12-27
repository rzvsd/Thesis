// Runs the numbers and the watch's bookkeeping against a real database with the app schema.
// Skipped unless THESIS_TEST_DB_URL is set, e.g. a local throwaway Postgres:
//   THESIS_TEST_DB_URL=postgres://postgres@127.0.0.1:54329/thesis_test deno test --allow-env --allow-net=127.0.0.1
// Never point it at the hosted project: it writes rows.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import postgres from "npm:postgres@3.4.5";
import type { Sql } from "../../_shared/db.ts";
import { readNumbers } from "./numbers.ts";
import { pgWatchDeps } from "./watch.ts";

const url = Deno.env.get("THESIS_TEST_DB_URL");

Deno.test({
  name: "postgres: the owner's numbers count people, Deep Dives and messages, and alarms are remembered",
  ignore: !url,
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    const sql = postgres(url!, {
      prepare: false,
      max: 5,
      connection: { search_path: "app, extensions, public" },
    });
    const tag = `ops-test-${crypto.randomUUID()}`;
    const a = `${tag}-a`;
    const b = `${tag}-b`;
    const capDay = "2099-01-05";
    const now = new Date();
    const opts = { now, zone: "Europe/Bucharest", capDay, cap: 15, newIdsCap: 100 };
    const at = new Date(now.getTime() - 1_000).toISOString();
    try {
      const before = await readNumbers(sql as unknown as Sql, opts);
      assertEquals(before.days.length, 14);
      assert(before.dbBytes > 0);

      for (const id of [a, b]) {
        await sql.unsafe(`insert into users (id, email, created_at) values ($1, $2, $3::timestamptz)`, [
          id,
          `${id}@example.invalid`,
          at,
        ]);
      }
      // A used the app. B only has the lines that a finished Deep Dive writes, so B was not active.
      await sql.unsafe(
        `insert into audit_events (id, user_id, event_type, payload, created_at) values
           ($1, $2, 'report.retrieved', '{}'::jsonb, $5::timestamptz),
           ($3, $4, 'job.complete', '{}'::jsonb, $5::timestamptz),
           ($3 || '-anchor', $4, 'contrarian.anchor_created', '{}'::jsonb, $5::timestamptz),
           ($3 || '-rules', $4, 'kill_switch.rules_created', '{}'::jsonb, $5::timestamptz),
           ($3 || '-names', $4, 'name_relationships.upserted', '{}'::jsonb, $5::timestamptz),
           ($3 || '-monitor', $4, 'monitor.snapshot_upserted', '{}'::jsonb, $5::timestamptz)`,
        [`${tag}-e1`, a, `${tag}-e2`, b, at],
      );
      await sql.unsafe(
        `insert into jobs (id, type, status, user_id, ticker, created_at, completed_at) values
           ($1, 'deep_dive', 'failed', $3, 'AAPL', $4::timestamptz, null),
           ($2, 'deep_dive', 'complete', $3, 'KO', $4::timestamptz - interval '40 seconds', $4::timestamptz),
           ($5, 'market_pulse', 'complete', null, null, $4::timestamptz, $4::timestamptz)`,
        [`${tag}-j1`, `${tag}-j2`, a, at, `${tag}-j3`],
      );
      await sql.unsafe(
        `insert into reports (id, job_id, type, ticker, schema_version, artifact_key, created_at)
         values ($1, $2, 'market_pulse', null, '1.0.0', 'k', $3::timestamptz)`,
        [`${tag}-r`, `${tag}-j3`, at],
      );
      // One message with its details as a JSON object (new rows), one as a JSON string (rows before 2026-12-26).
      await sql.unsafe(
        `insert into user_feedback_queue (id, user_id, feedback_type, code, severity, source_surface, user_tier,
           message, metadata, triage_status, route_status, created_at, updated_at) values
           ($1, $3, 'app', 'message', 'normal', 'settings', 'PRO', 'The chart stays empty.',
            '{"app_version":"1.0.0 (12)","os_version":"Android 16"}'::jsonb, 'new', 'not_applicable',
            $4::timestamptz, $4::timestamptz),
           ($2, $3, 'report', 'bug_report', 'high', 'deep_dive_report', 'PRO', 'Wrong number.',
            to_jsonb('{"app_version":"0.9 (3)"}'::text), 'new', 'pending',
            $4::timestamptz - interval '1 second', $4::timestamptz)`,
        [`${tag}-m1`, `${tag}-m2`, a, at],
      );
      await sql.unsafe(
        `insert into deep_dive_dispatch_daily (usage_date, dispatch_count, updated_at) values ($1::date, 7, now())
         on conflict (usage_date) do update set dispatch_count = 7`,
        [capDay],
      );

      // C and D were new three weeks ago. C came back; D only has what a job wrote. C first said no, then yes.
      const [c, d] = [`${tag}-c`, `${tag}-d`];
      const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
      for (const id of [c, d]) {
        await sql`insert into users (id, email, created_at) values (${id}, ${id + "@example.invalid"}, ${
          ago(21)
        })`;
      }
      await sql`insert into audit_events (id, user_id, event_type, payload, created_at) values
        (${tag + "-c1"}, ${c}, 'report.retrieved', '{}'::jsonb, ${ago(13)}),
        (${tag + "-d1"}, ${d}, 'report.retrieved', '{}'::jsonb, ${ago(20)}),
        (${tag + "-d2"}, ${d}, 'job.complete', '{}'::jsonb, ${ago(10)})`;
      await sql`insert into rate_limits (key, window_start, count)
        values ('device_new_all:all', date_trunc('day', ${now.toISOString()}::timestamptz, 'UTC'), 7)
        on conflict (key, window_start) do update set count = rate_limits.count + 7`;
      for (
        const [id, user, code, text, when] of [
          ["w1", c, "would_pay_no", "", ago(2)],
          ["w2", c, "would_pay_yes", "Worth it.", ago(1)],
          ["w3", d, "would_pay_no", "", ago(1)],
          ["w4", d, "would_pay_yes", "", ago(40)],
        ]
      ) {
        await sql`insert into user_feedback_queue (id, user_id, feedback_type, code, severity, source_surface,
            user_tier, message, created_at)
          values (${`${tag}-${id}`}, ${user}, 'report', ${code}, 'normal', 'deep_dive_end', 'PRO', ${text}, ${when})`;
      }

      const after = await readNumbers(sql as unknown as Sql, opts);
      assertEquals(after.newIds, { made: before.newIds.made + 7, cap: 100 });
      assertEquals(after.cameBack.of, before.cameBack.of + 2);
      assertEquals(after.cameBack.back, before.cameBack.back + 1);
      assertEquals(after.wouldPay.yes, before.wouldPay.yes + 1);
      assertEquals(after.wouldPay.no, before.wouldPay.no + 1);
      assertEquals(after.wouldPay.maybe, before.wouldPay.maybe);
      assertEquals(after.wouldPay.comments[0].text, "Worth it.");
      assertEquals(after.messages.some((m) => m.code.startsWith("would_pay")), false);
      assertEquals(after.days[1].messages, before.days[1].messages);
      assertEquals(after.ids.total, before.ids.total + 4);
      assertEquals(after.ids.today, before.ids.today + 2);
      assertEquals(after.ids.days30, before.ids.days30 + 4);
      assertEquals(after.active.today, before.active.today + 1);
      assertEquals(after.active.days7, before.active.days7 + 1);
      assertEquals(after.days[0].newIds, before.days[0].newIds + 2);
      assertEquals(after.days[0].active, before.days[0].active + 1);
      assertEquals(after.days[0].deepDives, before.days[0].deepDives + 2);
      assertEquals(after.days[0].deepDivesFailed, before.days[0].deepDivesFailed + 1);
      assertEquals(after.days[0].messages, before.days[0].messages + 2);
      assertEquals(after.days[1].newIds, before.days[1].newIds);
      assertEquals(after.deepDives.startedToday, 7);
      assertEquals(after.deepDives.failed24h, before.deepDives.failed24h + 1);
      assertEquals(after.deepDives.complete7, before.deepDives.complete7 + 1);
      assert(after.deepDives.medianSeconds7 !== null);
      assertEquals(after.data.lastPulseAt, at);

      const first = after.messages.find((m) => m.id === `${tag}-m1`)!;
      assertEquals(first.kind, "app");
      assertEquals(first.text, "The chart stays empty.");
      assertEquals(first.appVersion, "1.0.0 (12)");
      assertEquals(first.osVersion, "Android 16");
      const second = after.messages.find((m) => m.id === `${tag}-m2`)!;
      assertEquals(second.code, "bug_report");
      assertEquals(second.appVersion, "0.9 (3)");
      assertEquals(after.messages[0].id, `${tag}-m1`);

      // The watch remembers which alarms went out.
      const watch = pgWatchDeps(() => sql as unknown as Sql, () => Promise.resolve(after));
      const key = `pulse:${tag}`;
      assertEquals([...await watch.alreadySent([key, "other"])], []);
      await watch.markSent(key, now.toISOString());
      assertEquals([...await watch.alreadySent([key, "other"])], [key]);
      // A key that holds a month is still found three weeks after it was sent.
      const monthKey = `test:${tag}`;
      await watch.markSent(monthKey, new Date(now.getTime() - 21 * 24 * 3_600_000).toISOString());
      assertEquals([...await watch.alreadySent([monthKey])], [monthKey]);
      const withAlarm = await readNumbers(sql as unknown as Sql, opts);
      assert(withAlarm.alarms24h.some((alarm) => alarm.key === key));
    } finally {
      await sql.unsafe(`delete from audit_events where id like $1 or payload->>'key' like $2`, [
        `${tag}%`,
        `%${tag}`,
      ]);
      await sql.unsafe(`delete from reports where id like $1`, [`${tag}%`]);
      await sql.unsafe(`delete from jobs where id like $1`, [`${tag}%`]);
      await sql.unsafe(`delete from users where id like $1`, [`${tag}%`]);
      await sql.unsafe(`delete from deep_dive_dispatch_daily where usage_date = $1::date`, [capDay]);
      await sql.end();
    }
  },
});
