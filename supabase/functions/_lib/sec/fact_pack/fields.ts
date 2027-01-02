// Copy of apps/dexter-worker/src/fact-pack/fields.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// Which SEC names stand for which figure of the fact pack, best first, and when a name does not mean what it says.
import type { AnnualFacts } from "../../reports/deep_dive_v2/fact_pack.ts";

export type FieldName = Exclude<
  keyof AnnualFacts,
  | "fiscal_year"
  | "period_end"
  | "filing_date"
  | "form"
  | "accession"
  | "concepts"
  | "free_cash_flow"
  | "unlinked"
  | "left_out"
  | "recounted_since"
>;
export type Kind = "duration" | "instant";
export type UnitKind = "money" | "per_share" | "shares";

export interface FieldSpec {
  field: FieldName;
  kind: Kind;
  unit: UnitKind;
  /** Qualified concept names in priority order. */
  concepts: string[];
  /** Cash payments: always stored as positive numbers. */
  positive?: boolean;
  /** Says no to a value that the rest of the same report shows to be something else than this field. */
  fits?: (value: number, concept: string, beside: Beside) => boolean;
  /** What to take off an amount that counts more than the field. */
  less?: (value: number, concept: string, beside: Beside) => number;
  /** A name that counts more than the field, used only for a day when no report gives a better one: a later report
   *  often gives just that total again. `less` says what to take off it. */
  lastResort?: { concept: string; less?: (value: number, beside: Beside) => number };
}

/** What the same report gives for the same period under another name: a us-gaap one, or one with its list in front. */
type Beside = (name: string) => number | undefined;

export const g = (name: string) => `us-gaap:${name}`;
export const i = (name: string) => `ifrs-full:${name}`;

export const BEFORE_TAX = "IncomeLossFromContinuingOperationsBeforeIncomeTaxes";
const PRETAX = `${BEFORE_TAX}ExtraordinaryItemsNoncontrollingInterest`;
/** The same amount, rounded another way. */
export const near = (a: number, b: number) => Math.abs(a - b) <= Math.abs(b) * 0.005;

/** Names for all the sales of a company: in general, of a bank or broker, and of a utility. */
export const REVENUE_TOTALS = [
  "Revenues",
  "RevenuesNetOfInterestExpense",
  "RegulatedAndUnregulatedOperatingRevenue",
  "RegulatedOperatingRevenue",
];
/** Names for sales from contracts with customers: all the sales of most companies, but only a part where a company
 *  also earns interest, premiums or income from leases. */
export const REVENUE_CONTRACTS = [
  "RevenueFromContractWithCustomerExcludingAssessedTax",
  "RevenueFromContractWithCustomerIncludingAssessedTax",
  "SalesRevenueNet",
  "SalesRevenueGoodsNet",
];
const REGULATED_SALES = "RegulatedOperatingRevenue";
/** Interest, premiums and rent are no sales from contracts. Camden's rents are 1.6 billion under the name for leases, and
 *  13 million of fees are all it has from contracts. */
const NOT_FROM_CONTRACTS = [
  "InterestAndDividendIncomeOperating",
  "NoninterestIncome",
  "PremiumsEarnedNet",
  "OperatingLeaseLeaseIncome",
  "OperatingLeasesIncomeStatementLeaseRevenue",
  "LeaseIncome",
];

const COSTS = ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold"];

/** Plexus gives its quarters under two names, under one of them a thousand times too small. */
export const isThousandth = (value: number, beside: Beside) =>
  value !== 0 && REVENUE_CONTRACTS.some((part) => beside(part) === value * 1000);

/** Is this amount all the sales, as far as the same report shows? A bank's fees are not (its interest alone is more),
 *  and a total far below the sales from contracts is the total of something else, also when its name is `Revenues`
 *  (Autohome, Zions). A little below is real: NextEra takes its losses on power contracts off its sales. */
export function isAllSales(value: number, name: string, beside: Beside): boolean {
  const costs = COSTS.flatMap((cost) => beside(cost) ?? []);
  // CleanSpark gave its sales of 2026 as zero, beside a cost of 342 million.
  if (value === 0 && costs.some((cost) => cost > 0)) return false;
  if (isThousandth(value, beside)) return false;
  // Below zero can be real (Plug Power, 2020).
  if (value < 0) return true;
  const gross = beside("GrossProfit") ?? NaN;
  const isGrossAndCosts = (sales: number) => costs.some((cost) => near(gross + cost, sales));
  if (REVENUE_CONTRACTS.includes(name)) {
    if (NOT_FROM_CONTRACTS.some((other) => (beside(other) ?? 0) > value)) return false;
    // Plexus again: under one of the names it also counts the sales between its own parts.
    return isGrossAndCosts(value) || !REVENUE_CONTRACTS.some((part) => isGrossAndCosts(beside(part) ?? NaN));
  }
  // The total of a company that is a utility and nothing else (NiSource). Of another it is a part (DTE).
  if (name === REGULATED_SALES) {
    return beside("UnregulatedOperatingRevenue") === undefined &&
      ![...REVENUE_TOTALS, ...REVENUE_CONTRACTS].some((other) => (beside(other) ?? 0) > value);
  }
  if (REVENUE_CONTRACTS.some((part) => (beside(part) ?? 0) > value * 2)) return false;
  // A lender's total can be small beside its interest, because it pays much of that on. Then the sum shows it.
  const interest = name === "Revenues" ? beside("InterestAndDividendIncomeOperating") ?? 0 : 0;
  const kept = interest - (beside("InterestExpense") ?? 0) + (beside("NoninterestIncome") ?? 0);
  if (interest > value * 2 && !near(kept, value)) return false;
  // NetApp: its gross profit and its costs add up to the larger sales from contracts, not to this total. Hasbro: its
  // profit and all its costs add up to the smaller ones, because this total also counts sales between its own parts.
  const whole = (beside("OperatingIncomeLoss") ?? NaN) + (beside("CostsAndExpenses") ?? NaN);
  return !REVENUE_CONTRACTS.some((part) => {
    const sales = beside(part) ?? 0;
    if (near(sales, value)) return false;
    return sales > value ? isGrossAndCosts(sales) : near(whole, sales) && !near(whole, value);
  });
}

/** A bank's `Revenues` can count tax-free interest as if it were taxed (U.S. Bancorp, KeyCorp) or come from a note (HSBC
 *  USA). Where the interest it keeps, its other income and its costs add up to the profit before tax, the first two are
 *  all its sales. Says how much the amount is above them. Raymond James prints two totals, with the interest it pays
 *  still in this one. */
function aboveBankSales(value: number, name: string, beside: Beside): number {
  if (name !== "Revenues" || beside("RevenuesNetOfInterestExpense") !== undefined) return 0;
  const other = beside("NoninterestIncome") ?? NaN;
  const above = value - (beside("InterestIncomeExpenseNet") ?? NaN) - other;
  const afterLosses = beside("InterestIncomeExpenseAfterProvisionForLoanLoss") ?? NaN;
  const rest = afterLosses + other - (beside("NoninterestExpense") ?? NaN) - (beside(PRETAX) ?? NaN);
  return Math.abs(above) > value * 0.0005 && Math.abs(rest) < Math.abs(above) * 0.1 ? above : 0;
}

export const OTHERS_PROFIT = "NetIncomeLossAttributableToNoncontrollingInterest";
const COMMON_PROFIT = "NetIncomeLossAvailableToCommonStockholdersBasic";
/** The part of others under each of its names, and two of them together: Estée Lauder gives a zero under the first name
 *  and 19 under the second, Venture Global one amount under the second and one under the third. */
function othersIn(beside: Beside): number[] {
  const [all, redeemable, rest] = [
    OTHERS_PROFIT,
    "NetIncomeLossAttributableToRedeemableNoncontrollingInterest",
    "NetIncomeLossAttributableToNonredeemableNoncontrollingInterest",
  ].map((name) => beside(name));
  const together = [all, rest].flatMap((
    one,
  ) => (one !== undefined && redeemable !== undefined ? [one + redeemable] : []));
  return [all, redeemable, rest].flatMap((one) => one ?? []).concat(together);
}

/** Some companies name only the profit with the part of other owners in it (Tenet: 2,367 where 1,407 is its own), and
 *  their own profit under the name for common shares. That name also takes off preferred dividends, so it counts only
 *  when the part of the others explains the difference. */
export function isOwnProfit(value: number, name: string, beside: Beside): boolean {
  if (name !== COMMON_PROFIT) return true;
  const all = beside("ProfitLoss");
  // Booking gives its net income only under this name: the profit before tax less the tax is all of it.
  const taxed = (beside(PRETAX) ?? NaN) - (beside("IncomeTaxExpenseBenefit") ?? NaN);
  if (all === undefined && near(taxed, value)) return true;
  return all !== undefined && othersIn(beside).some((others) => near(all - others, value));
}

/** PNC names only all of the profit and the part of the others in it. Mastercard gives a part too, but its profit under
 *  the same name is already without it. The profit per share times the shares tells: it lies closer to the company's
 *  own part, or below both where preferred dividends are paid. */
const OTHER_OWNERS = [
  "IncomeLossAttributableToNoncontrollingInterest",
  "NoncontrollingInterestInNetIncomeLossOperatingPartnershipsRedeemable",
  "NoncontrollingInterestInNetIncomeLossOperatingPartnerships",
  "MinorityInterestInNetIncomeLossOperatingPartnerships",
  "NoncontrollingInterestInNetIncomeLossOtherNoncontrollingInterestsRedeemable",
  "NoncontrollingInterestInNetIncomeLossLimitedPartnershipsNonredeemable",
];
const PREFERRED_DIVIDENDS = [
  "PreferredStockDividendsIncomeStatementImpact",
  "RedeemablePreferredStockDividends",
  "DividendsPreferredStock",
  "DividendsPreferredStockCash",
];
/** A property trust holds its houses through a partnership in which others own units. Their part of the profit stands
 *  under a name of its own (American Homes 4 Rent: 60 of 513), and some give all of the profit under both names for
 *  it (Equity LifeStyle). It counts only where the report itself confirms it: all of the profit, less that part and
 *  the preferred dividends, is what the report gives for the common shares. */
function partOfUnitHolders(all: number, beside: Beside): number | undefined {
  const common = beside(COMMON_PROFIT);
  if (common === undefined) return undefined;
  const preferred = [0, ...PREFERRED_DIVIDENDS.flatMap((name) => beside(name) ?? [])];
  // Each of them alone, and all of them together (CubeSmart: its partnership and a venture). To the thousand: half a
  // percent would let one part pass for both.
  const parts = OTHER_OWNERS.flatMap((name) => beside(name) || []);
  const together = parts.reduce((sum, part) => sum + part, 0);
  const exact = (left: number) => Math.abs(left - common) <= Math.abs(common) * 0.0002;
  return [...(parts.length > 1 ? [together] : []), ...parts].find((others) =>
    preferred.some((paid) => exact(all - others - paid))
  );
}

export function partOfOthers(all: number, name: string, beside: Beside): number {
  if (name === "NetIncomeLoss") {
    const isAll = beside("ProfitLoss") === all && othersIn(beside).every((others) => others === 0);
    return isAll ? partOfUnitHolders(all, beside) ?? 0 : 0;
  }
  if (name !== "ProfitLoss") return 0;
  if (othersIn(beside).length === 0) {
    const units = partOfUnitHolders(all, beside);
    if (units !== undefined) return units;
  }
  const others = beside(OTHERS_PROFIT) ?? 0;
  const shares = sharesOf(beside) ?? NaN;
  const earned = (beside("EarningsPerShareDiluted") ?? NaN) * shares;
  const own = all - others;
  if (Number.isNaN(earned)) return others;
  // Half a cent per share either way.
  const isSmall = Math.abs(others) <= shares * 0.01;
  const isOwn = isSmall
    ? earned < Math.min(own, all) - shares * 0.01
    : Math.abs(own - earned) < Math.abs(all - earned);
  return isOwn ? others : 0;
}

const SOLD_PROFIT = [
  "IncomeLossFromDiscontinuedOperationsNetOfTax",
  "IncomeLossFromDiscontinuedOperationsNetOfTaxAttributableToReportingEntity",
  "IncomeLossFromDiscontinuedOperationsNetOfTaxPerDilutedShare",
  "DiscontinuedOperationIncomeLossFromDiscontinuedOperationNetOfTaxPerDilutedShare",
];
const PER_UNIT = "NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted";
/** Airbnb and General Dynamics give their profit per share only under the name for what the company goes on with, and
 *  others under one for all their shares. That is the figure when it is the same report's profit divided by its shares,
 *  not when a part was sold off (Carrier, 2024) or the amount is in pence (NatWest, 2015). */
export function isWholePerShare(value: number, name: string, beside: Beside): boolean {
  if (name === "EarningsPerShareDiluted" || name === PER_UNIT) return true;
  const shares = sharesOf(beside);
  // Freeport names its own profit only for the common shares. Dell's amount under that name is without the part it sold.
  const names = SOLD_PROFIT.some((sold) => beside(sold))
    ? ["NetIncomeLoss"]
    : ["NetIncomeLoss", COMMON_PROFIT];
  const own = names.flatMap((one) => beside(one) ?? []);
  const profits = own.length > 0 ? own : [beside("ProfitLoss")];
  return profits.some((profit) => isProfitByShares(value, profit, shares));
}

/** The average number of shares behind a profit per share. */
export const sharesOf = (beside: Beside): number | undefined =>
  [
    "WeightedAverageNumberOfDilutedSharesOutstanding",
    "WeightedAverageNumberOfShareOutstandingBasicAndDiluted",
    "WeightedAverageNumberOfSharesOutstandingBasic",
    i("AdjustedWeightedAverageShares"),
    i("WeightedAverageShares"),
  ].flatMap((name) => beside(name) ?? [])[0];

const isProfitByShares = (
  value: number,
  profit: number | undefined,
  shares: number | undefined,
  slack = 0.02,
) => !!profit && !!shares && Math.abs(profit / shares - value) <= Math.max(0.02, Math.abs(value) * slack);

const ALL_CASH = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents";
/** The cash that is locked away, for example for a court case. Reports give it whole, or in two parts. */
const LOCKED_CASH = [
  ["RestrictedCashAndCashEquivalents"],
  ["RestrictedCash", "RestrictedCashEquivalents"],
  ["RestrictedCashCurrent", "RestrictedCashNoncurrent"],
];
const lockedCash = (beside: Beside) =>
  LOCKED_CASH.map((names) => names.reduce((sum, name) => sum + (beside(name) ?? 0), 0));

/** `Cash` is the printed line for American Airlines, and only a part of the cash for MKS. It is the line when the cash
 *  that is locked away explains the rest of the total. */
function isCashLine(value: number, name: string, beside: Beside): boolean {
  const all = beside(ALL_CASH);
  if (name !== "Cash" || all === undefined) return true;
  return [0, ...lockedCash(beside)].some((locked) => near(value + locked, all));
}

/** Chevron names only the total with the locked cash in it, and prints the cash without. A bank's locked cash stays in:
 *  its report prints it so. */
function lockedInside(all: number, beside: Beside): number {
  if (["CashAndDueFromBanks", "Deposits"].some((bank) => beside(bank) !== undefined)) return 0;
  return lockedCash(beside).find((locked) => locked > 0 && locked < all) ?? 0;
}

/** Coca-Cola's printed line has the name for "other" short-term investments, which is a part for most. There the
 *  report also gives it together with the cash. */
function isInvestmentLine(value: number, name: string, beside: Beside): boolean {
  if (name !== "OtherShortTermInvestments") return true;
  const [cash, both] = [
    beside("CashAndCashEquivalentsAtCarryingValue"),
    beside("CashCashEquivalentsAndShortTermInvestments"),
  ];
  return cash !== undefined && both !== undefined && near(cash + value, both);
}

export const US_GAAP_REVENUE = [...REVENUE_TOTALS, ...REVENUE_CONTRACTS].map(g);

/** Software a company builds or buys for its own use is investment like a machine, and many print it on a line of its own
 *  below the equipment (Doximity: nothing for equipment and 8.9 million for software). */
const SOFTWARE = ["PaymentsToDevelopSoftware", "PaymentsForSoftware", "PaymentsToAcquireSoftware"];
const ALL_INVESTED = "PaymentsToAcquireProductiveAssets";
/** What to add to the line for equipment, as an amount to take off below zero. Not where the report gives a total that
 *  the equipment alone already fills: there the software is inside. */
export function softwareBeside(plant: number, name: string, beside: Beside): number {
  if (name !== "PaymentsToAcquirePropertyPlantAndEquipment" || plant < 0) return 0;
  const lines = SOFTWARE.map((one) => Math.max(beside(one) ?? 0, 0)).sort((a, b) => b - a);
  // Two amounts close to each other are the same software told twice: what was paid on the cash flow page, and in a
  // note what was put on the books, which is the larger (RingCentral 2025: 57.1 paid, 62.8 in the note).
  const [most = 0, next = 0] = lines;
  const twice = next > 0 && next >= 0.75 * most;
  const software = lines.slice(twice ? 1 : 0).reduce((sum, one) => sum + one, 0);
  const all = beside(ALL_INVESTED);
  return all !== undefined && near(plant, all) ? 0 : -software;
}

const OTHER_PLANT = "PaymentsToAcquireOtherPropertyPlantAndEquipment";
const OTHER_PRODUCTIVE = "PaymentsToAcquireOtherProductiveAssets";
/** Eli Lilly gives all it spends on plants under the name for "other" plants, and Verizon under the one for "other
 *  productive assets". Next to one of these it is only a part. */
const PLANT_PARTS = [
  "PaymentsToAcquireMachineryAndEquipment",
  OTHER_PRODUCTIVE,
  "PaymentsForFlightEquipment",
  "PaymentsForProceedsFromProductiveAssets",
  "PaymentsToAcquireOtherRealEstate",
  "PaymentsToAcquireBuildings",
  "PaymentsToAcquireLand",
  "PaymentsToAcquireEquipmentOnLease",
  "PaymentsToAcquireOilAndGasProperty",
  "PaymentsToAcquireOilAndGasPropertyAndEquipment",
  "PaymentsToAcquireOilAndGasEquipment",
  "PaymentsToExploreAndDevelopOilAndGasProperties",
  "PaymentsToAcquireMiningAssets",
  "PaymentsToAcquireRealEstate",
  "PaymentsToAcquireRealEstateHeldForInvestment",
  "PaymentsToAcquireCommercialRealEstate",
  "PaymentsToAcquireResidentialRealEstate",
  "PaymentsToAcquireAndDevelopRealEstate",
  "PaymentsToDevelopRealEstateAssets",
  "PaymentsForCapitalImprovements",
  "PaymentsToAcquireSoftware",
  "PaymentsForSoftware",
  "PaymentsToDevelopSoftware",
];

export const US_GAAP_COST_OF_REVENUE = COSTS.map(g);

/** Beside one of these, the cost of goods is only a part of the cost: UnitedHealth's is what its pharmacies sell, not
 *  the care it pays for, McDonald's is the food, not the people and the rent, and Chevron's is the oil it buys, not the
 *  oil it pumps. The same for a utility, a broker and a company that lets out buildings. `CostOfRevenue` is the whole
 *  cost by its name. */
const BESIDE_COST_OF_GOODS = [
  "PolicyholderBenefitsAndClaimsIncurredNet",
  "PremiumsEarnedNet",
  "CostOfServices",
  "FranchisorCosts",
  "NumberOfRestaurants",
  "OperatingCostsAndExpenses",
  "ExplorationExpense",
  "RegulatedOperatingRevenue",
  "RegulatedAndUnregulatedOperatingRevenue",
  "UtilitiesOperatingExpenseMaintenanceAndOperations",
  "RevenuesNetOfInterestExpense",
  "RealEstateGrossAtCarryingValue",
  "RealEstateInvestmentPropertyNet",
].map(g);

/** The names for the whole cost of what a company sold, given which names it reports around that time. */
export function wholeCosts(isReported: (concept: string) => boolean): string[] {
  return BESIDE_COST_OF_GOODS.some(isReported) ? [g("CostOfRevenue")] : US_GAAP_COST_OF_REVENUE;
}

export const US_GAAP_FIELDS: FieldSpec[] = [
  {
    field: "revenue",
    kind: "duration",
    unit: "money",
    concepts: US_GAAP_REVENUE,
    fits: isAllSales,
    less: aboveBankSales,
  },
  { field: "gross_profit", kind: "duration", unit: "money", concepts: [g("GrossProfit")] },
  {
    field: "operating_income",
    kind: "duration",
    unit: "money",
    concepts: [g("OperatingIncomeLoss")],
    // An insurer goes from sales less all costs straight to the profit before tax. Another "operating income" is then
    // from a note, counted in its own way (MetLife's adjusted earnings).
    fits: (value, _, beside) => {
      const costs = beside("BenefitsLossesAndExpenses");
      const sales = beside("Revenues");
      const pretax = beside(PRETAX);
      // Nor is it the profit before some of the costs (a fund of Blackstone that lets out buildings).
      const all = beside("CostsAndExpenses");
      if (sales !== undefined && all !== undefined && value - (sales - all) > sales * 0.2) return false;
      if (costs === undefined || sales === undefined || pretax === undefined) return true;
      return !near(sales - costs, pretax) || near(value, pretax);
    },
  },
  {
    field: "pretax_income",
    kind: "duration",
    unit: "money",
    concepts: [
      g(PRETAX),
      g("IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"),
    ],
  },
  { field: "income_tax", kind: "duration", unit: "money", concepts: [g("IncomeTaxExpenseBenefit")] },
  {
    field: "net_income",
    kind: "duration",
    unit: "money",
    concepts: [g("NetIncomeLoss"), g(COMMON_PROFIT), g("ProfitLoss")],
    fits: isOwnProfit,
    less: partOfOthers,
  },
  {
    field: "eps_diluted",
    kind: "duration",
    unit: "per_share",
    concepts: [
      g("EarningsPerShareDiluted"),
      g("EarningsPerShareBasicAndDiluted"),
      g("IncomeLossFromContinuingOperationsPerDilutedShare"),
      // The profit per unit of a partnership (Energy Transfer).
      g(PER_UNIT),
    ],
    fits: isWholePerShare,
  },
  {
    field: "operating_cash_flow",
    kind: "duration",
    unit: "money",
    concepts: [
      g("NetCashProvidedByUsedInOperatingActivities"),
      g("NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"),
    ],
  },
  // Never CapitalExpendituresIncurredButNotYetPaid: that is a non-cash note, not the cash spent.
  {
    field: "capex",
    kind: "duration",
    unit: "money",
    concepts: [g("PaymentsToAcquirePropertyPlantAndEquipment"), g("PaymentsToAcquireProductiveAssets")],
    positive: true,
    less: softwareBeside,
  },
  {
    field: "buybacks",
    kind: "duration",
    unit: "money",
    concepts: [g("PaymentsForRepurchaseOfCommonStock")],
    positive: true,
  },
  {
    field: "dividends",
    kind: "duration",
    unit: "money",
    concepts: [
      g("PaymentsOfDividends"),
      g("PaymentsOfDividendsCommonStock"),
      g("PaymentsOfOrdinaryDividends"),
    ],
    positive: true,
  },
  {
    field: "stock_comp",
    kind: "duration",
    unit: "money",
    concepts: [g("ShareBasedCompensation"), g("AllocatedShareBasedCompensationExpense")],
  },
  {
    field: "cash",
    kind: "instant",
    unit: "money",
    concepts: [
      g("CashAndCashEquivalentsAtCarryingValue"),
      g("Cash"),
      g(ALL_CASH),
    ],
    fits: isCashLine,
    lastResort: { concept: g(ALL_CASH), less: lockedInside },
  },
  {
    field: "short_term_investments",
    kind: "instant",
    unit: "money",
    concepts: [
      g("MarketableSecuritiesCurrent"),
      g("ShortTermInvestments"),
      g("AvailableForSaleSecuritiesDebtSecuritiesCurrent"),
      g("DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent"),
      // It leaves out shares of other companies, which NVIDIA now shows on a line of their own.
      g("DebtSecuritiesCurrent"),
      g("OtherShortTermInvestments"),
    ],
    fits: isInvestmentLine,
  },
  {
    field: "shares_diluted",
    kind: "duration",
    unit: "shares",
    concepts: [g("WeightedAverageNumberOfDilutedSharesOutstanding")],
    // McDonald's gives 716.4 where it means millions. Profit divided by profit per share tells the size.
    fits: (value, _, beside) => {
      const profit = beside("NetIncomeLoss");
      const perShare = beside("EarningsPerShareDiluted");
      if (!profit || !perShare || value <= 0) return true;
      const ratio = Math.abs(profit / perShare) / value;
      return ratio < 500 && ratio > 1 / 500;
    },
  },
  {
    // The shares that were there, on average over the year. The page follows this count: the one above also counts
    // shares that may still come, and those are left out of it in a year with a loss.
    field: "shares_basic",
    kind: "duration",
    unit: "shares",
    concepts: [
      g("WeightedAverageNumberOfSharesOutstandingBasic"),
      g("WeightedAverageNumberOfShareOutstandingBasicAndDiluted"),
    ],
    fits: (value, _, beside) => {
      const profit = beside("NetIncomeLoss");
      const perShare = beside("EarningsPerShareBasic");
      if (!profit || !perShare || value <= 0) return true;
      const ratio = Math.abs(profit / perShare) / value;
      return ratio < 500 && ratio > 1 / 500;
    },
  },
  {
    field: "equity",
    kind: "instant",
    unit: "money",
    concepts: [
      g("StockholdersEquity"),
      g("StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"),
    ],
    lastResort: { concept: g("StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest") },
  },
  { field: "total_assets", kind: "instant", unit: "money", concepts: [g("Assets")] },
  {
    field: "profit_of_others",
    kind: "duration",
    unit: "money",
    concepts: [g("NetIncomeLossAttributableToNoncontrollingInterest"), ...OTHER_OWNERS.map(g)],
  },
  {
    field: "deposits_owed",
    kind: "instant",
    unit: "money",
    concepts: [g("Deposits"), g("DepositLiabilityCurrent"), g("InterestBearingDepositLiabilities")],
  },
  {
    field: "inventory",
    kind: "instant",
    unit: "money",
    concepts: [g("InventoryNet"), g("InventoryNetOfAllowancesCustomerAdvancesAndProgressBillings")],
  },
  {
    field: "receivables",
    kind: "instant",
    unit: "money",
    concepts: [g("AccountsReceivableNetCurrent"), g("ReceivablesNetCurrent")],
  },
];

/** Used when a report has no capex under the usual names. Not in the list above: that is also read without `fits`. */
export const OTHER_PLANT_FIELD: FieldSpec = {
  field: "capex",
  kind: "duration",
  unit: "money",
  concepts: [g(OTHER_PLANT), g(OTHER_PRODUCTIVE)],
  positive: true,
  fits: (_value, name, beside) =>
    ![OTHER_PLANT, ...PLANT_PARTS].some((part) => part !== name && beside(part)),
};

const IFRS_COMMON_PROFIT = "ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntity";
const IFRS_OTHERS = "ProfitLossAttributableToNoncontrollingInterests";
const IFRS_OTHERS_SHOWN = [
  "ProfitLossFromContinuingOperationsAttributableToNoncontrollingInterests",
  "ComprehensiveIncomeAttributableToNoncontrollingInterests",
];

/** Sales under a name for one kind of sales are all of them when the same report shows no other kind next to them. */
function isAllIfrsSales(value: number, name: string, beside: Beside): boolean {
  if (name === "Revenue") return true;
  // A small line of a bank (BBVA, Santander Brasil): it keeps more of its interest, or earns more, than that.
  const more = ["InterestRevenueExpense", "ProfitLossBeforeTax", "ProfitLoss"];
  if (more.some((one) => (beside(i(one)) ?? 0) > value)) return false;
  // Suncor gives them with the part of its oil that is the state's one year, and without it the next: its own list of
  // costs leaves that part out. Elsewhere it is a cost like any other (Eni, AngloGold, Teck).
  if (beside(i("RoyaltyExpense")) && beside(i("ExpenseByNature")) && !beside(i("CostOfSales"))) return false;
  if (name === "RevenueAndOperatingIncome") return true;
  const others = [
    "Revenue",
    "RevenueAndOperatingIncome",
    "RevenueFromRenderingOfServices",
    "RevenueFromInterest",
    "InterestRevenueCalculatedUsingEffectiveInterestMethod",
    "InsuranceRevenue",
  ];
  return !others.some((other) => (beside(i(other)) ?? 0) > value * 0.1);
}

// IFRS filers (20-F with the ifrs-full taxonomy). Only the plain equivalents are mapped. Debt, short-term
// investments and the gross-profit fallback are left out on purpose (IFRS names and scopes differ too much to
// add up safely), so a pack from these facts lists "ifrs_mapping" in missing.
export const IFRS_FIELDS: FieldSpec[] = [
  {
    field: "revenue",
    kind: "duration",
    unit: "money",
    concepts: [
      i("Revenue"),
      // TotalEnergies' "Sales", UBS's "Total revenues" and Sanofi's "Net sales".
      i("RevenueFromContractsWithCustomers"),
      i("RevenueAndOperatingIncome"),
      i("RevenueFromSaleOfGoods"),
    ],
    fits: isAllIfrsSales,
  },
  { field: "gross_profit", kind: "duration", unit: "money", concepts: [i("GrossProfit")] },
  {
    field: "operating_income",
    kind: "duration",
    unit: "money",
    concepts: [i("ProfitLossFromOperatingActivities")],
  },
  { field: "pretax_income", kind: "duration", unit: "money", concepts: [i("ProfitLossBeforeTax")] },
  {
    field: "income_tax",
    kind: "duration",
    unit: "money",
    concepts: [i("IncomeTaxExpenseContinuingOperations")],
  },
  {
    field: "net_income",
    kind: "duration",
    unit: "money",
    // The last one is after the dividends on preferred shares (Toronto-Dominion).
    concepts: [i("ProfitLossAttributableToOwnersOfParent"), i("ProfitLoss"), i(IFRS_COMMON_PROFIT)],
    // IAMGOLD's newer report shows that others have a part, not how much.
    fits: (_, name, beside) =>
      name !== "ProfitLoss" || beside(i(IFRS_OTHERS)) !== undefined ||
      beside(i(IFRS_COMMON_PROFIT)) === undefined ||
      !IFRS_OTHERS_SHOWN.some((one) => beside(i(one))),
    less: (_, name, beside) => (name === "ProfitLoss" ? beside(i(IFRS_OTHERS)) ?? 0 : 0),
  },
  {
    field: "eps_diluted",
    kind: "duration",
    unit: "per_share",
    concepts: [
      i("DilutedEarningsLossPerShare"),
      i("BasicAndDilutedEarningsLossPerShare"),
      i("DilutedEarningsLossPerShareFromContinuingOperations"),
    ],
    // Shell gives only the last name. It is the figure beside a profit and a number of shares that lead to it: a bank
    // also takes off what it pays on some of its bonds (BBVA). Pearson's 43.7 pounds for 2020 are pence.
    fits: (value, name, beside) => {
      const names = [IFRS_COMMON_PROFIT, "ProfitLossAttributableToOwnersOfParent", "ProfitLoss"];
      const profit = names.flatMap((one) => beside(i(one)) ?? [])[0];
      const inPence = (value * (sharesOf(beside) ?? 0)) / (profit || Infinity);
      return name === "DilutedEarningsLossPerShare"
        ? Math.abs(inPence - 100) > 10
        : isProfitByShares(value, profit, sharesOf(beside), 0.05);
    },
  },
  {
    field: "operating_cash_flow",
    kind: "duration",
    unit: "money",
    concepts: [i("CashFlowsFromUsedInOperatingActivities")],
  },
  {
    field: "capex",
    kind: "duration",
    unit: "money",
    concepts: [
      i("PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"),
      i("PurchaseOfPropertyPlantAndEquipment"),
      // One line for plants and software together (SAP), as NVIDIA prints it too.
      i(
        "PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets",
      ),
    ],
    positive: true,
  },
  {
    field: "dividends",
    kind: "duration",
    unit: "money",
    concepts: [
      // Toyota: without what its subsidiaries pay to their other owners.
      i("DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities"),
      i("DividendsPaidClassifiedAsFinancingActivities"),
      i("DividendsPaid"),
    ],
    positive: true,
  },
  { field: "cash", kind: "instant", unit: "money", concepts: [i("CashAndCashEquivalents")] },
  {
    field: "equity",
    kind: "instant",
    unit: "money",
    concepts: [i("EquityAttributableToOwnersOfParent"), i("Equity")],
    lastResort: { concept: i("Equity") },
  },
  { field: "total_assets", kind: "instant", unit: "money", concepts: [i("Assets")] },
  { field: "inventory", kind: "instant", unit: "money", concepts: [i("Inventories")] },
  { field: "shares_basic", kind: "duration", unit: "shares", concepts: [i("WeightedAverageShares")] },
  {
    field: "receivables",
    kind: "instant",
    unit: "money",
    concepts: [i("CurrentTradeReceivables"), i("TradeAndOtherCurrentReceivables")],
  },
];
