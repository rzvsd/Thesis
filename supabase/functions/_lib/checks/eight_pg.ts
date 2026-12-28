// The yearly figures of the followed companies, for the eight questions (eight.ts). Only the last two years are taken out
// of the stored copy: the whole copy is some 20 KB a company.
import { sameCompany } from "../sec/client.ts";
import { isBeforeFix } from "../sec/company.ts";
import { carriesNumbers, type CompanyFiling } from "../sec/filings.ts";
import type { CompanyHistory } from "../sec/history.ts";
import type { YearNumbers } from "../sec/key_numbers.ts";
import { db, iso } from "../store/common.ts";

export interface FollowedNumbers {
  ticker: string;
  // The SEC was read for this company, with or without yearly figures in the answer.
  isRead: boolean;
  // Its figures should be read (again).
  isDue: boolean;
  keyNumbers: { years: YearNumbers[] } | null;
  history: CompanyHistory | null;
  // The industry code that the SEC gives the company.
  sic: number | null;
}

interface Kept {
  numbersFetchedAt?: string;
  // null: the copy has no yearly figures at all.
  hasNumbers: boolean;
  hasHistory: boolean;
  numbersAccession: string | null;
  filings: CompanyFiling[];
}

export function isDue(kept: Kept, nowMs: number): boolean {
  if (!kept.numbersFetchedAt) return true;
  if (kept.hasNumbers && !kept.hasHistory) return true;
  if (isBeforeFix({ numbersFetchedAt: kept.numbersFetchedAt }, nowMs)) return true;
  const report = kept.filings.find((f) => carriesNumbers(f.form));
  return !!report && report.accession !== kept.numbersAccession;
}

export async function pgFollowedNumbers(userId: string, now = new Date()): Promise<FollowedNumbers[]> {
  const rows = await db()`
    select w.ticker, c.cik, r.raw_payload->>'cik' as listed_cik, c.filings, c.numbers_fetched_at, c.numbers_accession,
           jsonb_typeof(c.key_numbers) = 'object' as has_numbers,
           c.key_numbers ? 'history' as has_history,
           c.key_numbers->'history'->>'currency' as currency,
           c.key_numbers->'stress'->>'sic' as sic,
           jsonb_path_query_array(c.key_numbers, '$.history.years[last - 1 to last]') as history_years,
           jsonb_path_query_array(c.key_numbers, '$.years[last - 1 to last]') as years
      from watchlists w
      left join ticker_registry r on r.symbol = w.ticker
      left join company_sec c on c.ticker = w.ticker
     where w.user_id = ${userId}
     order by w.ticker asc`;
  return rows.map((row) => {
    const ticker = String(row.ticker);
    // Never the copy of another company that had this symbol before.
    if (!row.cik || !sameCompany(row.cik, row.listed_cik)) {
      // A company that is not at the SEC (no number) has nothing to read.
      return { ticker, isRead: false, isDue: !!row.listed_cik, keyNumbers: null, history: null, sic: null };
    }
    const historyYears = Array.isArray(row.history_years) ? row.history_years : [];
    const numbersFetchedAt = iso(row.numbers_fetched_at) ?? undefined;
    return {
      ticker,
      isRead: !!numbersFetchedAt,
      isDue: isDue({
        numbersFetchedAt,
        hasNumbers: row.has_numbers === true,
        hasHistory: row.has_history === true,
        numbersAccession: row.numbers_accession ? String(row.numbers_accession) : null,
        filings: Array.isArray(row.filings) ? row.filings as CompanyFiling[] : [],
      }, now.getTime()),
      sic: Number(row.sic) || null,
      keyNumbers: Array.isArray(row.years) ? { years: row.years as YearNumbers[] } : null,
      history: historyYears.length
        ? { currency: String(row.currency ?? "USD"), years: historyYears as CompanyHistory["years"] }
        : null,
    };
  });
}
