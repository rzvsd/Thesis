// The one place that writes to app.audit_events for a person's own calls (audit F-11). Most lines said only "the app read
// this", several for each opening of the app, and would have filled the free database. Such a line is now written once
// a day for each person and kind. The owner's numbers (_lib/ops/numbers.ts) ask only who did something on which day.
import type { Sql } from "../../_shared/db.ts";
import { ownerZone } from "../ops/zone.ts";
import { db, newId, nowIso } from "./common.ts";

export interface AuditLine {
  eventType: string;
  payload: Record<string, unknown>;
  userId?: string;
  createdAt?: string;
}

// "report.retrieved", "alerts.listed", and a new token for a session that is already open.
export function isReadEvent(eventType: string): boolean {
  return /[._](retrieved|listed)$/.test(eventType) || eventType === "auth.access_refreshed";
}

// The same id for the same person, kind and day (the owner's day, as on /owner). The primary key then refuses the second
// line, so nothing has to be looked up or deleted. It is a hash: the id must not name a person after an account is gone.
async function dayId(eventType: string, userId: string, at: string): Promise<string> {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: ownerZone() }).format(new Date(at));
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${day}|${eventType}|${userId}`),
  );
  return `day-${[...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export async function writeAudit(line: AuditLine, sql: Sql = db()): Promise<void> {
  const { eventType, payload, userId, createdAt = nowIso() } = line;
  const id = userId && isReadEvent(eventType) ? await dayId(eventType, userId, createdAt) : newId();
  await sql`
    insert into audit_events (id, user_id, event_type, payload, created_at)
    values (${id}, ${userId ?? null}, ${eventType}, ${sql.json(payload as never)}, ${createdAt})
    on conflict (id) do nothing`;
}
