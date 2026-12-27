import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { CompanyFactsJson } from "../../supabase/functions/_lib/sec/fact_pack/companyfacts.ts";
import { type Found, growth, lineOf, totals } from "./before_buy.ts";

const json = {
  facts: {
    "us-gaap": {
      InventoryNet: {
        units: { USD: [{ end: "2025-12-31", val: 100 }, { end: "2026-12-31", val: 212 }] },
      },
      Revenues: {
        units: {
          USD: [
            { start: "2025-01-01", end: "2025-12-31", val: 100 },
            { start: "2026-01-01", end: "2026-12-31", val: 165 },
            { start: "2026-10-01", end: "2026-12-31", val: 50 },
          ],
        },
      },
    },
  },
} as unknown as CompanyFactsJson;

Deno.test("before you buy: growth in a year, and none when a year is missing", () => {
  assertEquals(growth(json, ["InventoryNet"], "2026-12-31"), 112);
  assertEquals(growth(json, ["Revenues"], "2026-12-31"), 65, "a quarter is not a year");
  assertEquals(growth(json, ["InventoryNet"], "2025-12-31"), null);
  assertEquals(growth(json, ["Inventories"], "2026-12-31"), null);
});

Deno.test("before you buy: the count at the end", () => {
  const one: Found = {
    ticker: "ACME",
    form: "10-K",
    customers: { shares: [{ percent: 22, who: "Customer A" }], before: [], none: false, from: "marked" },
    risks: [90_000, 80_000],
    newRisks: 3,
    sales: 65,
    goods: 112,
    bills: null,
  };
  const none: Found = {
    ...one,
    customers: { shares: [], before: [], none: true, from: "sentence", quote: "No customer." },
    risks: [90_000, null],
    newRisks: 0,
    goods: null,
  };
  assertStringIncludes(lineOf(one), "customers marked 22% Customer A; risk pages 90k/80k, 3 new");
  assertStringIncludes(lineOf(none), 'none above 10%; risk pages 90k/no');
  const text = totals([one, none]).join("\n");
  for (
    const line of [
      "Companies read: 2",
      "A customer of 10% or more: 1",
      "none is that large: 1",
      "of about the same length: 1",
      "next to sales: 1",
    ]
  ) assertStringIncludes(text, line);
});
