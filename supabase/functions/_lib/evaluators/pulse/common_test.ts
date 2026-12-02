import { assertEquals } from "jsr:@std/assert@1.0.13";
import { displayMove } from "./common.ts";

// Phone test (Today): the tape said "-11 bps" for the 10-year while the Pulse text said "-2.50%".
Deno.test("a rate move reads in basis points, as on the app's tape", () => {
  assertEquals(displayMove({ family: "rates", daily_change: -0.11, daily_change_pct: -2.5 }), "-11 bps");
  assertEquals(displayMove({ family: "rates", daily_change: 0.03, daily_change_pct: 0.7 }), "+3 bps");
});

Deno.test("other moves, and a rate without its point change, read in percent", () => {
  assertEquals(displayMove({ family: "equity_index", daily_change: 40, daily_change_pct: 0.7 }), "+0.70%");
  assertEquals(displayMove({ family: "rates", daily_change_pct: -2.5 }), "-2.50%");
});
