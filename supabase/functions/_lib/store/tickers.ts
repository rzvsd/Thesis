// Ticker registry and coverage reads. Owner of this module: M1. Tables ticker_registry and
// ticker_coverage belong to M3; this module only reads them. SQL from PostgresStore in apps/product-api.
import { db } from "./common.ts";

export const TICKER_PATTERN = /^[A-Z.-]{1,12}$/;

// The registry stores class shares with a dot (BRK.B). The SEC list and some brokers write BRK-B, so a dash
// in a symbol means the same as a dot: both spellings resolve to the registry row.
export function registrySymbol(value: string): string {
  return value.trim().toUpperCase().replaceAll("-", ".");
}

// Short forms that stay in capitals when a name is recased.
const CAPS_WORDS = new Set([
  "LLC",
  "LP",
  "PLC",
  "SA",
  "NV",
  "AG",
  "SE",
  "ADR",
  "REIT",
  "II",
  "III",
  "IV",
  "USA",
  "US",
]);

// Small connector words, lower-cased when not the first word ("BANK OF AMERICA" -> "Bank of America").
const SMALL_WORDS = new Set(["OF", "AND", "THE", "FOR", "DE"]);

// The SEC writes most company names in capitals ("MICROSOFT CORP") and some in mixed case ("Apple Inc.").
// A name in capitals gets each word and each hyphen part capitalised ("COCA-COLA CO" -> "Coca-Cola Co"). A name
// with a lower-case letter is kept as written. Words with a digit, "&" or "/", dotted initials ("U.S.") and the
// short forms in CAPS_WORDS stay as they are ("3M", "AT&T", "/DE/", "PLC"). A heuristic: brand casing such as
// "NVIDIA" becomes "Nvidia".
export function displayCompanyName(name: string): string {
  if (/[a-z]/.test(name)) return name;
  return name.split(" ").map((word, index) => {
    if (index > 0 && SMALL_WORDS.has(word)) return word.toLowerCase();
    if (/[0-9&/]/.test(word) || /^(?:[A-Z]\.){2,},?$/.test(word)) return word;
    if (CAPS_WORDS.has(word.replace(/[.,]+$/, ""))) return word;
    return word.split("-").map((part) =>
      part.toLowerCase().replace(/[a-z]/, (letter) => letter.toUpperCase())
    ).join("-");
  }).join(" ");
}

// Trim, upper-case, write class shares with a dot and check against the US symbol pattern. Undefined when
// not valid.
export function normalizeTicker(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const ticker = registrySymbol(value);
  return ticker && TICKER_PATTERN.test(ticker) ? ticker : undefined;
}

export interface TickerSearchResult {
  symbol: string;
  company_name: string;
  exchange: "NASDAQ" | "NYSE";
}

export async function searchTickers(query: string, limit: number): Promise<TickerSearchResult[]> {
  const normalized = query.trim().toUpperCase();
  if (!normalized) return [];
  // Names match the text as typed ("Coca-Cola"); symbols match the registry spelling ("BRK-B" finds BRK.B).
  // LIKE wildcards in the text are matched literally.
  const symbol = escapeLike(registrySymbol(normalized));
  const name = escapeLike(normalized);
  const symbolLike = `%${symbol}%`;
  const symbolPrefix = `${symbol}%`;
  const nameLike = `%${name}%`;
  const rows = await db()`
    select symbol, company_name, exchange
      from ticker_registry
     where is_supported = true
       and listing_status = 'active'
       and (upper(symbol) like ${symbolLike} or upper(company_name) like ${nameLike})
     order by
       case
         when upper(symbol) = ${registrySymbol(normalized)} then 0
         when upper(symbol) like ${symbolPrefix} then 1
         else 2
       end,
       symbol asc
     limit ${limit}`;
  return rows.map((row) => ({
    symbol: String(row.symbol),
    company_name: String(row.company_name),
    exchange: String(row.exchange) as TickerSearchResult["exchange"],
  }));
}

// Escapes LIKE wildcards; Postgres uses backslash as the default LIKE escape character.
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function isSupportedTicker(symbol: string): Promise<boolean> {
  const normalized = registrySymbol(symbol);
  if (!normalized) return false;
  const rows = await db()`
    select 1 from ticker_registry
     where symbol = ${normalized}
       and is_supported = true
       and listing_status = 'active'`;
  return rows.length > 0;
}

// One query for many symbols (holdings import). Returns the supported ones.
export async function supportedTickers(symbols: string[]): Promise<Set<string>> {
  const list = [...new Set(symbols.map(registrySymbol).filter((s) => s.length > 0))];
  if (list.length === 0) return new Set();
  const rows = await db()`
    select symbol from ticker_registry
     where symbol = any(${list}::text[])
       and is_supported = true
       and listing_status = 'active'`;
  return new Set(rows.map((row) => String(row.symbol)));
}

// Covered = the historical sync ingested the ticker (old deep-dive-precompute.ts).
const COVERED_SYNC_STATUSES = new Set(["success", "partial"]);
export const COVERAGE_LIST_LIMIT = 10_000;

export async function listCoveredTickers(limit = COVERAGE_LIST_LIMIT): Promise<string[]> {
  const bounded = Math.max(1, limit);
  const rows = await db()`
    select ticker
      from ticker_coverage
     where last_sync_status in ('success', 'partial')
     order by backfill_tier asc, ticker asc
     limit ${bounded}`;
  return rows.map((row) => String(row.ticker).trim().toUpperCase());
}

export async function isCoveredTicker(ticker: string): Promise<boolean> {
  const normalized = ticker.trim().toUpperCase();
  if (!normalized) return false;
  const rows = await db()`select last_sync_status from ticker_coverage where ticker = ${normalized}`;
  return rows.length > 0 && COVERED_SYNC_STATUSES.has(String(rows[0].last_sync_status));
}
