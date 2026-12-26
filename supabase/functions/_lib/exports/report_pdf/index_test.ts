import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { buildInstitutionalPdfExport } from "./index.ts";
import { warningLineLabel } from "../../reports/label_map.ts";
import { buildKillSwitchCards } from "./view_builders.ts";
import { sampleInstitutionalReport } from "../../reports/testdata/editorial_institutional.ts";
import { sampleLegacyReport, sampleSparseReport } from "../../reports/testdata/editorial_sparse.ts";

// Page counts and sizes match the old buildLegacyInstitutionalPdfExport on the same fixtures
// (checked byte for byte against apps/product-api/src/report-pdf.ts when this was ported).
// The byte counts moved once since, on 2026-12-26: the words around the warning lines changed.
const cases = [
  { name: "institutional", report: sampleInstitutionalReport("job-1", "rep-1"), pages: 10, bytes: 64215 },
  { name: "sparse", report: sampleSparseReport("job-2", "rep-2"), pages: 6, bytes: 34646 },
  { name: "legacy", report: sampleLegacyReport("job-3", "rep-3"), pages: 6, bytes: 30630 },
];

for (const c of cases) {
  Deno.test(`report PDF (${c.name}) renders like the old writer`, () => {
    const started = performance.now();
    const pdf = buildInstitutionalPdfExport(c.report);
    const ms = performance.now() - started;
    const text = new TextDecoder().decode(pdf.buffer);
    assert(text.startsWith("%PDF-1.4\n"));
    assert(text.endsWith("%%EOF"));
    assertEquals(pdf.pageCount, c.pages);
    assertEquals(pdf.buffer.byteLength, c.bytes);
    assert(ms < 500, `render took ${ms} ms`);
  });
}

Deno.test("report PDF: a warning line that Thesis does not watch is one the reader checks", () => {
  const before = Deno.env.get("PRICE_DISPLAY_LICENSED");
  Deno.env.delete("PRICE_DISPLAY_LICENSED");
  try {
    const report = sampleInstitutionalReport("job-1", "rep-1");
    const cards = buildKillSwitchCards(report);
    assertEquals(cards.map((c) => c.title), ["Check yourself", "Check yourself", "Check yourself"]);
    const text = new TextDecoder().decode(buildInstitutionalPdfExport(report).buffer);
    assert(text.includes("Check yourself"));
    assertEquals(/kill-switch/i.test(text), false);

    assertEquals(warningLineLabel("thesis_state"), "Thesis watches");
    assertEquals(warningLineLabel(undefined), "Check yourself");
    // Prices are only looked at with a licence to use them.
    assertEquals(warningLineLabel("price_move_pct"), "Check yourself");
    Deno.env.set("PRICE_DISPLAY_LICENSED", "true");
    assertEquals(warningLineLabel("price_move"), "Thesis watches");
  } finally {
    if (before === undefined) Deno.env.delete("PRICE_DISPLAY_LICENSED");
    else Deno.env.set("PRICE_DISPLAY_LICENSED", before);
  }
});
