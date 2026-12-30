// The free part of the sceptic (GET /v1/companies/:ticker/before-you-buy, DECISIONS D24), made once from the company's
// numbers at the SEC and kept with them. The customer's share comes from a Deep Dive that was made, so it is added later.
import { derive } from "../reports/deep_dive_v2/derive.ts";
import type { PackCustomers } from "../reports/deep_dive_v2/fact_pack.ts";
import type { BuilderKind } from "../reports/deep_dive_v2/judge.ts";
import type { FinancialKind } from "../sec/financial.ts";
import { checkCounts } from "../reports/deep_dive_v2/story.ts";
import { type CompanyFactsJson, mapAnnualFacts } from "../sec/fact_pack/companyfacts.ts";
import { caseAgainst, LARGE_CUSTOMER, type QuestionKey, questionsOf } from "./argument.ts";

export interface FreePart {
  currency: string;
  fiscal_year: number;
  period_end: string;
  /** Of the four tests: how many warning lights are on, and how many have no numbers. Never which (D9, D24). */
  tests: { on: number; unknown: number };
  /** A bank or the like: the test on cash is not used for it, and counts as unknown (D34). Null: an ordinary company. */
  kind?: FinancialKind | null;
  questions: QuestionKey[];
}

export interface CustomerFact {
  kind: "largest_customer";
  percent: number;
  percent_before: number | null;
  period_end: string;
}

/** null: the company gives no yearly numbers. One-time amounts are read for the Deep Dive only, so a light that is on here
 *  can turn out there to come from one. */
export function freePartFrom(
  companyFacts: unknown,
  kind: FinancialKind | null = null,
  builder: BuilderKind | null = null,
): FreePart | null {
  const { annual, currency, splits } = mapAnnualFacts(companyFacts as CompanyFactsJson);
  const d = derive(annual, splits, kind, { builder });
  if (d.years.length === 0) return null;
  const counts = checkCounts(d);
  return {
    currency,
    fiscal_year: d.latest.fiscal_year,
    period_end: d.latest.period_end,
    tests: { on: counts.bad, unknown: counts.none },
    kind,
    questions: questionsOf(d, caseAgainst(d, null)),
  };
}

/** With the largest customer, when it is known for the same year. */
export function withCustomer(free: FreePart, customers: PackCustomers | null): {
  fact: CustomerFact | null;
  questions: QuestionKey[];
} {
  const percent = customers?.status === "found" ? customers.shares?.[0] : undefined;
  if (!percent || percent < 10 || customers?.period_end !== free.period_end) {
    return { fact: null, questions: free.questions };
  }
  return {
    fact: {
      kind: "largest_customer",
      percent,
      percent_before: customers.before ?? null,
      period_end: free.period_end,
    },
    questions: [
      ...(percent >= LARGE_CUSTOMER && !free.questions.includes("strongest_argument")
        ? ["strongest_argument" as const]
        : []),
      ...free.questions,
      "largest_customer",
    ],
  };
}
