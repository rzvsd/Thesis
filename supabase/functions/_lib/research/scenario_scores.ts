// What Scenario Stress says about one company: a score from 0 to 1 and the figure behind it, for each scenario. Every
// score is a fixed sum on figures from the company's own yearly report (DECISIONS D11). It shows exposure, not a
// forecast. No figure, no score. `shock` is how hard the scenario hits (scenario_shocks.ts, DECISIONS D12).
import type { StressFacts } from "../sec/stress_facts.ts";
import { OIL_BASE_USD, scenarioShocks } from "./scenario_shocks.ts";
import type { ScenarioStressTemplateId } from "./types.ts";
import { clampNumber, roundTo } from "./util.ts";

export interface ScenarioScore {
  score: number;
  // One short sentence with the figure. Drawn under the bar, two lines at most.
  line: string;
}

// 0 at `from`, 1 at `to`, a straight line between.
const ramp = (value: number, from: number, to: number) => clampNumber((value - from) / (to - from), 0, 1);
const pct = (share: number) => `${Math.round(share * 100)}%`;
const year = (end: string) => end.slice(0, 4);

const between = (sic: number | null, from: number, to: number) => sic !== null && sic >= from && sic <= to;
// Interest is what banks, brokers and insurers buy and sell, and their sales are counted another way.
const isFinancial = (f: StressFacts) => between(f.sic, 6000, 6499);
// Computers, chips and the machines that make them, software and data services.
const isTech = (f: StressFacts) =>
  between(f.sic, 3570, 3579) || between(f.sic, 3660, 3679) || f.sic === 3559 || between(f.sic, 7370, 7379);
const sellsOil = (f: StressFacts) => f.sic === 1311 || f.sic === 2911 || between(f.sic, 1381, 1389);

// Only the builders of the largest data centres spend this much a year on buildings and equipment. It keeps Amazon in,
// which the SEC files under mail-order shops.
const HUGE_SPENDING = 50e9;

function aiFades(f: StressFacts, shock: number): ScenarioScore | null {
  const force = shock / scenarioShocks.ai_hype_burst.default;
  const growth = f.sales !== null && f.sales_before !== null && f.sales_before > 0
    ? f.sales / f.sales_before - 1
    : null;
  const shareNow = f.equipment !== null && f.sales !== null && f.sales > 0 ? f.equipment / f.sales : null;
  const shareBefore = f.equipment_before !== null && f.sales_before !== null && f.sales_before > 0
    ? f.equipment_before / f.sales_before
    : null;
  if (growth === null && (shareNow === null || shareBefore === null)) return null;

  // Sales that grew with the boom can shrink with it. Only counted where the business is technology.
  const bySales = isTech(f) && growth !== null ? 0.95 * ramp(growth * force, 0, 2) : 0;
  // Spending that rose faster than sales must still be earned back.
  const weight = isTech(f) || (f.equipment ?? 0) >= HUGE_SPENDING ? 0.8 : 0.3;
  const bySpending = shareNow !== null && shareBefore !== null
    ? weight * ramp((shareNow - shareBefore) * force, 0, 0.1)
    : 0;
  const score = 1 - (1 - bySales) * (1 - bySpending);

  const spending = shareNow !== null && shareBefore !== null
    ? pct(shareBefore) === pct(shareNow)
      ? `Equipment spending is ${pct(shareNow)} of sales, as it was three years ago.`
      : `Equipment spending went from ${pct(shareBefore)} to ${pct(shareNow)} of sales in three years.`
    : null;
  const lost = growth !== null && growth > 0 && force !== 1
    ? ` Losing ${shock}% of that growth cuts them by ${pct(growth * shock / 100 / (1 + growth))}.`
    : "";
  const sales = growth === null
    ? null
    : growth >= 1
    ? `Sales are ${roundTo(growth + 1, 1)} times ${
      lost ? "those of three years ago" : "what they were three years ago"
    }.${lost}`
    : `Sales ${growth < 0 ? "fell" : "grew"} ${pct(Math.abs(growth))} in three years.${lost}`;
  // A drug maker whose sales doubled: the growth is real, but not from AI.
  if (!isTech(f)) {
    return { score, line: spending ?? "It is not a technology company, so its sales growth is not counted." };
  }
  return { score, line: (bySales >= bySpending ? sales ?? spending : spending ?? sales)! };
}

function ratesStayHigh(f: StressFacts, shock: number): ScenarioScore | null {
  if (isFinancial(f) || f.interest === null) return null;
  const interest = Math.abs(f.interest);
  const profit = f.operating_income ?? (f.pretax_income === null ? null : f.pretax_income + interest);
  if (profit === null) return null;
  if (profit <= 0) {
    return interest > 0
      ? {
        score: 1,
        line: "It pays interest on its debt, and made no operating profit last year to pay it from.",
      }
      : { score: 0, line: "It pays no interest." };
  }
  const share = interest / profit;
  if (shock > 0 && interest > 0) {
    const raised = share * (1 + shock / 100);
    const part = (value: number) => value < 0.01 ? "less than 1%" : pct(value);
    return {
      score: ramp(raised, 0, 0.5),
      line: `Interest takes ${part(share)} of its operating profit. With ${shock}% more it takes ${
        part(raised)
      }.`,
    };
  }
  return {
    score: ramp(share, 0, 0.5),
    line: share > 1
      ? "Interest on its debt costs more than its operating profit."
      : `Interest on its debt takes ${share < 0.01 ? "less than 1%" : pct(share)} of its operating profit.`,
  };
}

const marginOf = (f: StressFacts) =>
  f.operating_income !== null && f.sales !== null && f.sales > 0 ? f.operating_income / f.sales : null;

const marginLine = (margin: number) =>
  margin <= 0
    ? "It makes no operating profit."
    : `It keeps ${(margin * 100).toFixed(margin < 0.1 ? 1 : 0)} cents of each dollar of sales.`;

function recession(f: StressFacts, shock: number): ScenarioScore | null {
  // Three years say little about bad times.
  if (isFinancial(f) || f.years_compared < 5) return null;
  const margin = marginOf(f);
  const depth = shock / 100;
  const byFall = ramp(-(f.worst_fall?.change ?? 0) * depth, 0, 0.3);
  const fall = f.worst_fall
    ? `Its worst year for sales was ${year(f.worst_fall.year_end)}: down ${pct(-f.worst_fall.change)}.`
    : `Its sales never fell in the ${f.years_compared} years on file.`;
  const here = f.worst_fall && depth !== 1
    ? `Here they fall ${pct(Math.min(1, -f.worst_fall.change * depth))}.`
    : null;
  if (margin === null) return { score: byFall, line: here ? `${fall} ${here}` : fall };
  // A deeper recession needs a thicker cushion.
  return {
    score: 0.6 * byFall + 0.4 * (1 - ramp(margin, 0, 0.2 * depth)),
    line: `${fall} ${here ?? marginLine(margin)}`,
  };
}

function dollarRises(f: StressFacts, shock: number): ScenarioScore | null {
  if (f.profit_abroad === null || f.profit_at_home === null) return null;
  if (f.profit_abroad <= 0) return { score: 0, line: "It made no profit abroad last year." };
  if (f.profit_at_home <= 0) return { score: 1, line: "All of its profit was made abroad." };
  const share = f.profit_abroad / (f.profit_abroad + f.profit_at_home);
  // With a dollar 10% up, money earned abroad is worth 1 / 1.10 of what it was: 9% less.
  const worthLess = (rise: number) => rise / (100 + rise);
  return {
    score: share * worthLess(shock) / worthLess(scenarioShocks.usd_up_10.default),
    line: `${pct(share)} of its profit is made abroad. At this dollar that is about ${
      (share * 100 * worthLess(shock)).toFixed(1)
    }% less profit.`,
  };
}

function oilJumps(f: StressFacts, shock: number): ScenarioScore | null {
  if (isFinancial(f)) return null;
  const usual = scenarioShocks.oil_120_spike.default;
  const force = (shock - OIL_BASE_USD) / (usual - OIL_BASE_USD);
  if (sellsOil(f)) {
    return { score: 0, line: "It sells oil or works for those who do, so a high price tends to help it." };
  }
  const profit = f.operating_income;
  if (f.fuel !== null && f.fuel > 0 && f.sales !== null && f.sales > 0 && profit !== null) {
    const fuel = f.fuel / f.sales;
    const line = `Fuel takes ${pct(fuel)} of its sales. ${
      shock === usual
        ? marginLine(profit / f.sales)
        : `With oil at $${shock} that is about ${pct(fuel * shock / OIL_BASE_USD)}.`
    }`;
    return { score: profit <= 0 ? 1 : ramp(f.fuel * force / profit, 0, 2), line };
  }
  const margin = marginOf(f);
  if (margin === null) return null;
  // Without a fuel figure only the cushion is known, so the score stays in the lower half.
  return {
    score: 0.5 * (1 - ramp(margin, 0, 0.2 * force)),
    line: `${marginLine(margin)} It gives no fuel cost.`,
  };
}

const SCORES: Record<
  ScenarioStressTemplateId,
  (f: StressFacts, shock: number) => ScenarioScore | null
> = {
  ai_hype_burst: aiFades,
  rates_higher_for_longer: ratesStayHigh,
  recession_in_6m: recession,
  usd_up_10: dollarRises,
  oil_120_spike: oilJumps,
};

// null: its report does not give the figures this scenario needs.
export function scoreScenario(
  scenarioId: ScenarioStressTemplateId,
  facts: StressFacts,
  shock: number = scenarioShocks[scenarioId].default,
): ScenarioScore | null {
  const found = SCORES[scenarioId](facts, shock);
  return found && { ...found, score: roundTo(clampNumber(found.score, 0, 1), 4) };
}
