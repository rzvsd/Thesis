// Copy of apps/dexter-worker/src/fact-pack/tied.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// The names in the SEC's file do not say which amounts stand on the balance sheet and which only in a note, or inside
// another line. The printed totals do: the lines of the current assets, and those of what is due within a year, have to
// add up to them. Used where no printed page is at hand (the company page); a Deep Dive reads the pages themselves
// (figure_check/balance.ts). DECISIONS D38.

import { g } from "./fields.ts";

/** What the year's own report gives for the day under a name. */
type Get = (name: string) => number | undefined;

/** Lines beside the cash and the investments, each under the names it goes by, best first. */
const OTHER_ASSETS = [
  ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent", "AccountsNotesAndLoansReceivableNetCurrent"],
  ["NontradeReceivablesCurrent"],
  ["OtherReceivablesNetCurrent"],
  ["NotesAndLoansReceivableNetCurrent"],
  ["InventoryNet"],
  ["ContractWithCustomerAssetNetCurrent"],
  ["PrepaidExpenseCurrent"],
  ["PrepaidExpenseAndOtherAssetsCurrent"],
  ["OtherAssetsCurrent"],
  ["IncomeTaxesReceivable"],
  ["PrepaidTaxes"],
  [
    "RestrictedCashAndCashEquivalentsAtCarryingValue",
    "RestrictedCashCurrent",
    "RestrictedCashAndInvestmentsCurrent",
  ],
  ["DerivativeAssetsCurrent"],
  ["DeferredCostsCurrent", "CapitalizedContractCostNetCurrent"],
  ["DeferredIncomeTaxAssetsNetCurrent", "DeferredTaxAssetsNetCurrent"],
  [
    "AssetsOfDisposalGroupIncludingDiscontinuedOperationCurrent",
    "AssetsHeldForSaleNotPartOfDisposalGroupCurrent",
  ],
];
const OTHER_DUE = [
  ["AccountsPayableCurrent", "AccountsPayableTradeCurrent", "AccountsPayableAndAccruedLiabilitiesCurrent"],
  ["AccruedLiabilitiesCurrent"],
  ["EmployeeRelatedLiabilitiesCurrent"],
  ["AccruedIncomeTaxesCurrent", "TaxesPayableCurrent"],
  ["ContractWithCustomerLiabilityCurrent", "DeferredRevenueCurrent"],
  ["OperatingLeaseLiabilityCurrent"],
  ["FinanceLeaseLiabilityCurrent"],
  ["DividendsPayableCurrent"],
  ["InterestPayableCurrent"],
  ["OtherLiabilitiesCurrent", "OtherAccruedLiabilitiesCurrent"],
  ["DerivativeLiabilitiesCurrent"],
  ["LiabilitiesOfDisposalGroupIncludingDiscontinuedOperationCurrent"],
];

/** The first of the amounts that, with the other lines, makes the printed total. One or two of the others may stand in
 *  a note only. Undefined: no amount does, because the company also has lines under names of its own. */
export function thatFills(
  total: number | undefined,
  others: string[][],
  amounts: number[],
  get: Get,
): number | undefined {
  if (!total) return undefined;
  const lines = others.flatMap((names) =>
    names.map(get).find((value) => value !== undefined && value !== 0) ?? []
  );
  if (lines.length < 2) return undefined;
  const whole = lines.reduce((sum, line) => sum + line, 0);
  // Rounded lines may miss the total by a few of the units they are printed in.
  const unit = [1e6, 1e5, 1e3].find((size) => [total, ...lines].every((line) => line % size === 0)) ?? 1;
  const fits = (amount: number, left: number) => Math.abs(amount + whole - left - total) <= unit * 2;
  const pairs = lines.flatMap((a, k) => lines.slice(k + 1).map((b) => a + b));
  const lefts = [[0], lines, pairs];
  // The first amount is the one the names give. It stays when it can be right at all.
  const [ours] = amounts;
  if (ours !== undefined && lefts.flat().some((left) => fits(ours, left))) return ours;
  for (const some of lefts) {
    const found = amounts.find((amount) => some.some((left) => fits(amount, left)));
    if (found !== undefined) return found;
  }
  return undefined;
}

const isSame = (a: number, b: number) => Math.abs(a - b) <= Math.max(Math.abs(b) * 0.001, 1);

/** Names of a line of short-term investments. Companies give some of them only in a note, or for a part. */
const INVESTMENTS = [
  "MarketableSecuritiesCurrent",
  "ShortTermInvestments",
  "OtherShortTermInvestments",
  "MarketableSecurities",
  "AvailableForSaleSecuritiesDebtSecuritiesCurrent",
  "DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent",
  "AvailableForSaleSecuritiesCurrent",
  "DebtSecuritiesCurrent",
  "EquitySecuritiesFvNiCurrentAndNoncurrent",
  "EquitySecuritiesFvNi",
  "HeldToMaturitySecuritiesCurrent",
  "DebtSecuritiesHeldToMaturityAmortizedCostAfterAllowanceForCreditLossCurrent",
  "Investments",
];

/** The short-term investments that make the current assets whole: 0 for none, undefined when it cannot be told. */
export function investedThatFills(cash: number, ours: number | undefined, get: Get): number | undefined {
  const values = [...new Set(INVESTMENTS.flatMap((name) => get(name) || []))];
  const pairs = values.flatMap((a, k) => values.slice(k + 1).filter((b) => !isSame(a, b)).map((b) => a + b));
  const amounts = [ours ?? 0, 0, ...values, ...pairs].map((amount) => amount + cash);
  const found = thatFills(get("AssetsCurrent"), OTHER_ASSETS, amounts, get);
  return found === undefined ? undefined : found - cash;
}

/** Coca-Cola prints two lines: "short-term investments", which it also gives together with its cash, and "marketable
 *  securities". */
function bothLines(cash: number, get: Get): number | undefined {
  const together = get("CashCashEquivalentsAndShortTermInvestments");
  const first = get("OtherShortTermInvestments") ?? get("ShortTermInvestments");
  const second = get("MarketableSecuritiesCurrent") ?? get("MarketableSecurities");
  if (!together || !first || !second || !isSame(cash + first, together) || isSame(first, second)) {
    return undefined;
  }
  return first + second;
}

const DUE = [
  "DebtCurrent",
  "LongTermDebtCurrent",
  "LongTermDebtAndCapitalLeaseObligationsCurrent",
  "ShortTermBorrowings",
  "CommercialPaper",
  "OtherShortTermBorrowings",
  "NotesPayableCurrent",
  "ConvertibleDebtCurrent",
  "ConvertibleNotesPayableCurrent",
];
/** The part of long-term debt due after a year: the first name of a sum that pickDebt made. */
const LATER =
  /^us-gaap:(LongTermDebtNoncurrent|LongTermDebtAndCapitalLeaseObligations|LongTermNotesAndLoans)( \+ |$)/;

/** IBM gives its long-term debt due within a year, and short-term debt that already holds it. */
function debtThatFills(debt: Amount, get: Get): Amount {
  const later = get(LATER.exec(debt.concept)?.[1] ?? "");
  if (later === undefined || debt.value < later) return debt;
  const parts = [...new Set(DUE.flatMap((name) => get(name) || []))];
  const pairs = parts.flatMap((a, k) => parts.slice(k + 1).map((b) => a + b));
  const found = thatFills(
    get("LiabilitiesCurrent"),
    OTHER_DUE,
    [debt.value - later, ...parts, ...pairs],
    get,
  );
  // Union Pacific prints two lines: all it owes to others, and the debt. The rest of the names are from the notes.
  const rest = [
    "AccountsPayableAndAccruedLiabilitiesCurrent",
    "AccountsPayableAndOtherAccruedLiabilitiesCurrent",
  ].map(get);
  const alone = parts.find((part) =>
    rest.some((line) => line && isSame(line + part, get("LiabilitiesCurrent") ?? 0))
  );
  const due = alone ?? found;
  if (due === undefined || isSame(later + due, debt.value)) return debt;
  const names = DUE.filter((name) => get(name) === due);
  return {
    value: later + due,
    concept: [debt.concept.split(" + ")[0]!, ...names.slice(0, 1).map(g)].join(" + "),
  };
}

export interface Amount {
  value: number;
  concept: string;
}
export interface BalanceDay {
  cash?: Amount;
  short_term_investments?: Amount;
  debt_total?: Amount;
}

export const BALANCE_DAY = ["cash", "short_term_investments", "debt_total"] as const;

/** The three amounts of one day as the balance sheet of that day most likely prints them. `get` reads the year's own
 *  report: a later one gives the day anew without a part that was sold since. */
export function tiedDay(given: BalanceDay, get: Get): BalanceDay {
  const out = { ...given };
  const both = "CashCashEquivalentsAndShortTermInvestments";
  const all = get("CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents");
  const own = get("CashAndCashEquivalentsAtCarryingValue");
  const together = get(both);
  if (own !== undefined) out.cash = { value: own, concept: g("CashAndCashEquivalentsAtCarryingValue") };
  else if (
    together && ((all && isSame(together, all)) || investedThatFills(together, undefined, get) === 0)
  ) {
    // Target: its one line of cash has the investments inside.
    out.cash = { value: together, concept: g(both) };
    delete out.short_term_investments;
    return { ...out, ...(out.debt_total ? { debt_total: debtThatFills(out.debt_total, get) } : {}) };
  }
  if (out.cash) {
    const ours = out.short_term_investments?.value;
    const two = bothLines(out.cash.value, get);
    const value = two ?? investedThatFills(out.cash.value, ours, get);
    if (value === 0) delete out.short_term_investments;
    else if (value !== undefined && value !== ours) {
      const names = INVESTMENTS.filter((name) => get(name) === value).slice(0, 1);
      const concept = names.length > 0 ? g(names[0]!) : "short-term investments + marketable securities";
      out.short_term_investments = { value, concept };
    }
  }
  if (out.debt_total) out.debt_total = debtThatFills(out.debt_total, get);
  return out;
}
