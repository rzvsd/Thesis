import { assertEquals } from "jsr:@std/assert@1.0.13";
import {
  buildMacroStressSnapshot,
  legacySnapshotToMacroStress,
  macroStressToLegacySnapshot,
  toAppMacroStress,
} from "../research/macro_stress.ts";
import { macroSentence } from "./digest.ts";

// What the digest reads: the snapshot after its trip through the stored fear and greed row.
function stored(observations: { registry_id: string; value: number; category: string }[]) {
  return macroStressToLegacySnapshot(
    buildMacroStressSnapshot({ asOf: "2026-11-20", generatedAt: "2026-11-21T11:30:00Z", observations }),
  );
}

Deno.test("digest macro sentence says a stressed market is elevated, with the app's score", () => {
  const legacy = stored([
    { registry_id: "TREASURY_DAILY_10Y", value: 9, category: "rates" },
    { registry_id: "BLS_CPI_U_ALL_ITEMS", value: 9, category: "inflation" },
    { registry_id: "BLS_UNEMPLOYMENT_RATE", value: 12, category: "labor" },
  ]);
  const app = toAppMacroStress(legacy);
  assertEquals(app.state, "elevated");
  assertEquals(
    macroSentence(legacySnapshotToMacroStress(legacy)),
    `Market pressure is high, ${Math.round(app.score!)} of 100.`,
  );
});

Deno.test("digest macro sentence has no number without enough inputs", () => {
  assertEquals(
    macroSentence(legacySnapshotToMacroStress(stored([]))),
    "Market pressure is not available yet.",
  );
  assertEquals(macroSentence(undefined), "Market pressure is not available yet.");
});

Deno.test("digest macro sentence: a reading from over a week ago says nothing about this week", () => {
  const macro = legacySnapshotToMacroStress(stored([])); // of 20 November
  assertEquals(macroSentence(macro, "2026-11-27"), "Market pressure is not available yet.");
  assertEquals(macroSentence(macro, "2026-11-28"), "");
});
