import { assertEquals } from "jsr:@std/assert@1.0.13";
import { isReadEvent, writeAudit } from "./audit.ts";
import { db } from "./common.ts";
import { cleanup, dbTest, insertUser } from "./profile_testdb.ts";

Deno.test("only reads are written once a day", () => {
  const reads = [
    "report.retrieved",
    "alerts.listed",
    "macro_stress.current_retrieved",
    "auth.access_refreshed",
  ];
  const acts = [
    "job.complete",
    "report.note_upserted",
    "auth.device_created",
    "ops.alarm_sent",
    "auth.login_succeeded",
  ];
  assertEquals([...reads, ...acts].filter(isReadEvent), reads);
});

dbTest(
  "a read is one line for a person, a kind and a day in the owner's zone; anything else always",
  async () => {
    const [a, b] = [await insertUser(), await insertUser()];
    const lines = async (user: string) => {
      const rows =
        await db()`select event_type, created_at from audit_events where user_id = ${user} order by 2, 1`;
      return rows.map((r) => `${r.event_type} ${r.created_at.toISOString().slice(5, 16)}`);
    };
    const write = (eventType: string, createdAt: string, userId?: string) =>
      writeAudit({ eventType, payload: {}, createdAt, userId });
    try {
      await Promise.all(Array.from({ length: 4 }, () => write("alerts.listed", "2026-12-01T10:00:00Z", a)));
      await write("alerts.listed", "2026-12-01T21:59:00Z", a);
      await write("alerts.listed", "2026-12-01T22:01:00Z", a); // the 2nd in Bucharest
      await write("report.retrieved", "2026-12-01T10:00:00Z", a);
      await write("report.shared", "2026-12-01T10:01:00Z", a);
      await write("report.shared", "2026-12-01T10:01:00Z", a);
      await write("alerts.listed", "2026-12-01T10:00:00Z", b);
      assertEquals(await lines(a), [
        "alerts.listed 12-01T10:00",
        "report.retrieved 12-01T10:00",
        "report.shared 12-01T10:01",
        "report.shared 12-01T10:01",
        "alerts.listed 12-01T22:01",
      ]);
      assertEquals((await lines(b)).length, 1);
    } finally {
      await db()`delete from audit_events where user_id in (${a}, ${b})`;
      await cleanup([a, b], []);
    }
  },
);
