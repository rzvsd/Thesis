import { assertEquals } from "jsr:@std/assert@1.0.13";
import { productFor, productOf } from "./products.ts";

Deno.test("products: the first Deep Dive, an update, and an older period", () => {
  assertEquals(productFor("2026-Q3", []), "deep_dive");
  assertEquals(productFor("2026-Q3", ["2026-Q2"]), "deep_dive_update_quarter");
  assertEquals(productFor("2026-FY", ["2026-Q2", "2025-FY"]), "deep_dive_update_year");
  // Older than one they have, the same one, the same day under its other name, and one whose name is not known.
  assertEquals(productFor("2025-FY", ["2026-Q2"]), "deep_dive");
  assertEquals(productFor("2026-Q1", ["2025-FY", "2026-Q2"]), "deep_dive");
  assertEquals(productFor("2026-Q2", ["2026-Q2"]), "deep_dive");
  assertEquals(productFor("2025-FY", ["2025-Q4"]), "deep_dive");
  assertEquals(productFor(undefined, ["2026-Q2"]), "deep_dive");
});

Deno.test("products: only ours, and none sent is an app from before", () => {
  assertEquals([undefined, null, "deep_dive_update_year", "gold", 1].map(productOf), [
    "deep_dive",
    "deep_dive",
    "deep_dive_update_year",
    undefined,
    undefined,
  ]);
});
