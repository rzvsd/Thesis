import { assertEquals } from "jsr:@std/assert@1.0.13";
import { accessTier, audienceTier } from "./access.ts";
import { buildUserProfile } from "./profile.ts";
import { nameLimitMessage } from "./profile_limits.ts";

Deno.test("everyone gets PRO access; EVERYTHING_FREE=false brings the split back", () => {
  Deno.env.delete("EVERYTHING_FREE");
  assertEquals(accessTier("FREE"), "PRO");
  assertEquals(audienceTier("PRO"), { none: false });
  assertEquals(audienceTier("FREE"), { none: true });
  assertEquals(audienceTier(undefined), { none: false, tier: undefined });
  try {
    Deno.env.set("EVERYTHING_FREE", "false");
    assertEquals(accessTier("FREE"), "FREE");
    assertEquals(audienceTier("FREE"), { none: false, tier: "FREE" });
  } finally {
    Deno.env.delete("EVERYTHING_FREE");
  }
});

Deno.test("profile: open access and 50 names, but the daily Deep Dive limit follows the subscription", async () => {
  Deno.env.set("DEEP_DIVE_FREE_DAILY_LIMIT", "1");
  try {
    const profile = await buildUserProfile("u1", {
      findUser: (id) => Promise.resolve({ id, email: "x@device.thesis.invalid" }),
      subscription: () => Promise.resolve({ tier: "FREE", accessTier: "PRO" }),
      deepDiveUsage: () => Promise.resolve(0),
    });
    assertEquals([profile?.tier, profile?.watchlist_limit, profile?.daily_deep_dive_limit], ["PRO", 50, 1]);
  } finally {
    Deno.env.delete("DEEP_DIVE_FREE_DAILY_LIMIT");
  }
});

Deno.test("the limit message names no plan when everything is free", () => {
  assertEquals(nameLimitMessage("PRO", 50, "Watchlist"), "You can follow up to 50 companies.");
});
