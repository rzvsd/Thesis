// The time zone of the owner's days.
import { env } from "../../_shared/env.ts";

const DEFAULT_ZONE = "Europe/Bucharest";

export function zoneOr(value: string | undefined, fallback: string): string {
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
