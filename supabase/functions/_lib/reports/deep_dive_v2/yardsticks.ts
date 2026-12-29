// The four tests with their warning lines, and the scores from 0 to 10. A year is judged on lines set from the years
// before it: a line that also takes in the judged year moves with it, and then a weak year can lower its own bar and
// pass (DECISIONS D34). Pure TS, never throws.
import { A_KIND, type FinancialKind } from "../../sec/financial.ts";
import type { Check, NextLine, ScoreRow } from "./derive.ts";
import { fmtMoney, word } from "./format.ts";
import {
  A_BUILDER,
  type BuilderKind,
  median,
  type NamedEvent,
  type UsualGrowth,
  WHY_NOT_FREE_CASH,
} from "./judge.ts";

type Num = number | null;

const round = (v: number, digits: number): number => {
  const f = 10 ** digits;
  const r = Math.round(v * f) / f;
  return r === 0 ? 0 : r;
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const fy = (year: number): string => `FY${year}`;

/** "6.4%", with U+2212 for negatives. */
function pctText(v: number, digits = 1): string {
  const r = round(v, digits);
  return `${r < 0 ? "−" : ""}${Math.abs(r).toFixed(digits)}%`;
}

/** The past growth a line rests on is kept between these. */
export const GROWTH_MIN = -5;
export const GROWTH_MAX = 15;
/** Points under the past growth, and under the past margin, at which a light goes on. */
const GROWTH_GAP = 4;
const MARGIN_GAP = 3;

// ---------- what the lines rest on ----------

/** The yearly growth that a line rests on, and where it comes from. */
export interface GrowthBase {
  /** As measured: the middle of the yearly changes, never the way between two end points (DECISIONS D40). */
  measured: number;
  /** Kept between -5% and 15%. */
  base: number;
  years: number;
}

export function growthBase(usual: UsualGrowth | null): GrowthBase | null {
  return usual && {
    measured: usual.value,
    base: round(clamp(usual.value, GROWTH_MIN, GROWTH_MAX), 1),
    years: usual.years,
  };
}

export interface MarginHistory {
  /** The middle one of these years: a year with one large charge does not move it. */
  usual: number;
  from: number;
  to: number;
}

/** The usual operating margin of up to five fiscal years, `until` the last of them (by year, so a gap shortens it). */
export function marginHistory(years: number[], margins: Num[], until: number): MarginHistory | null {
  const found = years.flatMap((year, i) => {
    const margin = margins[i];
    return margin !== null && year <= until && year > until - 5 ? [{ year, margin }] : [];
  });
  if (found.length === 0) return null;
  return {
    usual: median(found.map((one) => one.margin)),
    from: found[0].year,
    to: found[found.length - 1].year,
  };
}

/** Never below zero: shrinking sales always turn the light on. */
const growthLine = (g: GrowthBase | null): number => round(Math.max(0, (g?.base ?? 0) - GROWTH_GAP), 1);
/** Never below zero: a business that loses money on what it sells does not pass because it lost more before. */
const marginLine = (h: MarginHistory): number => round(Math.max(0, h.usual - MARGIN_GAP), 1);

function growthReason(g: GrowthBase): string {
  const kept = g.measured < GROWTH_MIN || g.measured > GROWTH_MAX
    ? `, which we count as ${pctText(g.base, 0)}`
    : "";
  const gap = g.base >= GROWTH_GAP
    ? `The line sits ${GROWTH_GAP} points below that.`
    : "The line is never below zero: shrinking sales always turn this light on.";
  return `In a usual year of the last ${word(g.years)}, sales ${g.measured < 0 ? "fell" : "grew"} ${
    pctText(Math.abs(g.measured))
  }${kept}. ${gap}`;
}

// ---------- why little of the profit is left as cash ----------

/** What the numbers tell about a gap between profit and free cash flow. Null: nothing. */
export type CashGap =
  /** The cash came in; equipment and buildings took it. `before` is cash from the business, in percent of the profit. */
  | { kind: "building"; before: number }
  /** In the years before, the profit did arrive as cash. Something happened in `years`, and the numbers do not say what:
   *  often one large payment. Never told as "the profit is not real" (DECISIONS D37). */
  | { kind: "jump"; usual: number; years: number[] };

/** Earlier years needed to say what is usual for a company. */
const USUAL_YEARS = 3;

export function cashGap(x: { years: number[]; fcf: Num[]; ocf: Num[]; netIncome: Num[] }): CashGap | null {
  const until = x.years.at(-1) ?? 0;
  const rows = x.years.flatMap((year, i) => {
    const [fcf, ocf, profit] = [x.fcf[i], x.ocf[i], x.netIncome[i]];
    return fcf !== null && ocf !== null && profit !== null ? [{ year, fcf, ocf, profit }] : [];
  });
  const recent = rows.filter((r) => r.year > until - 3);
  const earned = recent.reduce((t, r) => t + r.profit, 0);
  if (recent.length < 3 || earned <= 0) return null;
  const free = recent.reduce((t, r) => t + r.fcf, 0) / earned * 100;
  const cash = recent.reduce((t, r) => t + r.ocf, 0) * 100 / earned;
  if (cash >= 100) return { kind: "building", before: cash };
  const past = rows.filter((r) => r.year <= until - 3 && r.profit > 0);
  if (past.length < USUAL_YEARS) return null;
  const usual = median(past.map((r) => r.fcf / r.profit * 100));
  const usualCash = median(past.map((r) => r.ocf / r.profit * 100));
  if (usual < 80) return null;
  // Most of the fall is in what was spent, so the numbers do say why.
  if (usualCash - cash < (usual - free) / 2) return { kind: "building", before: cash };
  const years = recent.filter((r) => r.fcf < r.profit * 0.8).map((r) => r.year);
  return years.length > 0 ? { kind: "jump", usual, years } : null;
}

const NEWLY_PUBLIC = "a company that went public only the year before";

/** What stands behind little cash, or that the numbers do not say. */
export function gapReason(conversion: number, gap: CashGap | null): string {
  if (conversion > 80) return "Under 80% would mean that much less cash is left over than the profit says.";
  if (gap?.kind === "building") {
    return `The business itself brought in ${
      pctText(gap.before, 0)
    } of its profit as cash. Spending on equipment and buildings takes much of that.`;
  }
  if (gap?.kind === "jump") {
    return `In a usual year before that it was ${pctText(gap.usual, 0)}. The change came in ${
      gap.years.map(fy).join(" and ")
    }, and these numbers do not say why. One large payment, a one-time gain in the profit or a build-up of goods can each do this. The company's report says which.`;
  }
  return "So much less cash was left over than the profit says.";
}

// ---------- the four tests ----------

export function yearChecks(x: {
  financial: FinancialKind | null;
  latestYear: number;
  hasPrior: boolean;
  growth: GrowthBase | null;
  margin: MarginHistory | null;
  salesGrowth: Num;
  opMargin: Num;
  fcfConv3: Num;
  cashGap: CashGap | null;
  /** Its shares of the year before are those from before it went public. */
  isNewlyPublic?: boolean;
  sharesChange1y: Num;
  builder: BuilderKind | null;
  /** Free cash flow in percent of the profit without the one-time amounts the reports name. */
  without3: { value: number; events: NamedEvent[] } | null;
  /** Large one-time charges and gains of the judged year. */
  marginEvents: NamedEvent[];
  /** The margin of that year without the one-time gains in it. */
  marginWithoutGains: { value: number; events: NamedEvent[] } | null;
}): Check[] {
  const latest = x.latestYear ? fy(x.latestYear) : "the latest year";
  const [sales, margin] = [growthLine(x.growth), x.margin === null ? 0 : marginLine(x.margin)];
  const opCurrent = x.margin === null ? null : x.opMargin;
  const pass = (cur: Num, line: number, dir: "above" | "below"): boolean | null =>
    cur === null ? null : dir === "above" ? cur > line : cur < line;
  const charge = x.marginEvents.filter((one) => one.amount < 0);
  const gain = x.marginWithoutGains;
  const cash = x.builder ? null : x.fcfConv3;
  // It pays out nearly all it earns, so it grows with new shares.
  const isLandlord = x.builder === "property";
  const setOn = x.hasPrior ? `The line was set on the numbers up to ${fy(x.latestYear - 1)}. ` : "";
  return [
    {
      key: "revenue_growth",
      label: `Sales growth stays above ${pctText(sales)}`,
      current: x.salesGrowth,
      threshold: sales,
      unit: "pct",
      direction: "above",
      passes: pass(x.salesGrowth, sales, "above"),
      why: (x.salesGrowth === null ? `This needs sales for ${latest} and the fiscal year before it. ` : "") +
        (x.growth === null
          ? "The years before give no growth to compare with, so the line is zero: shrinking sales turn this light on."
          : setOn + growthReason(x.growth)),
    },
    {
      key: "op_margin",
      label: x.margin === null
        ? "Operating margin stays near its past level"
        : `Operating margin stays above ${pctText(margin)}`,
      current: opCurrent,
      threshold: margin,
      unit: "pct",
      direction: "above",
      // A business does not pass because it sold a part of itself (Boeing, 2025).
      passes: pass(opCurrent === null ? null : gain?.value ?? opCurrent, margin, "above"),
      ...(opCurrent !== null && gain ? { without: gain } : {}),
      ...(charge.length > 0 && opCurrent !== null && opCurrent <= margin ? { charge: charge[0] } : {}),
      why: x.opMargin === null
        ? "This needs operating income and sales for the latest year."
        : x.margin === null
        ? `It was ${
          pctText(x.opMargin)
        } in ${latest}. The line needs an earlier year of operating margin to compare against.`
        : gain
        ? `${usually(x.margin)}. The report names a one-time gain in this year: ${
          gain.events.map(named).join("; ")
        }. Without it the margin would be ${pctText(gain.value)}, and the test is judged on that.`
        : `${usually(x.margin)}. ${
          x.margin.usual - MARGIN_GAP < 0
            ? "The line is never below zero: a business that makes a loss on its sales does not pass."
            : charge.length > 0 && opCurrent !== null && opCurrent <= margin
            ? `The report names a one-time charge in this year: ${named(charge[0])}.`
            : `A fall of more than ${MARGIN_GAP} points below that can mean that costs or prices move against the business, or that one large cost fell in this year.`
        }`,
    },
    {
      key: "fcf_conversion",
      label: "Free cash flow stays above 80% of net profit",
      current: cash,
      threshold: 80,
      unit: "pct",
      direction: "above",
      // Judged without the one-time payments, when the reports name them: they do not come back every year.
      passes: pass(cash === null ? null : x.without3?.value ?? cash, 80, "above"),
      why: x.financial
        ? `Not used for ${A_KIND[x.financial]}: the money that comes in and goes out is not its profit.`
        : x.builder
        ? `Not used for ${A_BUILDER[x.builder]}. ${WHY_NOT_FREE_CASH[x.builder]}`
        : x.fcfConv3 === null
        ? "This needs 3 years of free cash flow and a net profit over them of at least 1% of sales."
        : `Over the last 3 years free cash flow was ${pctText(x.fcfConv3, 0)} of net profit. ${
          x.without3
            ? `The reports name ${
              x.without3.events.length === 1 ? "a one-time amount" : "one-time amounts"
            } in it: ${x.without3.events.map(named).join("; ")}. Without ${
              x.without3.events.length === 1 ? "it" : "them"
            } it would be ${pctText(x.without3.value, 0)}, and the test is judged on that.`
            : gapReason(x.fcfConv3, x.cashGap)
        }`,
      ...(x.financial ? { notFor: A_KIND[x.financial] } : x.builder ? { notFor: A_BUILDER[x.builder] } : {}),
      ...(cash !== null && x.without3 ? { without: x.without3 } : {}),
      ...(cash !== null && cash <= 80 && x.cashGap && !x.without3 ? { cashGap: x.cashGap } : {}),
    },
    {
      key: "share_count",
      label: "Share count rises less than 1% a year",
      current: isLandlord ? null : x.sharesChange1y,
      threshold: 1,
      unit: "pct",
      direction: "below",
      passes: pass(isLandlord ? null : x.sharesChange1y, 1, "below"),
      ...(isLandlord ? { notFor: A_BUILDER.property } : x.isNewlyPublic ? { notFor: NEWLY_PUBLIC } : {}),
      why: isLandlord
        ? `Not used for ${A_BUILDER.property}: it sells new shares year after year to buy buildings with them.`
        : x.isNewlyPublic
        ? `Not used for ${NEWLY_PUBLIC}: many of its shares did not count as common shares before that.`
        : x.sharesChange1y === null
        ? "This needs the share count for the latest year and the year before."
        : `The share count changed ${pctText(x.sharesChange1y)} in ${latest}. A rise of 1% or more would ` +
          "mean new shares are diluting owners.",
    },
  ];
}

/** "tax deposit paid to the IRS (−$6.0B in FY2024)". */
export const named = (one: NamedEvent): string =>
  `${one.what} (${fmtMoney(one.amount)} in ${fy(one.fiscal_year)})`;

const usually = (h: MarginHistory): string =>
  h.from === h.to
    ? `It was ${pctText(h.usual)} in ${fy(h.from)}`
    : `In a usual year from ${fy(h.from)} to ${fy(h.to)} it was ${pctText(h.usual)}`;

/** The two lines that are set anew every year. The other two, cash and the share count, never move. */
export function nextLines(x: {
  latestYear: number;
  checks: Check[];
  before: GrowthBase | null;
  after: GrowthBase | null;
  margin: MarginHistory | null;
}): NextLine[] {
  const lineOf = (key: Check["key"]) => x.checks.find((check) => check.key === key);
  const [sales, margin] = [lineOf("revenue_growth"), lineOf("op_margin")];
  const out: NextLine[] = [];
  if (x.after && sales) {
    const next = growthLine(x.after);
    out.push({
      key: "revenue_growth",
      now: x.before && sales.current !== null ? sales.threshold : null,
      next,
      why: `With ${fy(x.latestYear)}, sales ${x.after.measured < 0 ? "fell" : "grew"} ${
        pctText(Math.abs(x.after.measured))
      } in a usual year of the last ${word(x.after.years)}.`,
    });
  }
  if (x.margin && margin) {
    out.push({
      key: "op_margin",
      now: margin.current !== null ? margin.threshold : null,
      next: marginLine(x.margin),
      why: `${usually(x.margin)}.`,
    });
  }
  return out;
}

// ---------- the scores ----------

const band = (v: number, lo: number, hi: number) => round(clamp(((v - lo) / (hi - lo)) * 10, 0, 10), 1);

export function scorecard(x: {
  financial: FinancialKind | null;
  latestYear: number;
  firstYear: number | null;
  opMargin: Num;
  revenueCagrAll: Num;
  netCash: Num;
  fcf: Num;
  usualFcf: Num;
  /** The usual free cash flow leaves out one-time payments. */
  isWithout: boolean;
  builder: BuilderKind | null;
  lends: boolean;
  runway: Num;
}): ScoreRow[] {
  const latest = x.latestYear ? fy(x.latestYear) : "the latest year";
  return [
    {
      key: "profitability",
      label: "Profitability",
      score: x.opMargin === null ? null : band(x.opMargin, 0, 35),
      basis: x.opMargin === null
        ? "This needs operating income and sales for the latest year."
        : `Operating margin of ${
          pctText(x.opMargin)
        } in ${latest}. Scale: 0% scores 0, 35% or more scores 10.`,
    },
    {
      key: "growth",
      label: "Growth",
      score: x.revenueCagrAll === null ? null : band(x.revenueCagrAll, -5, 15),
      basis: x.revenueCagrAll === null || x.firstYear === null
        ? "This needs positive sales in at least two years."
        : `Sales grew ${pctText(x.revenueCagrAll)} a year from ${fy(x.firstYear)} to ${latest}. ` +
          "Scale: −5% scores 0, 15% or more scores 10.",
    },
    ...(x.financial || x.builder || (x.lends && (x.netCash ?? 0) < 0)
      ? []
      : [{ key: "health" as const, label: "Cash against debt", ...cashAgainstDebt(x, latest) }]),
  ];
}

/** What it owes against what it has. It does not say whether the business makes money, so cash that runs down is named. */
function cashAgainstDebt(
  { netCash, fcf, usualFcf, isWithout, runway }: {
    netCash: Num;
    fcf: Num;
    usualFcf: Num;
    isWithout: boolean;
    runway: Num;
  },
  latest: string,
): Pick<ScoreRow, "score" | "basis"> {
  const scale = "Scale: net debt of 4 usual years of free cash flow or more scores 0, net cash scores 10.";
  const lasts = runway === null
    ? ""
    : `But the business uses up cash: at the pace of ${latest} its cash lasts about ${yearsText(runway)}. `;
  if (netCash !== null && netCash >= 0) {
    return {
      score: 10,
      basis: `Cash and short-term investments exceed debt in ${latest}. ${lasts}${scale}`,
    };
  }
  if (netCash === null || fcf === null || usualFcf === null) {
    return { score: null, basis: "This needs cash, debt and free cash flow for the latest year." };
  }
  if (usualFcf <= 0) {
    return {
      score: 0,
      basis: `Net debt, and in a usual year of the last three no free cash flow to pay it down. ${
        lasts.replace("But the", "The")
      }${scale}`,
    };
  }
  const years = -netCash / usualFcf;
  return {
    score: band(-years, -4, 0),
    basis: `Net debt equals ${
      round(years, 1).toFixed(1)
    } years of free cash flow, taking the middle one of the last three years${
      isWithout ? " without the one-time payments its reports name" : ""
    }. ${scale}`,
  };
}

/** "7.0 years", "8 months". */
export const yearsText = (years: number): string => {
  const months = Math.round(years * 12);
  return months >= 18 ? `${years.toFixed(1)} years` : months <= 1 ? "one month" : `${months} months`;
};
