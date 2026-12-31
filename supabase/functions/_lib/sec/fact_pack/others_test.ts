// The company's own profit where others own units of its partnership (fields.ts, partOfOthers). The same cases as in
// apps/dexter-worker/tests/fact-pack/mapping.test.ts, on the copy the server runs.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { partOfOthers } from "./fields.ts";

const M = 1_000_000;
const said = (given: Record<string, number>) => (name: string) => given[name];

Deno.test("others: the part of the unit holders is taken off where the report confirms it", () => {
  // American Homes 4 Rent, 2025.
  const homes = {
    IncomeLossAttributableToNoncontrollingInterest: 60.418 * M,
    PreferredStockDividendsIncomeStatementImpact: 13.944 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 439.03 * M,
  };
  assertEquals(partOfOthers(513.392 * M, "ProfitLoss", said(homes)), 60.418 * M);
  // Equity LifeStyle gives all of the profit under both names.
  const parks = {
    ProfitLoss: 402.061 * M,
    NoncontrollingInterestInNetIncomeLossOperatingPartnershipsRedeemable: 15.553 * M,
    RedeemablePreferredStockDividends: 0.016 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 386.492 * M,
  };
  assertEquals(partOfOthers(402.061 * M, "NetIncomeLoss", said(parks)), 15.553 * M);
  // CubeSmart: two parts count together.
  const cube = {
    NoncontrollingInterestInNetIncomeLossOperatingPartnershipsRedeemable: 2.159 * M,
    NoncontrollingInterestInNetIncomeLossOtherNoncontrollingInterestsRedeemable: -1.454 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 391.18 * M,
  };
  assert(Math.abs(partOfOthers(391.885 * M, "ProfitLoss", said(cube)) - 0.705 * M) < 1);
});

Deno.test("others: nothing is taken off where the sum does not fit or the profit is the company's own", () => {
  const other = {
    IncomeLossAttributableToNoncontrollingInterest: 60 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 500 * M,
  };
  assertEquals(partOfOthers(513 * M, "ProfitLoss", said(other)), 0);
  const own = {
    ProfitLoss: 540 * M,
    NoncontrollingInterestInNetIncomeLossOperatingPartnershipsRedeemable: 7 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 513 * M,
  };
  assertEquals(partOfOthers(527 * M, "NetIncomeLoss", said(own)), 0);
  const bank = {
    ProfitLoss: 100 * M,
    DividendsPreferredStock: 5 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 95 * M,
  };
  assertEquals(partOfOthers(100 * M, "NetIncomeLoss", said(bank)), 0);
});
