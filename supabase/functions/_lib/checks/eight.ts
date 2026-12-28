// The company's score in the app: eight yes/no questions on its newest yearly report, the same for every company
// (DECISIONS D31). Fixed rules on the SEC's figures, no AI. A question without its figures is left out of the count and
// says so ("6 of 7"), it is never a no.
import type { CompanyHistory, HistoryYear } from "../sec/history.ts";
import type { FinancialKind } from "../sec/financial.ts";
import type { KeyNumbers } from "../sec/key_numbers.ts";

export type EightKey =
  | "profit"
  | "cash_left"
  | "cash_backs_profit"
  | "sales_up"
  | "profit_per_share_up"
  | "margin_up"
  | "debt_down"
  | "few_new_shares";

export interface EightCheck {
  key: EightKey;
  // null: the company's data does not answer it, or it is not asked.
  passed: boolean | null;
  // false: a question on debt or cash that would mislead for a bank or the like (DECISIONS D34).
  asked: boolean;
  unit: "money" | "per_share" | "percent" | "shares";
  // What the answer rests on, both null when `passed` is null. `before` is the year before; for cash_backs_profit it is
  // the profit of the same year; null for a question on one figure.
  value: number | null;
  before: number | null;
}

export interface EightChecks {
  passed: number;
  known: number;
  fiscal_year: number;
  period_end: string;
  currency: string;
  // null: an ordinary company.
  kind: FinancialKind | null;
  checks: EightCheck[];
}

// More shares than this, in percent of a year before, count as new shares. Below it lies the pay in shares of an
// ordinary large company.
export const NEW_SHARES_PERCENT = 1;
// Fewer answers than this say too little to be a score.
export const MIN_KNOWN = 4;

const NOT_ASKED: EightKey[] = ["cash_left", "cash_backs_profit", "debt_down"];

type Pair = [value: number | null | undefined, before?: number | null];

// null: no yearly report, or too few figures in it.
export function eightChecksFrom(
  keyNumbers: Pick<KeyNumbers, "years"> | null | undefined,
  history: CompanyHistory | null | undefined,
  kind: FinancialKind | null = null,
): EightChecks | null {
  const now = history?.years.at(-1);
  if (!history || !now) return null;
  const previous = history.years.at(-2);
  // A gap in the years is no "year before".
  const before = previous?.fiscal_year === now.fiscal_year - 1 ? previous : undefined;
  const ofYear = (year?: HistoryYear) => keyNumbers?.years.find((y) => y.period_end === year?.period_end);
  // Sales counted anew, for example without a part that was split off: growth between the two is not real.
  const alike = before?.recounted_since === now.recounted_since ? before : undefined;
  const debtShare = (year?: HistoryYear) => {
    const assets = ofYear(year)?.total_assets;
    return year?.debt == null || !assets || assets <= 0 ? null : (year.debt / assets) * 100;
  };
  const cashIn = ofYear(now)?.operating_cash_flow ?? null;

  const one = (
    key: EightKey,
    unit: EightCheck["unit"],
    value: number | null,
    test: (v: number) => boolean,
  ) => ({
    key,
    unit,
    asked: true,
    passed: value === null ? null : test(value),
    value,
    before: null,
  });
  const two = (
    key: EightKey,
    unit: EightCheck["unit"],
    [value, earlier]: Pair,
    test: (v: number, b: number) => boolean,
  ): EightCheck => {
    const isKnown = value != null && earlier != null;
    return {
      key,
      unit,
      asked: true,
      passed: isKnown ? test(value, earlier) : null,
      value: isKnown ? value : null,
      before: isKnown ? earlier : null,
    };
  };

  const all: EightCheck[] = [
    one("profit", "money", now.net_income, (v) => v > 0),
    one("cash_left", "money", now.free_cash_flow, (v) => v > 0),
    // A smaller loss in cash than on paper is still a loss.
    two("cash_backs_profit", "money", [cashIn, now.net_income], (v, b) => v > 0 && v > b),
    two("sales_up", "money", [now.revenue, alike?.revenue], (v, b) => v > b),
    two("profit_per_share_up", "per_share", [now.eps, before?.eps], (v, b) => v > b),
    two("margin_up", "percent", [now.operating_margin, alike?.operating_margin], (v, b) => v > b),
    // No debt in both years is a yes.
    two("debt_down", "percent", [debtShare(now), debtShare(before)], (v, b) => v < b || v === 0),
    two(
      "few_new_shares",
      "shares",
      [now.shares, before?.shares],
      (v, b) => v <= b * (1 + NEW_SHARES_PERCENT / 100),
    ),
  ];
  const checks = all.map((check) =>
    kind && NOT_ASKED.includes(check.key)
      ? { ...check, asked: false, passed: null, value: null, before: null }
      : check
  );
  const known = checks.filter((c) => c.passed !== null).length;
  if (known < MIN_KNOWN) return null;
  return {
    passed: checks.filter((c) => c.passed).length,
    known,
    fiscal_year: now.fiscal_year,
    period_end: now.period_end,
    currency: history.currency,
    kind,
    checks,
  };
}
