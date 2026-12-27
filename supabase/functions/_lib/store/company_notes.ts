// app.company_notes: a user's own note on a company, with or without a Deep Dive.
import { db } from "./common.ts";
import { exactTime, isBase, type NoteBase, type NoteSaved } from "./note_base.ts";

export interface CompanyNote {
  ticker: string;
  content: string;
  updated_at: string;
}

function mapNote(row: Record<string, unknown>): CompanyNote {
  return {
    ticker: String(row.ticker),
    content: String(row.content),
    updated_at: String(row.updated_at),
  };
}

export async function listCompanyNotes(userId: string): Promise<CompanyNote[]> {
  const rows = await db()`
    select ticker, content, ${exactTime(db())} from company_notes where user_id = ${userId}
     order by company_notes.updated_at desc limit 500`;
  return rows.map(mapNote);
}

export async function getCompanyNote(userId: string, ticker: string): Promise<CompanyNote | undefined> {
  const rows = await db()`
    select ticker, content, ${exactTime(db())} from company_notes
     where user_id = ${userId} and ticker = ${ticker}`;
  return rows[0] ? mapNote(rows[0]) : undefined;
}

// Looks and writes in one statement, so of two phones saving at once one gets the other's text back. Saving over an
// empty note or the same text again is never a conflict.
export async function saveCompanyNote(
  userId: string,
  ticker: string,
  content: string,
  base?: NoteBase,
): Promise<NoteSaved<CompanyNote>> {
  const sql = db();
  while (true) {
    const rows = await sql`
      insert into company_notes as n (user_id, ticker, content) values (${userId}, ${ticker}, ${content})
      on conflict (user_id, ticker) do update
         set content = excluded.content,
             updated_at = greatest(now(), n.updated_at + interval '1 microsecond')
       where ${isBase(sql, base)} or n.content in ('', excluded.content)
      returning ticker, content, ${exactTime(sql)}`;
    if (rows[0]) return { saved: true, note: mapNote(rows[0]) };
    const note = await getCompanyNote(userId, ticker);
    if (note) return { saved: false, note };
    // Removed by the other phone in between: try again, now there is nothing in the way.
  }
}

// Undefined: it is gone. Otherwise the note that changed since `base` and was kept.
export async function deleteCompanyNote(
  userId: string,
  ticker: string,
  base?: NoteBase,
): Promise<CompanyNote | undefined> {
  const sql = db();
  const gone = await sql`
    delete from company_notes as n
     where user_id = ${userId} and ticker = ${ticker} and (${isBase(sql, base)} or n.content = '')
    returning ticker`;
  return gone.length > 0 ? undefined : await getCompanyNote(userId, ticker);
}
