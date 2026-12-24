// Tier limits and date helpers for the user, watchlist and holdings features. Owner: M1.
// Copied from apps/product-api/src/server.ts (watchlistLimitForTier, dailyDeepDiveLimitForTier,
// remainingDeepDives, dateInTimeZone, buildUpgradeRequiredPayload). Pure: no database.
import { env } from "../../_shared/env.ts";
import type { Tier } from "./users.ts";

// Sell monitoring, give away reading: followed names are the paid lever.
export function watchlistLimitForTier(tier: Tier): number {
  return tier === "PRO" ? 50 : 3;
}

// The PRO number is the ceiling everyone gets while Thesis is free, so its message names no plan.
export function nameLimitMessage(tier: Tier, limit: number, what: "Watchlist" | "Name"): string {
  return tier === "PRO"
    ? `You can follow up to ${limit} companies.`
    : `${what} limit reached for ${tier} tier (${limit}).`;
}

// Limit for on-demand Deep Dive generation only. -1 = no limit (no tier uses it now). A reused report never counts.
// While the owner is the only tester, one person may use the whole shared daily cap (owner, 2026-12-24). Before the app
// opens to others, set a lower number: then one account could use up the cap for everybody (audit S8).
export const DEFAULT_DAILY_DEEP_DIVES = 15;

export function dailyDeepDiveLimitForTier(tier: Tier): number {
  const n = Number(env(tier === "PRO" ? "DEEP_DIVE_PRO_DAILY_LIMIT" : "DEEP_DIVE_FREE_DAILY_LIMIT"));
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_DAILY_DEEP_DIVES;
}

export function remainingDeepDives(limit: number, usedToday: number): number {
  if (limit < 0) return -1;
  return Math.max(0, limit - usedToday);
}

// Old config: SUBSCRIPTION_TIMEZONE, default America/New_York.
export function subscriptionTimeZone(): string {
  return env("SUBSCRIPTION_TIMEZONE")?.trim() || "America/New_York";
}

// YYYY-MM-DD in the given zone.
export function dateInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function upgradeRequiredBody(feature: string, errorMessage: string): Record<string, unknown> {
  return { error: "upgrade_required", feature, error_message: errorMessage };
}
