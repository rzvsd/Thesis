// Who may use what. Owner decision 2026-12-22 (DECISIONS D8): Thesis is free, everything except new Deep Dives is
// open to everyone. The features still ask "FREE or PRO?", so the one answer changes here: everyone gets PRO access.
// The stored subscription stays as it is and still sets the daily Deep Dive limit.
// Setting EVERYTHING_FREE=false on the api brings the old Free and Pro split back.
import { env } from "../../_shared/env.ts";
import type { Tier } from "./users.ts";

export function everythingFree(): boolean {
  return env("EVERYTHING_FREE")?.trim().toLowerCase() !== "false";
}

export function accessTier(subscribed: Tier): Tier {
  return everythingFree() ? "PRO" : subscribed;
}

// For "send this to FREE users" or "to PRO users" queries. `none`: nobody is on that tier. Otherwise `tier` is the
// filter to put in the query (undefined = everyone).
export function audienceTier(tier: Tier | undefined): { none: true } | { none: false; tier?: Tier } {
  if (!everythingFree() || !tier) return { none: false, tier };
  return tier === "FREE" ? { none: true } : { none: false };
}
