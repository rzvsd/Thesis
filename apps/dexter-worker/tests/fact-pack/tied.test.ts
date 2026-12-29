import assert from "node:assert/strict";
import test from "node:test";
import { g } from "../../src/fact-pack/fields.ts";
import { type BalanceDay, tiedDay } from "../../src/fact-pack/tied.ts";

const M = 1e6;
/** What one report gives for a day, in millions, and the day as its totals prove it. */
const day = (given: Record<string, [number, string]>, report: Record<string, number>) => {
  const amounts = Object.fromEntries(
    Object.entries(given).map(([field, [value, name]]) => [
      field,
      { value: value * M, concept: name.split(" + ").map(g).join(" + ") }
    ])
  ) as BalanceDay;
  const out = tiedDay(amounts, (name) => (report[name] === undefined ? undefined : report[name] * M));
  const of = (field: keyof BalanceDay) => (out[field] ? out[field].value / M : undefined);
  return [of("cash"), of("short_term_investments"), of("debt_total")];
};

test("tied: Target's investments are inside its one line of cash", () => {
  const report = {
    CashCashEquivalentsAndShortTermInvestments: 5488,
    CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents: 5488,
    ShortTermInvestments: 4611,
    InventoryNet: 12304,
    OtherAssetsCurrent: 2213,
    AssetsCurrent: 20005
  };
  const given: Record<string, [number, string]> = {
    cash: [5488, "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"],
    short_term_investments: [4611, "ShortTermInvestments"]
  };
  assert.deepEqual(day(given, report), [5488, undefined, undefined]);
});

test("tied: Coca-Cola has two lines of investments", () => {
  const report = {
    CashAndCashEquivalentsAtCarryingValue: 7309,
    CashCashEquivalentsAndShortTermInvestments: 15631,
    OtherShortTermInvestments: 8322,
    MarketableSecuritiesCurrent: 4269,
    AssetsCurrent: 33395
  };
  const given: Record<string, [number, string]> = {
    cash: [7309, "CashAndCashEquivalentsAtCarryingValue"],
    short_term_investments: [4269, "MarketableSecuritiesCurrent"]
  };
  assert.deepEqual(day(given, report), [7309, 12591, undefined]);
});

test("tied: an amount from a note leaves when the lines make the total without it", () => {
  const lines = {
    CashAndCashEquivalentsAtCarryingValue: 100,
    AccountsReceivableNetCurrent: 50,
    InventoryNet: 30,
    OtherAssetsCurrent: 21
  };
  const given: Record<string, [number, string]> = {
    cash: [100, "CashAndCashEquivalentsAtCarryingValue"],
    short_term_investments: [17, "ShortTermInvestments"]
  };
  assert.deepEqual(day(given, { ...lines, ShortTermInvestments: 17, AssetsCurrent: 201 }), [100, undefined, undefined]);
  // It is a line where the total needs it, and stays where nothing can be proved.
  assert.deepEqual(day(given, { ...lines, ShortTermInvestments: 17, AssetsCurrent: 218 }), [100, 17, undefined]);
  assert.deepEqual(day(given, { ...lines, ShortTermInvestments: 17, AssetsCurrent: 999 }), [100, 17, undefined]);
  // The name of a line we do not read is found by the total.
  assert.deepEqual(day({ cash: given.cash! }, { ...lines, Investments: 44, AssetsCurrent: 245 }), [100, 44, undefined]);
});

test("tied: commercial paper inside the debt due within a year counts once (Union Pacific)", () => {
  const report = {
    AccountsPayableAndAccruedLiabilitiesCurrent: 3842,
    LongTermDebtAndCapitalLeaseObligations: 31648,
    LongTermDebtAndCapitalLeaseObligationsCurrent: 1678,
    CommercialPaper: 200,
    LiabilitiesCurrent: 5520
  };
  const names = "LongTermDebtAndCapitalLeaseObligations + LongTermDebtAndCapitalLeaseObligationsCurrent + CommercialPaper";
  assert.deepEqual(day({ debt_total: [33526, names] }, report), [undefined, undefined, 33326]);
  // Where the total holds both, both count.
  const apart = { ...report, LiabilitiesCurrent: 5720, AccountsPayableCurrent: 3842 };
  delete (apart as Partial<typeof report>).AccountsPayableAndAccruedLiabilitiesCurrent;
  assert.deepEqual(day({ debt_total: [33526, names] }, apart), [undefined, undefined, 33526]);
});

test("tied: the year's own report says what the cash was, not a later one without a part sold since", () => {
  assert.deepEqual(
    day({ cash: [7102, "CashAndCashEquivalentsAtCarryingValue"] }, { CashAndCashEquivalentsAtCarryingValue: 8098 }),
    [8098, undefined, undefined]
  );
});
