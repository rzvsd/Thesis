// Fund prices from IEX's free historical files (DECISIONS D8). IEX lets others show them for free with its credit line
// and a link to its terms. If IEX ever objects, one switch takes them out everywhere: set the api secret IEX_FUNDS=off.
// Then nothing new is stored, the jobs download nothing, a new Pulse is written without them, and stored issues are
// shown without the rows and sentences that rest on them (_lib/reports/fund_rows.ts).
import { env } from "../../_shared/env.ts";

export const IEX_CREDIT = "Data provided for free by IEX";
export const IEX_TERMS_URL = "https://www.iex.io/legal/hist-data-terms";

export function fundPricesOn(): boolean {
  return env("IEX_FUNDS")?.trim().toLowerCase() !== "off";
}
