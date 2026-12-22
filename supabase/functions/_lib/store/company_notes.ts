// app.company_notes: a user's own note on a company, with or without a Deep Dive.
import { db, iso, nowIso } from "./common.ts";

export interface CompanyNote {
  ticker: string;
  content: string;
  updated_at: string;
}

function mapNote(row: Record<string, unknown>): CompanyNote {
  return {
    ticker: String(row.ticker),
    content: String(row.content),
    updated_at: iso(row.updated_at) ?? nowIso(),
  };
}

export async function listCompanyNotes(userId: string): Promise<CompanyNote[]> {
  const rows = await db()`
    select ticker, content, updated_at from company_notes where user_id = ${userId}
     order by updated_at desc limit 500`;
  return rows.map(mapNote);
}

export async function getCompanyNote(userId: string, ticker: string): Promise<CompanyNote | undefined> {
  const rows = await db()`
    select ticker, content, updated_at from company_notes where user_id = ${userId} and ticker = ${ticker}`;
  return rows[0] ? mapNote(rows[0]) : undefined;
}

export async function saveCompanyNote(userId: string, ticker: string, content: string): Promise<CompanyNote> {
  const rows = await db()`
    insert into company_notes (user_id, ticker, content) values (${userId}, ${ticker}, ${content})
    on conflict (user_id, ticker) do update set content = excluded.content, updated_at = now()
    returning ticker, content, updated_at`;
  return mapNote(rows[0]);
}

export async function deleteCompanyNote(userId: string, ticker: string): Promise<void> {
  await db()`delete from company_notes where user_id = ${userId} and ticker = ${ticker}`;
}
