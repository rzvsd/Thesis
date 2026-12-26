// Our own sums, without any report: numbers that contradict each other cannot all be right.
import {
  type CheckablePack,
  type CheckedFigure,
  type PackQuarter,
  type PackRow,
  valueOf,
  yearLabel,
} from "./types.ts";

const DAY = 86_400_000;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

export function contradictions(pack: CheckablePack): CheckedFigure[] {
  const out: CheckedFigure[] = [];
  const wrong = (period: string, row: object, field: string, why: string) => {
    const ours = valueOf(row, field);
    if (ours !== undefined && !out.some((one) => one.period === period && one.field === field)) {
      out.push({ period, field, status: "different", ours, why });
    }
  };
  const quarters = pack.quarters ?? [];
  pack.annual.forEach((row, k) => {
    inOneRow(yearLabel(row), row, wrong);
    const before = pack.annual[k - 1];
    // A company can move its year; two years cannot end within ten months of each other.
    if (before && days(before.period_end, row.period_end) < 300) allOf(yearLabel(row), row, wrong, "dates");
    fourQuarters(row, quarters, wrong);
  });
  quarters.forEach((row, k) => {
    inOneRow(row.label, row, wrong);
    const length = days(row.period_start, row.period_end) + 1;
    const before = quarters[k - 1];
    const isInRow = !before || days(before.period_end, row.period_start) === 1;
    if (length < 75 || length > 125 || !isInRow || row.filed < row.period_end) {
      allOf(row.label, row, wrong, "dates");
    }
    // "A year before" must be the same months, or growth compares two different things.
    const last = quarters[k - 4];
    if (last && Math.abs(days(last.period_end, row.period_end) - 365) > 20) {
      allOf(last.label, last, wrong, "dates");
    }
  });
  return out;
}

type Wrong = (period: string, row: object, field: string, why: string) => void;

function allOf(period: string, row: object, wrong: Wrong, why: string) {
  for (const field of ["revenue", "net_income", "eps_diluted", "operating_cash_flow"]) {
    wrong(period, row, field, why);
  }
}

function inOneRow(period: string, row: PackRow, wrong: Wrong) {
  const get = (field: string) => valueOf(row, field);
  const [sales, gross, operating] = [get("revenue"), get("gross_profit"), get("operating_income")];
  if (sales !== undefined && sales >= 0) {
    if (gross !== undefined && gross > sales * 1.005) wrong(period, row, "gross_profit", "more_than_sales");
  }
  if (
    gross !== undefined && operating !== undefined && sales !== undefined &&
    operating > Math.max(gross, sales) * 1.5
  ) {
    wrong(period, row, "operating_income", "more_than_sales");
  }
  const [flow, plants, free] = [get("operating_cash_flow"), get("capex"), get("free_cash_flow")];
  if (
    free !== undefined && (flow === undefined || plants === undefined || Math.abs(flow - plants - free) > 1)
  ) {
    wrong(period, row, "free_cash_flow", "cash_flow_parts");
  }
  for (
    const field of [
      "capex",
      "buybacks",
      "dividends",
      "cash",
      "total_assets",
      "shares_diluted",
      "shares_outstanding",
    ]
  ) {
    if ((get(field) ?? 0) < 0) wrong(period, row, field, "below_zero");
  }
  const assets = get("total_assets");
  if (assets !== undefined && assets > 0) {
    for (const field of ["cash", "equity"]) {
      if ((get(field) ?? 0) > assets * 1.005) wrong(period, row, field, "more_than_assets");
    }
  }
}

const FLOWS = ["revenue", "gross_profit", "operating_income", "net_income", "operating_cash_flow", "capex"];

function fourQuarters(year: PackRow, quarters: PackQuarter[], wrong: Wrong) {
  const four = quarters.filter((row) => row.fiscal_year === year.fiscal_year);
  if (four.length !== 4 || four[3]!.period_end !== year.period_end) return;
  // Counted in another way since: the first quarters and the year do not belong together.
  if (new Set(four.map((row) => row.recounted_since ?? 0)).size > 1) return;
  for (const field of FLOWS) {
    const whole = valueOf(year, field);
    const parts = four.map((row) => valueOf(row, field));
    if (whole === undefined || parts.some((part) => part === undefined)) continue;
    const sum = parts.reduce((total: number, part) => total + part!, 0);
    const size = Math.max(Math.abs(whole), ...parts.map((part) => Math.abs(part!)));
    // No report gives the fourth quarter by itself: it is the one that was worked out.
    if (Math.abs(sum - whole) > size * 0.02) wrong(four[3]!.label, four[3]!, field, "quarters_and_year");
  }
}
