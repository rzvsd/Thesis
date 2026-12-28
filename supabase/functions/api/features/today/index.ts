// Feature "today": the Today page of the app (docs/rebuild/DECISIONS.md D9).
import { env } from "../../../_shared/env.ts";
import { json } from "../../../_shared/http.ts";
import { secClient } from "../../../_lib/sec/client.ts";
import { pgCompanySecStore } from "../../../_lib/sec/store.ts";
import { listWatchlistTickers } from "../../../_lib/store/watchlist.ts";
import { pgHeldDives } from "../../../_lib/what_changed/dives.ts";
import { buildToday, type TodayDeps } from "../../../_lib/today/today.ts";
import type { FeatureModule, Route, RouteContext } from "../../router.ts";
import { generalLimit, type Limiter, validationFailed } from "../user/http.ts";

const DEFAULT_REFRESH_HOURS = 6;

function pgDeps(): TodayDeps {
  const hours = Number(env("COMPANY_REFRESH_HOURS"));
  return {
    store: pgCompanySecStore,
    sec: secClient(),
    now: () => new Date(),
    followed: listWatchlistTickers,
    heldDives: pgHeldDives,
    maxAgeMs: (Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_REFRESH_HOURS) * 3600_000,
  };
}

export function todayRoutes(given?: TodayDeps, limit: Limiter = generalLimit): Route[] {
  const today = async ({ req, url, auth }: RouteContext) => {
    const limited = await limit(req, "/v1/today");
    if (limited) return limited;
    const part = Number(url.searchParams.get("part") ?? 0);
    if (!Number.isInteger(part) || part < 0) return validationFailed("part must be a whole number.");
    return json({ data: await buildToday(given ?? pgDeps(), auth.userId!, part) });
  };
  return [{ method: "GET", path: "/v1/today", auth: "user", handler: today }];
}

export const feature: FeatureModule = { name: "today", owner: "M1", routes: todayRoutes() };
