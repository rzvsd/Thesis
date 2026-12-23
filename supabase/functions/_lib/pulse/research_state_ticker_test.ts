import { assertEquals } from "jsr:@std/assert@1.0.13";
import { tickerLine } from "./research_state.ts";

// Phone re-test 3 Dec: "AAPL: AAPL moved from current to triggered."
Deno.test("a name line never repeats its ticker", () => {
  assertEquals(
    tickerLine("AAPL", "AAPL moved from current to needs review."),
    "AAPL moved from current to needs review.",
  );
  assertEquals(tickerLine("AAPL", "Revenue grew 8%."), "AAPL: Revenue grew 8%.");
  assertEquals(tickerLine("META", "Metadata costs rose."), "META: Metadata costs rose.");
  assertEquals(tickerLine("A", "A strong quarter."), "A: A strong quarter.");
});
