// Two phones, one note (audit C-4). A phone may send the `updated_at` it last saw as `base_updated_at` (null: it saw no
// note). A note that changed since is not overwritten: the answer is 409 with the stored note.
import { apiError } from "../../_shared/http.ts";
import type { db } from "./common.ts";

// Undefined: an app that does not send it. Then the last one to save wins, as before.
export type NoteBase = string | null | undefined;

// saved false: nothing was written, `note` is what is stored.
export interface NoteSaved<T> {
  saved: boolean;
  note: T;
}

const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/;

export function readNoteBase(body: Record<string, unknown>): { ok: true; base: NoteBase } | { ok: false } {
  const base = body.base_updated_at;
  if (base === undefined || base === null) return { ok: true, base };
  if (typeof base !== "string" || !INSTANT.test(base) || Number.isNaN(Date.parse(base))) return { ok: false };
  return { ok: true, base };
}

export const badNoteBase = (): Response =>
  apiError(422, "validation_failed", "base_updated_at must be the updated_at of the note, or null.");

export const noteChanged = (note: object): Response =>
  apiError(409, "note_changed", "This note was changed on another phone.", { data: note });

type Sql = ReturnType<typeof db>;

// All six decimals. A JavaScript Date keeps three, and then two saves in one millisecond look the same.
export const exactTime = (sql: Sql) =>
  sql`to_char(updated_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as updated_at`;

// True for the stored row `n` when it is the one the phone saw. A copy the app kept from before 27 Dec 2026 has at most
// three decimals, so it is compared that far.
// ::text first: the driver would turn a timestamp into a Date and lose the last three decimals.
export function isBase(sql: Sql, base: NoteBase) {
  const kept = typeof base === "string" && !/\.\d{4,}/.test(base);
  return sql`(${base === undefined}::boolean
      or case when ${kept}::boolean then date_trunc('milliseconds', n.updated_at) else n.updated_at end
         = ${base ?? null}::text::timestamptz)`;
}
