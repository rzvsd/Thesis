import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import type { StressFacts } from "../sec/stress_facts.ts";
import { scoreScenario } from "./scenario_scores.ts";
import { NVIDIA } from "./testing.ts";
import { type ScenarioStressTemplateId, scenarioStressTemplateIds } from "./types.ts";

const facts = (over: Partial<StressFacts>): StressFacts => ({ ...NVIDIA, sic: 2000, ...over });
const score = (id: ScenarioStressTemplateId, over: Partial<StressFacts>) => scoreScenario(id, facts(over));

Deno.test("AI fades: fast sales count for technology only, faster spending for everyone", () => {
  assertEquals(score("ai_hype_burst", { sic: 3674 })?.score, 0.95);
  // The same sales at a drug maker are not AI sales.
  assertEquals(score("ai_hype_burst", {})?.score, 0);
  assertEquals(
    score("ai_hype_burst", { equipment: null })?.line,
    "It is not a technology company, so its sales growth is not counted.",
  );
  const microsoft = { sales: 331.8e9, sales_before: 211.9e9, equipment: 116e9, equipment_before: 28.1e9 };
  const found = score("ai_hype_burst", { sic: 7372, ...microsoft });
  assertEquals(found?.line, "Equipment spending went from 13% to 35% of sales in three years.");
  assert(found!.score > 0.8 && found!.score < 0.9);
  // Not technology to the SEC: only very large spending weighs as much.
  assertEquals(score("ai_hype_burst", microsoft)?.score, 0.8);
  assertEquals(score("ai_hype_burst", { ...microsoft, equipment: 49e9, equipment_before: 5e9 })?.score, 0.3);
  assertEquals(score("ai_hype_burst", { sales_before: null, equipment_before: null }), null);
});

Deno.test("rates: interest against operating profit; a bank or a gap gives no score", () => {
  assertEquals(score("rates_higher_for_longer", { interest: 1, operating_income: 4 }), {
    score: 0.5,
    line: "Interest on its debt takes 25% of its operating profit.",
  });
  assertEquals(score("rates_higher_for_longer", { interest: 1, operating_income: -4 })?.score, 1);
  assertEquals(
    score("rates_higher_for_longer", { interest: 1, operating_income: null, pretax_income: 9 })?.score,
    0.2,
  );
  assertEquals(score("rates_higher_for_longer", { interest: null }), null);
  assertEquals(score("rates_higher_for_longer", { sic: 6021 }), null);
});

Deno.test("recession: the worst year for sales and the margin", () => {
  const airline = score("recession_in_6m", {
    worst_fall: { year_end: "2020-12-31", change: -0.64 },
    sales: 100,
    operating_income: 10,
  });
  assertEquals(airline, {
    score: 0.8,
    line: "Its worst year for sales was 2020: down 64%. It keeps 10 cents of each dollar of sales.",
  });
  assertEquals(score("recession_in_6m", { worst_fall: null, operating_income: null })?.score, 0);
  assertEquals(score("recession_in_6m", { years_compared: 3 }), null);
});

Deno.test("dollar: the share of profit made abroad", () => {
  assertEquals(score("usd_up_10", { profit_abroad: 55, profit_at_home: 45 }), {
    score: 0.55,
    line: "55% of its profit is made abroad. At this dollar that is about 5.0% less profit.",
  });
  assertEquals(score("usd_up_10", { profit_abroad: -1 })?.score, 0);
  assertEquals(score("usd_up_10", { profit_abroad: 1, profit_at_home: -1 })?.score, 1);
  assertEquals(score("usd_up_10", { profit_at_home: null }), null);
});

Deno.test("oil: fuel against profit, only the margin without a fuel figure, and oil companies gain", () => {
  assertEquals(score("oil_120_spike", { fuel: 15, sales: 100, operating_income: 10 })?.score, 0.75);
  assertEquals(score("oil_120_spike", { sales: 100, operating_income: -1 })?.score, 0.5);
  assertEquals(score("oil_120_spike", { sic: 2911 })?.score, 0);
});

Deno.test("every score is between 0 and 1 and its line is short and plain", () => {
  for (const id of scenarioStressTemplateIds) {
    for (const over of [{}, { sic: 3674 }, { interest: 9e12 }, { operating_income: -1, fuel: 1 }]) {
      const found = score(id, over);
      if (!found) continue;
      assert(found.score >= 0 && found.score <= 1);
      assert(found.line.length <= 90 && !/NaN|Infinity|null|undefined/.test(found.line), found.line);
    }
  }
});
