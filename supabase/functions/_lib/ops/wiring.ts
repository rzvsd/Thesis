// The settings of the owner's numbers and the watch, read from the environment (DECISIONS D16).
import { db } from "../../_shared/db.ts";
import { env } from "../../_shared/env.ts";
import { alarmUrl } from "./alarm.ts";
import { type Numbers, readNumbers } from "./numbers.ts";
import { pgWatchDeps, type WatchDeps } from "./watch.ts";

const DEFAULT_ZONE = "Europe/Bucharest";
// The same defaults as the Deep Dive cap itself (_lib/jobs/wiring.ts).
const DEFAULT_CAP = 15;
const DEFAULT_CAP_ZONE = "America/New_York";
// Shorter than this is too easy to guess, so the page stays off.
export const OWNER_KEY_MIN_LENGTH = 24;

function zoneOr(value: string | undefined, fallback: string): string {
  const zone = value?.trim();
  if (!zone) return fallback;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return zone;
  } catch {
    return fallback;
  }
}

// The days on the page are days in this zone. OWNER_TIME_ZONE changes it.
export function ownerZone(): string {
  return zoneOr(env("OWNER_TIME_ZONE"), DEFAULT_ZONE);
}

// The key of the page /owner. Not set, or too short: there is no page.
export function ownerKey(): string | undefined {
  const key = env("OWNER_PAGE_KEY")?.trim() ?? "";
  return key.length >= OWNER_KEY_MIN_LENGTH ? key : undefined;
}

function dayIn(zone: string, now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now);
}

export function ownerNumbers(now: Date): Promise<Numbers> {
  const cap = Number.parseInt(env("DEEP_DIVE_DAILY_CAP") ?? "", 10);
  return readNumbers(db(), {
    now,
    zone: ownerZone(),
    capDay: dayIn(zoneOr(env("SUBSCRIPTION_TIMEZONE"), DEFAULT_CAP_ZONE), now),
    cap: Number.isFinite(cap) && cap > 0 ? cap : DEFAULT_CAP,
  });
}

export function watchDeps(): WatchDeps {
  return pgWatchDeps(db, ownerNumbers);
}

export const alarmsOn = (): boolean => alarmUrl() !== undefined;
