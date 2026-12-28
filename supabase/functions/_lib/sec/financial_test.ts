import { assertEquals } from "jsr:@std/assert@1.0.13";
import { financialKind, withoutDebtAndCash } from "./financial.ts";

Deno.test("banks, lenders, investment firms and insurers are known by the SEC's industry code", () => {
  const kinds: Array<[string, number | string | null | undefined, string | null]> = [
    ["JPMorgan", 6021, "bank"],
    ["a savings bank", "6035", "bank"],
    ["American Express", 6199, "finance"],
    ["Euronet", 6099, "finance"],
    ["Orix", 6159, "lender"],
    ["Goldman Sachs", 6211, "broker"],
    ["MetLife", 6311, "insurer"],
    ["Berkshire Hathaway", 6331, "insurer"],
    // Their debt and cash mean the ordinary thing.
    ["UnitedHealth", 6324, null],
    ["Visa", 7389, null],
    ["CME", 6200, null],
    ["an asset manager", 6282, null],
    ["an insurance agent", 6411, null],
    ["a real estate fund", 6798, null],
    ["Apple", "3571", null],
    ["unknown", null, null],
    ["unknown", undefined, null],
    ["unknown", "", null],
  ];
  for (const [name, sic, kind] of kinds) assertEquals(financialKind(sic), kind, name);
});

Deno.test("without debt and cash: the rest stays, the row that came in does too", () => {
  const row = { revenue: 5, debt_total: 9, free_cash_flow: 1, left_out: ["capex", "revenue"] };
  assertEquals<unknown>(withoutDebtAndCash([row]), [{ revenue: 5, left_out: ["revenue"] }]);
  assertEquals(row.debt_total, 9);
});
