import { assertEquals } from "jsr:@std/assert@1.0.13";
import { CONTRACTS, factsFile, type TestFact } from "./sales_testdata.ts";
import { sicOf, stressFactsFrom } from "./stress_facts.ts";

// One yearly report: the year itself and the years it repeats, newest first.
const report = (year: number, ...amounts: number[]): TestFact[] =>
  amounts.map((val, i) => ({
    start: `${year - i}-01-01`,
    end: `${year - i}-12-31`,
    val,
    accn: `0000000001-${String(year + 1).slice(2)}-000001`,
    form: "10-K",
    filed: `${year + 1}-02-10`,
  }));

Deno.test("stress figures: the newest year, and three years before counted the same way", () => {
  const facts = stressFactsFrom(
    factsFile({
      Revenues: [...report(2022, 100, 80), ...report(2025, 200, 150, 120)],
      PaymentsToAcquirePropertyPlantAndEquipment: [...report(2022, 10), ...report(2025, 60)],
      OperatingIncomeLoss: report(2025, 50, 40),
      // Given for an older year only: not this year's interest.
      InterestExpense: report(2022, 7),
      InterestExpenseNonoperating: report(2025, 3),
    }),
    7372,
  );
  assertEquals(facts, {
    sic: 7372,
    year_end: "2025-12-31",
    accession: "0000000001-26-000001",
    sales: 200,
    sales_before: 100,
    equipment: 60,
    equipment_before: 10,
    operating_income: 50,
    pretax_income: null,
    interest: 3,
    profit_abroad: null,
    profit_at_home: null,
    fuel: null,
    worst_fall: null,
    years_compared: 2,
  });
  assertEquals(stressFactsFrom({}, 1), null);
  assertEquals([sicOf({ sic: "3674" }), sicOf({ sic: "" }), sicOf(null)], [3674, null, null]);
});

Deno.test("stress figures: another tag is only used when both agree on the years they share", () => {
  const before = (shared: number) =>
    stressFactsFrom(
      factsFile({ Revenues: report(2025, 400, 350, 300), [CONTRACTS]: report(2024, 350, shared, 280) }),
      null,
    )?.sales_before;
  assertEquals(before(300), 280);
  assertEquals(before(250), null);
});

Deno.test("stress figures: the worst year is the one its own report showed", () => {
  const facts = stressFactsFrom(
    factsFile({
      // The 2025 report counts 2024 without a part sold since: that is no fall of 2024.
      Revenues: [...report(2020, 60, 100), ...report(2024, 95, 90), ...report(2025, 80, 70, 90)],
    }),
    null,
  );
  assertEquals([facts?.worst_fall?.year_end, facts?.years_compared], ["2020-12-31", 3]);
  assertEquals(Math.round(facts!.worst_fall!.change * 100), -40);
});

Deno.test("stress figures: a bank's fees are not its sales", () => {
  // M&T Bank's kind of report: the only sales name holds the fees, a small part next to the interest it earns.
  const bank = stressFactsFrom(
    factsFile({
      [CONTRACTS]: report(2025, 136, 130),
      InterestAndDividendIncomeOperating: report(2025, 4693, 4500),
      NetIncomeLoss: report(2025, 900, 850),
    }),
    6022,
  );
  assertEquals([bank?.year_end, bank?.sales, bank?.sales_before], ["2025-12-31", null, null]);
});
