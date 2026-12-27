// Ticker registry and coverage reads. Owner of this module: M1. Tables ticker_registry and
// ticker_coverage belong to M3; this module only reads them. SQL from PostgresStore in apps/product-api.
import { db } from "./common.ts";
import { NICKNAMES } from "./ticker_nicknames.ts";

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

// Endings that say what kind of company it is, not which one. "Coca Cola Co" and "Coca-Cola" are the same name.
const NAME_ENDINGS =
  "( (inc|incorporated|corp|corporation|co|company|companies|ltd|limited|plc|llc|lp|sa|nv|ag|se|and|the|group|" +
  "holding|holdings|s a|n v|l p))+$";
const LAST_ENDINGS = new RegExp(NAME_ENDINGS);

export interface SearchText {
  symbol: string; // as the registry writes it: "BRK.B" for "$brk b"
  words: string; // "coca cola"
  joined: string; // "cocacola"
}

// What a person typed, in the form it is compared in: no punctuation or accents, "&" is "and", "McDonald's" is one
// word. Undefined when no letter or digit is left.
export function searchText(query: string): SearchText | undefined {
  const typed = query.trim().replace(/^\$+/, "").trim();
  const symbol = typed.toUpperCase().replace(/[-\s]+/g, ".").replace(/[^A-Z0-9.]/g, "").replace(/^\.+/, "");
  const words = typed.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/['’‘`]/g, "").replaceAll("&", " and ").replace(/[^a-z0-9]+/g, " ").trim();
  if (!symbol || !words) return undefined;
  const core = words.replace(/^the /, "").replace(LAST_ENDINGS, "");
  return { symbol, words: core, joined: core.replaceAll(" ", "") };
}

// The order (audit E-2): the exact symbol, a nickname, the exact name, a name that starts with the text (whole words
// first) or a symbol that does, a later word that starts with it, the rest. Inside each step plain shares come before
// funds, and a shorter symbol first, which is mostly the older and larger company. Preferred shares, notes, units and
// warrants come last.
export async function searchTickers(query: string, limit: number): Promise<TickerSearchResult[]> {
  const text = searchText(query);
  if (!text) return [];
  const { symbol, words, joined } = text;
  const same = Object.hasOwn(NICKNAMES, joined) ? NICKNAMES[joined] : [];
  // "faceb" finds Meta while the person is still typing.
  const starts = joined.length < 4
    ? []
    : Object.entries(NICKNAMES).filter(([name]) => name.startsWith(joined)).flatMap(([, symbols]) => symbols);
  // `near` is a cheap first cut over the whole list; the patterns run only on what it leaves.
  const rows = await db()`
    with near as materialized (
      select symbol, company_name, exchange
        from ticker_registry
       where is_supported = true
         and listing_status = 'active'
         and (symbol like ${`%${symbol}%`}
              or symbol = any(${same.concat(starts)}::text[])
              or translate(replace(lower(company_name), '&', 'and'), ' .,-/()\\''', '') like ${`%${joined}%`})
    ), named as materialized (
      select near.*,
             -- The state the SEC writes at the end ("CORP /DE/") is not part of the name.
             rtrim(regexp_replace(
               replace(replace(case when company_name ~ '[/\\\\]'
                                    then regexp_replace(lower(company_name), '\\s*[/\\\\][a-z ]{0,8}[/\\\\]?\\s*$', '')
                                    else lower(company_name) end, '''', ''), '&', ' and '),
               '^(the )?|[^a-z0-9]+', ' ', 'g')) as words
        from near
    ), ranked as materialized (
      select symbol, company_name, exchange,
             case
               when symbol = ${symbol} then 0
               when symbol = any(${same}::text[]) then 1
               when starts_with(joined, ${joined})
                 and replace(regexp_replace(words, ${NAME_ENDINGS}, ''), ' ', '') = ${joined} then 2
               when words || ' ' like any(array[${` ${words} %`}, ${` ${joined} %`}]) then 3
               when symbol like ${`${symbol}%`} or symbol = any(${starts}::text[])
                 or starts_with(joined, ${joined}) then 4
               when words like ${`% ${words}%`} then 5
               when words like ${`%${words}%`} or symbol like ${`%${symbol}%`} then 6
             end as step,
             symbol ~ '\\.[A-Z]{2,}$' or (length(symbol) = 5 and symbol !~ '([ABKV]|GOOGL)$' and exists (
               select 1 from ticker_registry plain
                where plain.symbol = left(named.symbol, 4) and plain.company_name = named.company_name
             )) as not_plain,
             words ~ '\\m(funds?|etf|etn|municipal|strats)\\M| trust$' as is_fund
        from (select *, replace(words, ' ', '') as joined from named) as named
    )
    select symbol, company_name, exchange
      from ranked
     where step is not null
     order by step > 0 and not_plain, step, array_position(${
    same.concat(starts)
  }::text[], symbol), is_fund, length(symbol), symbol
     limit ${limit}`;
  return rows.map((row) => ({
    symbol: String(row.symbol),
    company_name: String(row.company_name),
    exchange: String(row.exchange) as TickerSearchResult["exchange"],
  }));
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
