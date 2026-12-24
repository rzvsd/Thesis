// Ported from apps/product-api/tests/market-pulse-render.test.ts (removed with the old servers).
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { createPulseReport } from "../../exports/pulse/testdata.ts";
import { validateIncomingMarketPulseReport } from "./validation.ts";

Deno.test("incoming Pulse validation rejects headline links that are not http(s)", () => {
  const withLink = (source_url: string) => {
    const report = createPulseReport();
    const [headline] = report.morning_edition!.headline_digest;
    report.morning_edition!.headline_digest = [{ ...headline, source_url }];
    return validateIncomingMarketPulseReport(report).filter((error) => error.includes("source_url"));
  };
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd"]) {
    assertEquals(withLink(bad), [
      "morning_edition.headline_digest[0].source_url must be an http(s) URL when provided",
    ]);
  }
  assertEquals(withLink("https://example.com/ok"), []);
  assert(createPulseReport().morning_edition!.headline_digest.length > 0);
});
