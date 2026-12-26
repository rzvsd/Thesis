// When is a Deep Dive good enough to be delivered? The runner asks this before it hands a Deep Dive in, and the server
// asks it again when it takes one: the server has the last word.
import { type CheckablePack, type CheckedFigure, valueOf, yearLabel } from "./types.ts";

// How strict (DECISIONS D22). The owner chose "main":
//   main  sales, profit, profit per share and cash flow must be as printed; another figure that differs is left out.
//   all   any figure that differs stops the Deep Dive.
//   warn  nothing that differs stops it: the figure is left out and the page says so.
export type Strictness = "main" | "all" | "warn";
// One place for the runner and the server.
export const STRICTNESS: Strictness = "main";

export const MAIN_FIELDS = ["revenue", "net_income", "eps_diluted", "operating_cash_flow"] as const;

const NAMES: Record<string, string> = {
  revenue: "sales",
  net_income: "net profit",
  eps_diluted: "profit per share",
  operating_cash_flow: "cash from operations",
};

// How every refusal starts: a failed job keeps only its message, and the next buyer must not be asked for money.
export const REFUSAL_OPENING = "This Deep Dive was not delivered.";
const NOT_OPENED = "We could not open the company's report at the SEC to check the numbers";

// What a failed job's message says of this check. "not_opened" can be over tomorrow; "numbers" stays until the numbers
// or our rules change. Undefined: it failed for another reason.
export function refusalIn(message: string | undefined): "numbers" | "not_opened" | undefined {
  if (!message?.startsWith(REFUSAL_OPENING)) return undefined;
  return message.startsWith(`${REFUSAL_OPENING} ${NOT_OPENED}`) ? "not_opened" : "numbers";
}

export interface Verdict {
  ok: boolean;
  // "not_checked", "different" or "not_confirmed", with the figures it is about.
  why?: "not_checked" | "different" | "not_confirmed";
  figures: CheckedFigure[];
  // In words the reader may see.
  message: string;
}

// The period the Deep Dive is about and the same one a year before; the newest full year and the one before it.
export function mainPeriods(pack: CheckablePack): string[] {
  const out = new Set(pack.annual.slice(-2).map(yearLabel));
  const [, year, part] = /^(\d{4})-(FY|Q[1-4])$/.exec(pack.latest_filing?.period_label ?? "") ?? [];
  if (year && part) {
    out.add(`${year}-${part}`);
    out.add(`${Number(year) - 1}-${part}`);
  }
  return [...out];
}

const isMainField = (field: string) => (MAIN_FIELDS as readonly string[]).includes(field);
// No report prints the profit per share of a fourth quarter.
const isNeverPrinted = (period: string, field: string) => field === "eps_diluted" && period.endsWith("-Q4");

// The main figures that the pack shows.
export function mainFigures(pack: CheckablePack): Array<{ period: string; field: string }> {
  const rows = new Map<string, object>([
    ...pack.annual.map((row): [string, object] => [yearLabel(row), row]),
    ...(pack.quarters ?? []).map((row): [string, object] => [row.label, row]),
  ]);
  return mainPeriods(pack).flatMap((period) =>
    MAIN_FIELDS.filter((field) => valueOf(rows.get(period) ?? {}, field) !== undefined)
      .map((field) => ({ period, field }))
  );
}

export function verdict(
  pack: CheckablePack | null,
  rule: { strictness: Strictness; priced: boolean },
): Verdict {
  const no = (why: Verdict["why"], figures: CheckedFigure[], reason: string): Verdict => ({
    ok: false,
    why,
    figures,
    message: `${REFUSAL_OPENING} ${reason}${figures.length > 0 ? ` (${listed(figures)})` : ""}. ` +
      "We do not hand over numbers that we could not confirm. If you paid for it, your payment stays valid: you can " +
      "use it again.",
  });
  const check = pack?.check;
  if (pack && check) {
    const main = new Set(mainPeriods(pack));
    const different = check.figures.filter((one) => one.status === "different");
    const stops = different.filter((one) =>
      rule.strictness === "all" ||
      (rule.strictness === "main" && main.has(one.period) && isMainField(one.field))
    );
    if (stops.length > 0) {
      return no("different", stops, "Our numbers are not the ones in the company's report");
    }
    const shown = new Map([
      ...pack.annual.map((row): [string, object] => [yearLabel(row), row]),
      ...(pack.quarters ?? []).map((row): [string, object] => [row.label, row]),
    ]);
    const left = different.filter((one) => valueOf(shown.get(one.period) ?? {}, one.field) !== undefined);
    if (left.length > 0) return no("different", left, "Our numbers are not the ones in the company's report");
  }
  if (!rule.priced) return { ok: true, figures: [], message: "" };
  if (!pack || !check?.done) {
    return no("not_checked", [], NOT_OPENED);
  }
  if (rule.strictness === "warn") return { ok: true, figures: [], message: "" };

  const statuses = new Map(check.figures.map((one) => [`${one.period} ${one.field}`, one]));
  const open = mainFigures(pack).flatMap(({ period, field }): CheckedFigure[] => {
    const status = statuses.get(`${period} ${field}`)?.status ?? "not_found";
    if (status === "same" || status === "worked_out" || isNeverPrinted(period, field)) return [];
    return [{ period, field, status }];
  });
  const periods = new Set(mainPeriods(pack));
  const missing = check.figures.filter((one) =>
    one.status === "missing" && isMainField(one.field) && periods.has(one.period)
  );
  const figures = [...open, ...missing];
  return figures.length > 0
    ? no("not_confirmed", figures, "We could not find every main number in the company's report")
    : { ok: true, figures: [], message: "" };
}

function listed(figures: CheckedFigure[]): string {
  const words = figures.slice(0, 6).map((one) =>
    `${NAMES[one.field] ?? one.field.replaceAll("_", " ")} ${one.period}`
  );
  return words.join(", ") + (figures.length > 6 ? ` and ${figures.length - 6} more` : "");
}
