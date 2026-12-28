// What a Deep Dive is sold as in Google Play (DECISIONS D9, D34). The prices themselves are only in the Play Console.
// The second and later Deep Dives on a company, each on newer results than the ones the person has, can have their own price
// to try out: only while DEEP_DIVE_UPDATE_PRICES=on, which needs both products in the Play Console first.
import { env } from "../../_shared/env.ts";
import { comparePeriods } from "../reports/period.ts";

// Can be bought again for another company or period, like the other two.
export const DEEP_DIVE_PRODUCT_ID = "deep_dive";
export const UPDATE_QUARTER_PRODUCT_ID = "deep_dive_update_quarter";
export const UPDATE_YEAR_PRODUCT_ID = "deep_dive_update_year";

export type ProductId =
  | typeof DEEP_DIVE_PRODUCT_ID
  | typeof UPDATE_QUARTER_PRODUCT_ID
  | typeof UPDATE_YEAR_PRODUCT_ID;

const ALL: readonly string[] = [DEEP_DIVE_PRODUCT_ID, UPDATE_QUARTER_PRODUCT_ID, UPDATE_YEAR_PRODUCT_ID];

// Nothing sent: an app from before the update prices.
export function productOf(value: unknown): ProductId | undefined {
  if (value === undefined || value === null) return DEEP_DIVE_PRODUCT_ID;
  return typeof value === "string" && ALL.includes(value) ? value as ProductId : undefined;
}

export function updatePricesOpen(): boolean {
  return env("DEEP_DIVE_UPDATE_PRICES")?.trim().toLowerCase() === "on";
}

// What `period` is for a person who has Deep Dives on the `held` periods of the company. An update is newer than all of them;
// an older period, or one they have already, is not.
export function productFor(period: string | undefined, held: string[]): ProductId {
  const isUpdate = period !== undefined && held.length > 0 &&
    held.every((one) => (comparePeriods(period, one) ?? 0) > 0);
  if (!isUpdate) return DEEP_DIVE_PRODUCT_ID;
  return period.endsWith("-FY") ? UPDATE_YEAR_PRODUCT_ID : UPDATE_QUARTER_PRODUCT_ID;
}
