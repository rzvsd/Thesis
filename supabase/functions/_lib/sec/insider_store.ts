// app.company_insider_reports: the Form 4 reports read for a company, one shared row per company (a cache of public
// reports without any person's name, never user data).
import { db, iso } from "../store/common.ts";
import type { InsiderReport } from "./insider_trades.ts";

export interface InsiderRow {
  cik: string;
  reports: InsiderReport[];
  // Every report wanted at `checkedAt` was read.
  complete: boolean;
  partial: boolean;
  checkedAt: string;
}

export interface InsiderStore {
  get(cik: string): Promise<InsiderRow | undefined>;
  save(row: InsiderRow): Promise<void>;
}

export const pgInsiderStore: InsiderStore = {
  async get(cik) {
    const [row] = await db()`select * from company_insider_reports where cik = ${cik}`;
    if (!row) return undefined;
    return {
      cik,
      reports: Array.isArray(row.reports) ? row.reports as InsiderReport[] : [],
      complete: row.complete === true,
      partial: row.partial === true,
      checkedAt: iso(row.checked_at) ?? new Date(0).toISOString(),
    };
  },

  async save(row) {
    // JSON goes in as text cast to jsonb: a jsonb parameter would be encoded twice (store.ts).
    await db()`
      insert into company_insider_reports (cik, reports, complete, partial, checked_at)
      values (${row.cik}, ${
      JSON.stringify(row.reports)
    }::text::jsonb, ${row.complete}, ${row.partial}, ${row.checkedAt})
      on conflict (cik) do update set
        reports = excluded.reports, complete = excluded.complete, partial = excluded.partial,
        checked_at = excluded.checked_at`;
  },
};
