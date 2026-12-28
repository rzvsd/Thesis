// Feature "watchlist". Owner: M1. Ported from apps/product-api/src/server.ts (GET/POST /watchlist,
// DELETE /watchlist/:ticker).
import type { FeatureModule, Route, RouteContext } from "../../router.ts";
import { apiError, json } from "../../../_shared/http.ts";
import { getUserTier, type Tier } from "../../../_lib/store/users.ts";
import { isSupportedTicker, normalizeTicker } from "../../../_lib/store/tickers.ts";
import { type EightChecks, eightChecksFrom } from "../../../_lib/checks/eight.ts";
import { financialKind } from "../../../_lib/sec/financial.ts";
import { type FollowedNumbers, pgFollowedNumbers } from "../../../_lib/checks/eight_pg.ts";
import {
  addWatchlistTicker,
  listWatchlistCompanies,
  listWatchlistPrices,
  listWatchlistTickers,
  removeWatchlistTicker,
  type WatchlistPrice,
} from "../../../_lib/store/watchlist.ts";
import {
  nameLimitMessage,
  upgradeRequiredBody,
  watchlistLimitForTier,
} from "../../../_lib/store/profile_limits.ts";
import { generalLimit, type Limiter, readJsonBody, validationFailed } from "../user/http.ts";
import { unknownTicker } from "../../../_lib/words.ts";

export interface WatchlistDeps {
  limit: Limiter;
  list(userId: string): Promise<string[]>;
  add(userId: string, ticker: string): Promise<string[]>;
  remove(userId: string, ticker: string): Promise<string[]>;
  isSupported(ticker: string): Promise<boolean>;
  tier(userId: string): Promise<Tier>;
  /** Newest close per followed name (and the one before it), stale or missing closes left out. */
  prices(userId: string): Promise<WatchlistPrice[]>;
  /** Ticker to company name for each followed name the registry knows. */
  companies(userId: string): Promise<Record<string, string>>;
  /** The yearly figures kept here for each followed company, without asking the SEC. */
  numbers(userId: string): Promise<FollowedNumbers[]>;
}

export const pgWatchlistDeps: WatchlistDeps = {
  limit: generalLimit,
  list: listWatchlistTickers,
  add: addWatchlistTicker,
  remove: removeWatchlistTicker,
  isSupported: isSupportedTicker,
  tier: getUserTier,
  prices: (userId) => listWatchlistPrices(userId),
  companies: listWatchlistCompanies,
  numbers: pgFollowedNumbers,
};

const BAD_TICKER = "ticker must be a valid US symbol.";

export function watchlistRoutes(deps: WatchlistDeps = pgWatchlistDeps): Route[] {
  // Old rate-limit buckets: "/watchlist" and "/watchlist/:ticker".
  const list = async ({ req, auth }: RouteContext) => {
    const limited = await deps.limit(req, "/watchlist");
    if (limited) return limited;
    return json({ data: await deps.list(auth.userId!) });
  };

  // Names board rows (phone test N-03): the last close and the day's change for each followed name. A dated end-of-day
  // close, never a live quote; the app shows market_date beside it. No row for a name without a recent close.
  // `companies` names every followed ticker the registry knows, priced or not (phone re-test R-4).
  const prices = async ({ req, auth }: RouteContext) => {
    const limited = await deps.limit(req, "/watchlist");
    if (limited) return limited;
    const userId = auth.userId!;
    const [rows, companies] = await Promise.all([deps.prices(userId), deps.companies(userId)]);
    return json({ data: rows.map(priceView), companies });
  };

  // The eight yes/no questions for every followed company (D31), from the figures kept here. `pending`: not read from the
  // SEC yet, or read before the figures were corrected or before a newer report. The app opens these one by one
  // (GET /v1/companies/:ticker), which reads them and answers with the same `eight_checks`.
  const checks = async ({ req, auth }: RouteContext) => {
    const limited = await deps.limit(req, "/watchlist");
    if (limited) return limited;
    const data: Record<string, EightChecks | null> = {};
    const pending: string[] = [];
    for (const row of await deps.numbers(auth.userId!)) {
      if (row.isDue) pending.push(row.ticker);
      if (row.isRead) {
        data[row.ticker] = eightChecksFrom(row.keyNumbers, row.history, financialKind(row.sic));
      }
    }
    return json({ data, pending });
  };

  const add = async ({ req, auth }: RouteContext) => {
    const limited = await deps.limit(req, "/watchlist");
    if (limited) return limited;
    const userId = auth.userId!;
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const ticker = normalizeTicker(read.body.ticker);
    if (!ticker) return validationFailed(BAD_TICKER);
    if (!(await deps.isSupported(ticker))) {
      return apiError(404, "ticker_not_found", unknownTicker);
    }
    const current = await deps.list(userId);
    const tier = await deps.tier(userId);
    const cap = watchlistLimitForTier(tier);
    if (!current.includes(ticker) && current.length >= cap) {
      return json(
        upgradeRequiredBody("watchlist_cap", nameLimitMessage(tier, cap, "Watchlist")),
        403,
      );
    }
    return json({ data: await deps.add(userId, ticker) });
  };

  const remove = async ({ req, auth, params }: RouteContext) => {
    const limited = await deps.limit(req, "/watchlist/:ticker");
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed(BAD_TICKER);
    return json({ data: await deps.remove(auth.userId!, ticker) });
  };

  return [
    { method: "GET", path: "/watchlist", auth: "user", handler: list },
    { method: "GET", path: "/watchlist/prices", auth: "user", handler: prices },
    { method: "GET", path: "/watchlist/checks", auth: "user", handler: checks },
    { method: "POST", path: "/watchlist", auth: "user", handler: add },
    { method: "DELETE", path: "/watchlist/:ticker", auth: "user", handler: remove },
  ];
}

function round(value: number, places: number): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

export function priceView(p: WatchlistPrice) {
  const change = p.previousClose == null ? null : p.close - p.previousClose;
  return {
    ticker: p.ticker,
    close: p.close,
    market_date: p.marketDate,
    previous_close: p.previousClose,
    previous_date: p.previousDate,
    change: change == null ? null : round(change, 4),
    change_pct: change == null || !p.previousClose ? null : round((change / p.previousClose) * 100, 4),
    provider: p.provider,
  };
}

export const feature: FeatureModule = {
  name: "watchlist",
  owner: "M1",
  routes: watchlistRoutes(),
};
