// The four tests with their warning lines, and the scores from 0 to 10. A year is judged on lines set from the years
// before it: a line that also takes in the judged year moves with it, and then a weak year can lower its own bar and
// pass (DECISIONS D34). Pure TS, never throws.
import { baseGrowth, DCF_GROWTH_MAX, DCF_GROWTH_MIN } from "./dcf.ts";
import { A_KIND, type FinancialKind } from "../../sec/financial.ts";
import type { Check, Derived, NextLine, ScoreRow } from "./derive.ts";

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

/** Points under the past growth, and under the past margin, at which a light goes on. */
const GROWTH_GAP = 4;
const MARGIN_GAP = 3;

// ---------- what the lines rest on ----------

type Pace = Pick<Derived["growth"], "revenueCagr5" | "revenueCagrAll" | "fcfCagr5">;

/** The yearly growth that a line rests on, and where it comes from. */
export interface GrowthBase {
  /** As measured. */
  measured: number;
  /** Kept between -5% and 15%. */
  base: number;
  what: "Free cash flow" | "Sales";
  over: string;
}

export function growthBase(pace: Pace): GrowthBase | null {
  const base = baseGrowth(pace);
  if (base === null) return null;
  if (pace.fcfCagr5 !== null) {
    return { measured: pace.fcfCagr5, base, what: "Free cash flow", over: "over five years" };
  }
  if (pace.revenueCagr5 !== null) {
    return { measured: pace.revenueCagr5, base, what: "Sales", over: "over five years" };
  }
  return {
    measured: pace.revenueCagrAll as number,
    base,
    what: "Sales",
    over: "over the years that can be compared",
  };
}

export interface MarginHistory {
  avg: number;
  from: number;
  to: number;
}

/** The average operating margin of up to five fiscal years, `until` the last of them (by year, so a gap shortens it). */
export function marginHistory(years: number[], margins: Num[], until: number): MarginHistory | null {
  const found = years.flatMap((year, i) => {
    const margin = margins[i];
    return margin !== null && year <= until && year > until - 5 ? [{ year, margin }] : [];
  });
  if (found.length === 0) return null;
  return {
    avg: found.reduce((sum, one) => sum + one.margin, 0) / found.length,
    from: found[0].year,
    to: found[found.length - 1].year,
  };
}

/** Never below zero: shrinking sales always turn the light on. */
const growthLine = (g: GrowthBase | null): number => round(Math.max(0, (g?.base ?? 0) - GROWTH_GAP), 1);
/** Never below zero: a business that loses money on what it sells does not pass because it lost more before. */
const marginLine = (h: MarginHistory): number => round(Math.max(0, h.avg - MARGIN_GAP), 1);

function growthReason(g: GrowthBase, had = "grew"): string {
  const kept = g.measured < DCF_GROWTH_MIN || g.measured > DCF_GROWTH_MAX
    ? `, which we count as ${pctText(g.base, 0)}`
    : "";
  const gap = g.base >= GROWTH_GAP
    ? `The line sits ${GROWTH_GAP} points below that.`
    : "The line is never below zero: shrinking sales always turn this light on.";
  return `${g.what} ${had} ${pctText(g.measured)} a year ${g.over}${kept}. ${gap}`;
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
  sharesChange1y: Num;
}): Check[] {
  const latest = x.latestYear ? fy(x.latestYear) : "the latest year";
  const [sales, margin] = [growthLine(x.growth), x.margin === null ? 0 : marginLine(x.margin)];
  const opCurrent = x.margin === null ? null : x.opMargin;
  const pass = (cur: Num, line: number, dir: "above" | "below"): boolean | null =>
    cur === null ? null : dir === "above" ? cur > line : cur < line;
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
          : setOn + growthReason(x.growth, x.hasPrior ? "had grown" : "grew")),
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
      passes: pass(opCurrent, margin, "above"),
      why: x.opMargin === null
        ? "This needs operating income and sales for the latest year."
        : x.margin === null
        ? `It was ${
          pctText(x.opMargin)
        } in ${latest}. The line needs an earlier year of operating margin to compare against.`
        : `${averaged(x.margin)}. ${
          x.margin.avg - MARGIN_GAP < 0
            ? "The line is never below zero: a business that makes a loss on its sales does not pass."
            : `A fall of more than ${MARGIN_GAP} points below that would mean costs or prices are moving against the business.`
        }`,
    },
    {
      key: "fcf_conversion",
      label: "Free cash flow stays above 80% of net profit",
      current: x.fcfConv3,
      threshold: 80,
      unit: "pct",
      direction: "above",
      passes: pass(x.fcfConv3, 80, "above"),
      why: x.financial
        ? `Not used for ${A_KIND[x.financial]}: the money that comes in and goes out is not its profit.`
        : x.fcfConv3 === null
        ? "This needs 3 years of free cash flow and a positive net profit."
        : `Over the last 3 years free cash flow was ${
          pctText(x.fcfConv3, 0)
        } of net profit. Under 80% would mean ` +
          "reported profit is not turning into cash.",
    },
    {
      key: "share_count",
      label: "Share count rises less than 1% a year",
      current: x.sharesChange1y,
      threshold: 1,
      unit: "pct",
      direction: "below",
      passes: pass(x.sharesChange1y, 1, "below"),
      why: x.sharesChange1y === null
        ? "This needs the share count for the latest year and the year before."
        : `The share count changed ${pctText(x.sharesChange1y)} in ${latest}. A rise of 1% or more would ` +
          "mean new shares are diluting owners.",
    },
  ];
}

const averaged = (h: MarginHistory): string =>
  h.from === h.to
    ? `It was ${pctText(h.avg)} in ${fy(h.from)}`
    : `It averaged ${pctText(h.avg)} from ${fy(h.from)} to ${fy(h.to)}`;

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
    const from = x.before && x.before.what === x.after.what && x.before.over === x.after.over
      ? `, after ${pctText(x.before.measured)} a year before`
      : "";
    out.push({
      key: "revenue_growth",
      now: x.before && sales.current !== null ? sales.threshold : null,
      next,
      why: `With ${fy(x.latestYear)}, ${x.after.what.toLowerCase()} grew ${
        pctText(x.after.measured)
      } a year ${x.after.over}${from}.`,
    });
  }
  if (x.margin && margin) {
    out.push({
      key: "op_margin",
      now: margin.current !== null ? margin.threshold : null,
      next: marginLine(x.margin),
      why: `${averaged(x.margin)}.`,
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
    ...(x.financial
      ? []
      : [{ key: "health" as const, label: "Cash against debt", ...cashAgainstDebt(x, latest) }]),
  ];
}

/** What it owes against what it has. It does not say whether the business makes money, so cash that runs down is named. */
function cashAgainstDebt(
  { netCash, fcf, runway }: { netCash: Num; fcf: Num; runway: Num },
  latest: string,
): Pick<ScoreRow, "score" | "basis"> {
  const scale = "Scale: net debt of 4 years of free cash flow or more scores 0, net cash scores 10.";
  const lasts = runway === null
    ? ""
    : `But the business uses up cash: at the pace of ${latest} its cash lasts about ${yearsText(runway)}. `;
  if (netCash !== null && netCash >= 0) {
    return {
      score: 10,
      basis: `Cash and short-term investments exceed debt in ${latest}. ${lasts}${scale}`,
    };
  }
  if (netCash === null || fcf === null) {
    return { score: null, basis: "This needs cash, debt and free cash flow for the latest year." };
  }
  if (fcf <= 0) {
    return {
      score: 0,
      basis: `Net debt with no positive free cash flow in ${latest} to pay it down. ${
        lasts.replace("But the", "The")
      }${scale}`,
    };
  }
  const years = -netCash / fcf;
  return {
    score: band(-years, -4, 0),
    basis: `Net debt equals ${round(years, 1).toFixed(1)} years of free cash flow in ${latest}. ${scale}`,
  };
}

/** "7.0 years", "8 months". */
export const yearsText = (years: number): string => {
  const months = Math.round(years * 12);
  return months >= 18 ? `${years.toFixed(1)} years` : months <= 1 ? "one month" : `${months} months`;
};
