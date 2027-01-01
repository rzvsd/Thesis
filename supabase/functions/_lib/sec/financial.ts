// Companies whose raw material is money. A bank borrows and lends all day, so its debt, its cash and its free cash flow do
// not say what they say for a shop, and every score, test or price made from them misleads (DECISIONS D34). They are
// known by the industry code (SIC) that the SEC gives each company. Exchanges, card networks, asset managers, health
// plans and real estate funds are not in here: their numbers mean the ordinary thing.

export type FinancialKind = "bank" | "lender" | "broker" | "insurer" | "finance";

const RANGES: Array<[from: number, to: number, kind: FinancialKind]> = [
  [6000, 6098, "bank"],
  // Money transfers and other services around accounts.
  [6099, 6099, "finance"],
  // Loans to people and companies, and mortgages.
  [6110, 6198, "lender"],
  // American Express, but also Coinbase.
  [6199, 6199, "finance"],
  // Brokers and investment banks, and a few that manage money.
  [6211, 6211, "broker"],
  // Life, accident, property, surety and title insurance, and the rest (6399). 6324 is health plans.
  [6300, 6323, "insurer"],
  [6325, 6399, "insurer"],
];

export function financialKind(sic: string | number | null | undefined): FinancialKind | null {
  const code = Number(sic);
  return RANGES.find(([from, to]) => code >= from && code <= to)?.[2] ?? null;
}

/** A tenth of all it owns is money of its customers that it owes back: its cash and its debt are a bank's. */
const MUCH_OWED_BACK = 0.1;

/**
 * The kind by the industry code, and else by the balance sheet. Some companies with an ordinary code keep deposits as a
 * bank does: WEX (business services) held 5.4 billion of them at the end of 2025 and invested them, so its "cash"
 * was above its debt while it owed 3.5 billion of loans.
 */
export function kindOf(
  sic: string | number | null | undefined,
  years: Array<{ deposits_owed?: number | null; total_assets?: number | null }>,
): FinancialKind | null {
  const bySic = financialKind(sic);
  if (bySic) return bySic;
  const newest = years.findLast((year) => typeof year.deposits_owed === "number");
  if (!newest || newest !== years.at(-1) || typeof newest.total_assets !== "number") return null;
  return newest.total_assets > 0 && newest.deposits_owed! >= newest.total_assets * MUCH_OWED_BACK
    ? "finance"
    : null;
}

/** "a bank", inside a sentence. */
export const A_KIND: Record<FinancialKind, string> = {
  bank: "a bank",
  lender: "a lender",
  broker: "an investment firm",
  insurer: "an insurer",
  finance: "a finance company",
};

/** Why debt and cash say nothing here, in one sentence. */
export const WHY_NOT_CASH: Record<FinancialKind, string> = {
  bank:
    "A bank takes in money and lends it out as its daily work, so its debt and its cash do not say how well it is doing.",
  lender:
    "A lender borrows money to lend it on as its daily work, so its debt and its cash do not say how well it is doing.",
  broker:
    "An investment firm holds and borrows money for its clients and its trades, so its debt and its cash do not say how well it is doing.",
  insurer:
    "An insurer keeps money aside for the claims to come, so its debt and its cash do not say how well it is doing.",
  finance:
    "A finance company handles other people's money as its daily work, so its debt and its cash do not say how well it is doing.",
};

/** The figures that do not mean the ordinary thing here. */
export const NOT_FOR_FINANCIALS = [
  "operating_cash_flow",
  "capex",
  "free_cash_flow",
  "cash",
  "short_term_investments",
  "debt_total",
  "inventory",
  "receivables",
] as const;

/** Years or quarters without those figures. Nor does anything say that they were left out: nobody misses them. */
export function withoutDebtAndCash<T extends { left_out?: string[] }>(rows: T[]): T[] {
  return rows.map((row) => {
    const kept: T & Record<string, unknown> = { ...row };
    for (const field of NOT_FOR_FINANCIALS) delete kept[field];
    if (row.left_out) {
      kept.left_out = row.left_out.filter((field) =>
        !(NOT_FOR_FINANCIALS as readonly string[]).includes(field)
      );
    }
    return kept;
  });
}
