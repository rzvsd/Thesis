// POST /internal/tickers/registry/ingest and /internal/tickers/registry/finalize (new; not in contract.md, which
// is frozen). Fill app.ticker_registry, the list of companies people can search and follow, from the SEC's free
// public company list. jobs/data/run_ticker_registry.py reads https://www.sec.gov/files/company_tickers_exchange.json
// and sends it here in batches, all with the same synced_at (the start of its run):
// - ingest upserts each NYSE/NASDAQ row and stamps it with synced_at. A new row is supported and active. An
//   existing row keeps manual blocks (is_supported = false, suspended), and a row from another feed keeps its
//   data and feed (only the stamp changes);
// - finalize, once every batch went in, marks the SEC rows that were not in this run as delisted. It refuses
//   when fewer rows were stamped than the job sent, or fewer than MIN_REGISTRY_ROWS, so a short or broken
//   download never empties the list.
// Running it twice is safe. Nothing here starts a report build or any paid work.
import { logInfo } from "../../_shared/log.ts";
import { displayCompanyName, registrySymbol, TICKER_PATTERN } from "../store/tickers.ts";
import type { EvalMeta, EvalResult } from "./result.ts";
import { fail, ok, validation } from "./result.ts";
import { isPlainRecord } from "./util.ts";

export const SEC_REGISTRY_FEED = "sec_company_tickers_exchange";
export const MAX_REGISTRY_BATCH = 2000;
export const MIN_REGISTRY_ROWS = 1000;
const MAX_COMPANY_NAME = 200;
// A run takes minutes; a synced_at older than this is a stale or replayed request.
const MAX_SYNC_AGE_MS = 6 * 3_600_000;
const MAX_CLOCK_SKEW_MS = 5 * 60_000;
// Letters first, then letters and dots (the registry spelling of class shares, BRK.B).
const REGISTRY_SYMBOL_RE = /^[A-Z][A-Z.]{0,11}$/;
const EXCHANGES: Record<string, "NASDAQ" | "NYSE"> = { NASDAQ: "NASDAQ", NYSE: "NYSE" };

export interface RegistryRow {
  symbol: string;
  companyName: string;
  exchange: "NASDAQ" | "NYSE";
  cik: number | null;
  /** The symbol as the source wrote it (BRK-B). */
  sourceSymbol: string;
}

export interface TickerRegistryStore {
  /**
   * Insert new rows as supported and active (feed SEC). Existing SEC rows get the new name, exchange and payload
   * and turn active again unless suspended; is_supported is never changed. Rows from another feed keep their
   * data. Every row gets last_synced_at = syncedAt.
   */
  upsert(rows: RegistryRow[], syncedAt: string): Promise<number>;
  /** Rows stamped at or after syncedAt (any feed; SEC rows delisted by finalize left out): the rows this run saw. */
  countSynced(syncedAt: string): Promise<number>;
  /** Marks active rows of the feed stamped before syncedAt as delisted. Returns how many. */
  delistMissing(syncedAt: string, nowIso: string): Promise<number>;
}

export interface TickerRegistryDeps {
  store: TickerRegistryStore;
  now: () => Date;
}

export function parseRegistryRow(value: unknown): RegistryRow | undefined {
  if (!isPlainRecord(value)) return undefined;
  const rawSymbol = typeof value.symbol === "string" ? value.symbol : "";
  const symbol = registrySymbol(rawSymbol);
  if (!REGISTRY_SYMBOL_RE.test(symbol) || !TICKER_PATTERN.test(symbol)) return undefined;
  // Names in capitals are recased once, here, so search and followed names read "Microsoft Corp".
  const companyName = typeof value.company_name === "string"
    ? displayCompanyName(value.company_name.trim())
    : "";
  if (!companyName || companyName.length > MAX_COMPANY_NAME) return undefined;
  const exchange = typeof value.exchange === "string"
    ? EXCHANGES[value.exchange.trim().toUpperCase()]
    : undefined;
  if (!exchange) return undefined;
  const cik = typeof value.cik === "number" && Number.isInteger(value.cik) && value.cik > 0
    ? value.cik
    : null;
  return { symbol, companyName, exchange, cik, sourceSymbol: rawSymbol.trim().toUpperCase() };
}

function parseSyncedAt(value: unknown, now: Date): string | undefined {
  if (typeof value !== "string") return undefined;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return undefined;
  const age = now.getTime() - ms;
  if (age > MAX_SYNC_AGE_MS || age < -MAX_CLOCK_SKEW_MS) return undefined;
  return new Date(ms).toISOString();
}

const SYNCED_AT_RULE = "synced_at must be an ISO time from the last 6 hours.";

// Body: { synced_at, rows: [{ symbol, company_name, exchange, cik? }] }. Rows that are not NYSE/NASDAQ or not a
// valid US symbol are skipped and counted; a symbol twice in one batch keeps the first row.
export async function ingestTickerRegistry(
  deps: TickerRegistryDeps,
  body: Record<string, unknown>,
  _meta: EvalMeta,
): Promise<EvalResult> {
  const syncedAt = parseSyncedAt(body.synced_at, deps.now());
  if (!syncedAt) return validation(SYNCED_AT_RULE);
  const raw = body.rows;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_REGISTRY_BATCH) {
    return validation(`rows must be an array of 1 to ${MAX_REGISTRY_BATCH} rows.`);
  }
  const rows = new Map<string, RegistryRow>();
  let skipped = 0;
  for (const item of raw) {
    const row = parseRegistryRow(item);
    if (!row || rows.has(row.symbol)) {
      skipped += 1;
      continue;
    }
    rows.set(row.symbol, row);
  }
  const upserted = rows.size > 0 ? await deps.store.upsert([...rows.values()], syncedAt) : 0;
  logInfo("Ticker registry rows ingested", { upserted, skipped });
  return ok({ status: "ok", upserted, skipped });
}

// Body: { synced_at, expected_count }. expected_count is how many distinct rows the job sent in this run.
export async function finalizeTickerRegistry(
  deps: TickerRegistryDeps,
  body: Record<string, unknown>,
  _meta: EvalMeta,
): Promise<EvalResult> {
  const now = deps.now();
  const syncedAt = parseSyncedAt(body.synced_at, now);
  if (!syncedAt) return validation(SYNCED_AT_RULE);
  const expected = body.expected_count;
  if (typeof expected !== "number" || !Number.isInteger(expected) || expected < 1) {
    return validation("expected_count must be a positive integer.");
  }
  const seen = await deps.store.countSynced(syncedAt);
  if (seen < expected || seen < MIN_REGISTRY_ROWS) {
    logInfo("Ticker registry finalize refused", { seen, expected });
    return fail(
      409,
      "registry_incomplete",
      `Only ${seen} of ${
        Math.max(expected, MIN_REGISTRY_ROWS)
      } rows arrived in this run; nothing was delisted.`,
    );
  }
  const delisted = await deps.store.delistMissing(syncedAt, now.toISOString());
  logInfo("Ticker registry finalized", { active: seen, delisted });
  return ok({ status: "ok", active: seen, delisted });
}

// In-memory store for tests, with the same rules as the Postgres one.
export interface MemoryRegistryRecord {
  symbol: string;
  companyName: string;
  exchange: string;
  listingStatus: "active" | "delisted" | "suspended";
  isSupported: boolean;
  sourceFeed: string;
  lastSyncedAt: string;
}

export class MemoryTickerRegistryStore implements TickerRegistryStore {
  rows = new Map<string, MemoryRegistryRecord>();

  upsert(rows: RegistryRow[], syncedAt: string): Promise<number> {
    for (const row of rows) {
      const existing = this.rows.get(row.symbol);
      if (!existing) {
        this.rows.set(row.symbol, {
          symbol: row.symbol,
          companyName: row.companyName,
          exchange: row.exchange,
          listingStatus: "active",
          isSupported: true,
          sourceFeed: SEC_REGISTRY_FEED,
          lastSyncedAt: syncedAt,
        });
        continue;
      }
      existing.lastSyncedAt = syncedAt;
      if (existing.sourceFeed !== SEC_REGISTRY_FEED) continue;
      existing.companyName = row.companyName;
      existing.exchange = row.exchange;
      if (existing.listingStatus !== "suspended") existing.listingStatus = "active";
    }
    return Promise.resolve(rows.length);
  }

  countSynced(syncedAt: string): Promise<number> {
    const at = Date.parse(syncedAt);
    return Promise.resolve(
      [...this.rows.values()].filter((r) =>
        Date.parse(r.lastSyncedAt) >= at &&
        (r.sourceFeed !== SEC_REGISTRY_FEED || r.listingStatus !== "delisted")
      ).length,
    );
  }

  delistMissing(syncedAt: string, nowIso: string): Promise<number> {
    const at = Date.parse(syncedAt);
    let count = 0;
    for (const row of this.rows.values()) {
      if (
        row.sourceFeed === SEC_REGISTRY_FEED && row.listingStatus === "active" &&
        Date.parse(row.lastSyncedAt) < at
      ) {
        row.listingStatus = "delisted";
        row.lastSyncedAt = nowIso;
        count += 1;
      }
    }
    return Promise.resolve(count);
  }
}
