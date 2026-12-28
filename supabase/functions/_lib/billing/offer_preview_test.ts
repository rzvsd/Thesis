import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { CompanyFactsJson } from "../sec/fact_pack/companyfacts.ts";
import { offerPreview, previewOf } from "./offer_preview.ts";

// Yearly numbers as the SEC lists them, one annual report per year, newest last.
function facts(rows: Record<string, number[]>, last = 2026): CompanyFactsJson {
  const gaap: Record<string, unknown> = {};
  for (const [concept, values] of Object.entries(rows)) {
    const at = (i: number) => last - values.length + 1 + i;
    gaap[concept] = {
      units: {
        USD: values.map((val, i) => ({
          start: `${at(i)}-01-01`,
          end: `${at(i)}-12-31`,
          val,
          accn: `a-${at(i)}`,
          fy: at(i),
          fp: "FY",
          form: "10-K",
          filed: `${at(i) + 1}-02-01`,
        })),
      },
    };
  }
  return { cik: 1, entityName: "SAMPLE CORP", facts: { "us-gaap": gaap } } as unknown as CompanyFactsJson;
}

Deno.test("offer preview: counts the report's failing tests and gives three plain numbers", () => {
  const got = previewOf(
    "SMPL",
    "SAMPLE CORP",
    facts({
      Revenues: [100, 120, 150, 200],
      OperatingIncomeLoss: [30, 36, 45, 60],
      NetIncomeLoss: [20, 24, 30, 50],
      // Half of the profit arrives as cash: that test fails. There is no share count: that one is unknown.
      NetCashProvidedByUsedInOperatingActivities: [15, 17, 20, 30],
      PaymentsToAcquirePropertyPlantAndEquipment: [5, 5, 5, 5],
    }),
  );
  assertEquals(got, {
    ticker: "SMPL",
    company: "Sample",
    period: null,
    fiscal_year: 2026,
    tests: { on: 1, unknown: 1 },
    questions: ["strongest_argument", "which_light"],
    value_estimate: false,
    currency: "USD",
    sales: 200,
    profit_per_100: 25,
    sales_before: { years: 3, value: 100 },
  });
});

Deno.test("offer preview: says whether the Deep Dive can estimate what a share is worth, as the report itself does", () => {
  const rows = {
    Revenues: [100, 120, 150, 200],
    NetIncomeLoss: [20, 24, 30, 50],
    NetCashProvidedByUsedInOperatingActivities: [25, 30, 36, 60],
    PaymentsToAcquirePropertyPlantAndEquipment: [5, 5, 5, 5],
    CashAndCashEquivalentsAtCarryingValue: [40, 40, 40, 40],
    LongTermDebt: [10, 10, 10, 10],
  };
  // What a company has on one day carries no start.
  const onTheDay = (json: CompanyFactsJson) => {
    for (const concept of ["CashAndCashEquivalentsAtCarryingValue", "LongTermDebt"]) {
      for (const fact of json.facts["us-gaap"][concept].units.USD) delete (fact as { start?: string }).start;
    }
    return json;
  };
  const all = onTheDay(facts(rows));
  const shares = structuredClone(all.facts["us-gaap"].NetIncomeLoss.units.USD).map((f) => ({
    ...f,
    val: 10,
  }));
  (all.facts["us-gaap"] as Record<string, unknown>).WeightedAverageNumberOfDilutedSharesOutstanding = {
    units: { shares },
  };
  assertEquals(previewOf("SMPL", "S", all)?.value_estimate, true);
  // The same company without cash left over in one of the last three years: no estimate.
  const burning = onTheDay(facts({ ...rows, NetCashProvidedByUsedInOperatingActivities: [25, 30, 2, 60] }));
  (burning.facts["us-gaap"] as Record<string, unknown>).WeightedAverageNumberOfDilutedSharesOutstanding = {
    units: { shares },
  };
  assertEquals(previewOf("SMPL", "S", burning)?.value_estimate, false);
});

Deno.test("offer preview: a loss stays a loss, and one year has nothing to compare with", () => {
  const got = previewOf("SMPL", "SAMPLE CORP", facts({ Revenues: [100], NetIncomeLoss: [-30] }));
  assertEquals([got?.profit_per_100, got?.sales_before, got?.tests], [-30, null, { on: 0, unknown: 4 }]);
});

Deno.test("offer preview: nothing to say without a company, its SEC number or its numbers", async () => {
  const sec = { companyFacts: () => Promise.resolve(null) };
  const ask = (known: { name: string; cik?: string } | undefined) =>
    offerPreview({ company: () => Promise.resolve(known), sec }, "SMPL");
  assertEquals([await ask(undefined), await ask({ name: "S" }), await ask({ name: "S", cik: "1" })], [
    undefined,
    undefined,
    undefined,
  ]);
  assertEquals(previewOf("SMPL", "S", facts({})), undefined);
});

Deno.test("offer preview: an older year as it stood then, a quarter with the last full year before it", () => {
  const all = facts({ Revenues: [100, 120, 150, 200], NetIncomeLoss: [20, 24, 30, 50] });
  // 2024 told again in the report on 2025, with another number: the report on 2024 did not have it.
  const sales = all.facts["us-gaap"].Revenues.units.USD;
  sales.push({ ...sales[1], val: 90, accn: "a-2025", fy: 2025, filed: "2026-02-01" });
  const ask = (period?: string) => {
    const got = previewOf("SMPL", "S", all, period);
    return got && [got.period, got.fiscal_year, got.sales, got.sales_before?.years];
  };
  assertEquals(ask("2024-FY"), ["2024-FY", 2024, 120, 1]);
  assertEquals(ask("2025-Q1"), ["2025-Q1", 2024, 120, 1]);
  assertEquals(ask("2024-Q4"), ["2024-Q4", 2024, 120, 1]);
  assertEquals(ask("2027-Q2"), ["2027-Q2", 2026, 200, 3]);
  assertEquals(ask(), [null, 2026, 200, 3]);
  assertEquals(ask("2019-FY"), undefined);
  // The report on 2024 gives 2023 too, in the old way of counting: that is no year to compare with any more.
  sales.push({ ...sales[0], accn: "a-2024", fy: 2024, filed: "2025-02-01" });
  assertEquals(ask(), [null, 2026, 200, 2]);
  assertEquals(ask("2024-FY"), ["2024-FY", 2024, 120, 1]);
});

Deno.test("offer preview: a bank gets no light for its cash (finding 07)", () => {
  const all = facts({
    Revenues: [100, 120, 150, 200],
    NetIncomeLoss: [20, 24, 30, 50],
    NetCashProvidedByUsedInOperatingActivities: [15, 17, 20, 30],
    PaymentsToAcquirePropertyPlantAndEquipment: [5, 5, 5, 5],
  });
  assertEquals(previewOf("SMPL", "S", all)?.tests, { on: 1, unknown: 2 });
  assertEquals(previewOf("SMPL", "S", all, undefined, "bank")?.tests, { on: 0, unknown: 3 });
});
