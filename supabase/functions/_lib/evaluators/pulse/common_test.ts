import { assertEquals } from "jsr:@std/assert@1.0.13";
import { displayMove, toCanonicalEventEvidence } from "./common.ts";
import type { CanonicalEvent } from "./contracts.ts";

// Phone test (Today): the tape said "-11 bps" for the 10-year while the Pulse text said "-2.50%".
Deno.test("a rate move reads in basis points, as on the app's tape", () => {
  assertEquals(displayMove({ family: "rates", daily_change: -0.11, daily_change_pct: -2.5 }), "-11 bps");
  assertEquals(displayMove({ family: "rates", daily_change: 0.03, daily_change_pct: 0.7 }), "+3 bps");
});

Deno.test("other moves, and a rate without its point change, read in percent", () => {
  assertEquals(displayMove({ family: "equity_index", daily_change: 40, daily_change_pct: 0.7 }), "+0.70%");
  assertEquals(displayMove({ family: "rates", daily_change_pct: -2.5 }), "-2.50%");
});

// Phone test (Pulse): the source of a filing opened a file of raw data.
Deno.test("the source of a filing is that filing, else the source's own address", () => {
  const address = "https://data.sec.gov/submissions/CIK0000320193.json";
  const event = (metadata: Record<string, unknown>) =>
    toCanonicalEventEvidence({
      family: "filing_posted",
      title: "AAPL latest SEC filing",
      retrieved_at: "2026-12-23T11:30:00Z",
      source: { source: { source_name: "SEC", source_url: address } },
      metadata,
    } as unknown as CanonicalEvent);
  assertEquals(
    event({ cik: "0000320193", accession_number: "0001140361-26-048649" }).url,
    "https://www.sec.gov/Archives/edgar/data/320193/000114036126048649/0001140361-26-048649-index.htm",
  );
  assertEquals(event({ cik: "0000320193", accession_number: null }).url, address);
});
