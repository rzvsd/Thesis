// app.company_sec: what the SEC says about a company, one shared row per ticker (a cache, never user data).
import type { FreePart } from "../before_buy/free.ts";
import type { CheckFigures } from "../checks/metrics.ts";
import { db, iso } from "../store/common.ts";
import { sameCompany } from "./client.ts";
import type { CompanyFiling } from "./filings.ts";
import type { CompanyHistory, QuarterHistory } from "./history.ts";
import type { KeyNumbers } from "./key_numbers.ts";
import type { SalesQuarter } from "./sales_quarters.ts";
import type { StressFacts } from "./stress_facts.ts";

export interface CompanySecRow {
  ticker: string;
  cik: string;
  companyName: string;
  filings: CompanyFiling[];
  filingsFetchedAt: string;
  keyNumbers: KeyNumbers | null;
  numbersAccession: string | null;
  numbersFetchedAt: string | null;
  // Its sales by quarter, oldest first; empty when it gives none. Missing: the numbers were read before this was kept.
  quarters?: SalesQuarter[];
  // The figures Scenario Stress uses. null: none in the file. Missing: the numbers were read before this was kept.
  stress?: StressFacts | null;
  // The yearly figures Compare and the DCF tool use. null: none in the file. Missing: read before this was kept.
  history?: CompanyHistory | null;
  // The figures by quarter, and with them the day each year was filed. null: it gives none. Missing: read before this
  // was kept.
  quarterHistory?: QuarterHistory | null;
  // The figures a person's checks are held against. null: none in the file. Missing: read before this was kept.
  checks?: CheckFigures | null;
  // The free part of the sceptic before you buy. null: no yearly numbers. Missing: read before this was kept.
  beforeBuy?: FreePart | null;
  // When it published its results, newest first (results_dates.ts). null: read before this was kept.
  resultsDates: string[] | null;
}

export interface CompanySecStore {
  // Never the copy of another company that had this symbol before.
  get(ticker: string): Promise<CompanySecRow | undefined>;
  // From the ticker registry. undefined: not a company Thesis knows. cik undefined: known, but not at the SEC.
  company(ticker: string): Promise<{ name: string; exchange: string; cik?: string } | undefined>;
  save(row: CompanySecRow): Promise<void>;
  // A company that was on the list and is not any more. `since`: the day the list no longer had it.
  unlisted?(ticker: string): Promise<{ name: string; exchange: string; since: string | null } | undefined>;
  // One reader per company at a time. true: this caller reads it now. false: somebody else is reading it, or has read it
  // since `seen`, the time of the copy this caller knows. Ends by itself after READING_SECONDS, so a reader that was cut off
  // blocks nobody for long.
  claim?(company: { ticker: string; cik: string; name: string }, seen: string | undefined): Promise<boolean>;
  // Somebody is reading this company now. false: nobody, or the last read has just failed.
  beingRead?(ticker: string): Promise<boolean>;
  // The read failed: the next one may try after a few seconds.
  release?(ticker: string): Promise<void>;
}

// Longer than the SEC's two files may take (client.ts).
const READING_SECONDS = 30;
const RETRY_SECONDS = 5;
// company_sec.updated_at in the future: somebody is reading this company until then. A row of this time has nothing in it
// yet; it only says that the first read has begun.
const NOTHING_YET = new Date(0).toISOString();

type Numbers = Pick<
  CompanySecRow,
  "keyNumbers" | "quarters" | "stress" | "history" | "quarterHistory" | "checks" | "beforeBuy"
>;

// The quarters, the stress figures, the histories, the check figures and the free part of the sceptic lie inside the key_numbers column (jsonb), and only
// there: a row keeps them apart, so the answers that send the key numbers stay as they are.
export function numbersToJson(row: Numbers): string | null {
  return row.keyNumbers
    ? JSON.stringify({
      ...row.keyNumbers,
      quarters: row.quarters,
      stress: row.stress,
      history: row.history,
      quarter_history: row.quarterHistory,
      checks: row.checks,
      before_buy: row.beforeBuy,
    })
    : null;
}

export function numbersFromJson(raw: unknown): Numbers {
  if (!raw || typeof raw !== "object") return { keyNumbers: null };
  const { quarters, stress, history, quarter_history, checks, before_buy, ...keyNumbers } = raw as
    & KeyNumbers
    & {
      quarters?: unknown;
      stress?: unknown;
      history?: unknown;
      quarter_history?: unknown;
      checks?: unknown;
      before_buy?: unknown;
    };
  return {
    keyNumbers,
    ...(Array.isArray(quarters) ? { quarters: quarters as SalesQuarter[] } : {}),
    ...(stress !== undefined ? { stress: stress as StressFacts | null } : {}),
    ...(history !== undefined ? { history: history as CompanyHistory | null } : {}),
    ...(quarter_history !== undefined ? { quarterHistory: quarter_history as QuarterHistory | null } : {}),
    ...(checks !== undefined ? { checks: checks as CheckFigures | null } : {}),
    ...(before_buy !== undefined ? { beforeBuy: before_buy as FreePart | null } : {}),
  };
}

export const pgCompanySecStore: CompanySecStore = {
  async get(ticker) {
    const [row] = await db()`
      select c.*, r.raw_payload->>'cik' as listed_cik
        from company_sec c left join ticker_registry r on r.symbol = c.ticker
       where c.ticker = ${ticker}`;
    if (!row || iso(row.filings_fetched_at) === NOTHING_YET || !sameCompany(row.cik, row.listed_cik)) {
      return undefined;
    }
    return {
      ticker,
      cik: String(row.cik),
      companyName: String(row.company_name),
      filings: Array.isArray(row.filings) ? row.filings as CompanyFiling[] : [],
      filingsFetchedAt: iso(row.filings_fetched_at) ?? new Date(0).toISOString(),
      ...numbersFromJson(row.key_numbers),
      numbersAccession: row.numbers_accession ? String(row.numbers_accession) : null,
      numbersFetchedAt: iso(row.numbers_fetched_at) ?? null,
      resultsDates: Array.isArray(row.results_dates) ? row.results_dates as string[] : null,
    };
  },

  async company(ticker) {
    const [row] = await db()`
      select company_name, exchange, raw_payload->>'cik' as cik from ticker_registry
       where symbol = ${ticker} and is_supported = true and listing_status = 'active'`;
    if (!row) return undefined;
    return {
      name: String(row.company_name),
      exchange: String(row.exchange),
      cik: row.cik ? String(row.cik) : undefined,
    };
  },

  async unlisted(ticker) {
    const [row] = await db()`
      select company_name, exchange, last_synced_at from ticker_registry
       where symbol = ${ticker} and is_supported = true and listing_status = 'delisted'`;
    if (!row) return undefined;
    return {
      name: String(row.company_name),
      exchange: String(row.exchange),
      since: iso(row.last_synced_at)?.slice(0, 10) ?? null,
    };
  },

  async claim({ ticker, cik, name }, seen) {
    const rows = await db()`
      insert into company_sec as c (ticker, cik, company_name, filings_fetched_at, updated_at)
      values (${ticker}, ${cik}, ${name}, ${NOTHING_YET}, now() + make_interval(secs => ${READING_SECONDS}))
      on conflict (ticker) do update set updated_at = excluded.updated_at
        where c.updated_at <= now()
          and (date_trunc('milliseconds', c.filings_fetched_at) = ${seen ?? NOTHING_YET}
               or c.cik <> excluded.cik)
      returning ticker`;
    return rows.length > 0;
  },

  async beingRead(ticker) {
    // A read that began holds the row for READING_SECONDS, a failed one only for RETRY_SECONDS.
    const rows = await db()`
      select 1 from company_sec
       where ticker = ${ticker} and updated_at > now() + make_interval(secs => ${RETRY_SECONDS})`;
    return rows.length > 0;
  },

  async release(ticker) {
    await db()`
      update company_sec set updated_at = now() + make_interval(secs => ${RETRY_SECONDS}) where ticker = ${ticker}`;
  },

  async save(row) {
    // JSON goes in as text cast to jsonb: a jsonb parameter would be encoded twice (financials_store.ts).
    const numbers = numbersToJson(row);
    const dates = row.resultsDates ? JSON.stringify(row.resultsDates) : null;
    await db()`
      insert into company_sec (ticker, cik, company_name, filings, filings_fetched_at, key_numbers,
                               numbers_accession, numbers_fetched_at, results_dates, updated_at)
      values (${row.ticker}, ${row.cik}, ${row.companyName}, ${JSON.stringify(row.filings)}::text::jsonb,
              ${row.filingsFetchedAt}, ${numbers}::text::jsonb, ${row.numbersAccession},
              ${row.numbersFetchedAt}, ${dates}::text::jsonb, now())
      on conflict (ticker) do update set
        cik = excluded.cik, company_name = excluded.company_name, filings = excluded.filings,
        filings_fetched_at = excluded.filings_fetched_at, key_numbers = excluded.key_numbers,
        numbers_accession = excluded.numbers_accession, numbers_fetched_at = excluded.numbers_fetched_at,
        results_dates = excluded.results_dates, updated_at = now()`;
  },
};

// Since when this symbol belongs to the company it has now. undefined: as far as Thesis knows it was never another one's.
// A Deep Dive made before that day is about the other company and must not be handed out under this symbol.
export async function symbolMovedAt(ticker: string): Promise<string | undefined> {
  const [row] = await db()`
    select raw_payload->>'cik' as cik, raw_payload->>'cik_before' as before, raw_payload->>'cik_changed_at' as at
      from ticker_registry where symbol = ${ticker}`;
  return row?.at && !sameCompany(row.cik, row.before) ? iso(row.at) : undefined;
}
