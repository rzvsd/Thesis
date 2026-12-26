// app.company_checks: the checks of one person on one company, in one row.
import { db } from "../store/common.ts";
import type { Check } from "./rules.ts";

export interface SavedChecks {
  userId: string;
  checks: Check[];
  // Last day of the results these checks were last looked at with. null: not known when they were saved.
  seen: string | null;
  // The day they were last changed.
  savedOn: string;
}

export interface CheckStore {
  get(userId: string, ticker: string): Promise<Check[]>;
  // Replaces the whole list; an empty one removes it.
  save(userId: string, ticker: string, checks: Check[], seen: string | null): Promise<void>;
  onCompany(ticker: string): Promise<SavedChecks[]>;
  markSeen(userId: string, ticker: string, period: string): Promise<void>;
}

export const pgCheckStore: CheckStore = {
  async get(userId, ticker) {
    const [row] = await db()`
      select checks from company_checks where user_id = ${userId} and ticker = ${ticker}`;
    return row ? row.checks as Check[] : [];
  },

  async save(userId, ticker, checks, seen) {
    if (checks.length === 0) {
      await db()`delete from company_checks where user_id = ${userId} and ticker = ${ticker}`;
      return;
    }
    // JSON goes in as text cast to jsonb, as in sec/store.ts.
    await db()`
      insert into company_checks (user_id, ticker, checks, seen_period_end)
      values (${userId}, ${ticker}, ${JSON.stringify(checks)}::text::jsonb, ${seen}::text::date)
      on conflict (user_id, ticker) do update set
        checks = excluded.checks, seen_period_end = excluded.seen_period_end, updated_at = now()`;
  },

  async onCompany(ticker) {
    const rows = await db()`
      select user_id, checks, seen_period_end::text as seen,
             to_char(updated_at at time zone 'utc', 'YYYY-MM-DD') as saved_on
        from company_checks where ticker = ${ticker} order by user_id`;
    return rows.map((row) => ({
      userId: String(row.user_id),
      checks: row.checks as Check[],
      seen: row.seen ? String(row.seen) : null,
      savedOn: String(row.saved_on),
    }));
  },

  // Only ever forward: the person may have saved the list again in the meantime.
  async markSeen(userId, ticker, period) {
    await db()`
      update company_checks set seen_period_end = ${period}::text::date
       where user_id = ${userId} and ticker = ${ticker}
         and (seen_period_end is null or seen_period_end < ${period}::text::date)`;
  },
};
