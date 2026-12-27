import { assertEquals } from "jsr:@std/assert@1.0.13";
import { nearReport } from "./day_prices.ts";

const days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));

Deno.test("the nearest price to a report, and how many of its 21 days have one", () => {
  assertEquals(nearReport(days[30], days, new Set([days[30], days[29], days[31]])), { away: 0, days: 2 });
  assertEquals(nearReport(days[30], days, new Set([days[31]])), { away: 1, days: 0 });
  assertEquals(nearReport(days[30], days, new Set([days[20]])), { away: undefined, days: 1 });
  assertEquals(nearReport(days[5], days, new Set(days)), undefined);
  // Fewer than five trading days after the report: nobody knows yet.
  assertEquals(nearReport(days[35], days, new Set()), undefined);
});
