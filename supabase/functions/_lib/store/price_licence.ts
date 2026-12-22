// Share prices may only be shown, or used in what people see, with a licence that covers it (DECISIONS D8). The one
// price source, Massive's free plan, is for personal use only. So prices stay stored but no feature reads them, until
// the owner has a licence and sets PRICE_DISPLAY_LICENSED=true on the api.
import { env } from "../../_shared/env.ts";

export function pricesLicensed(): boolean {
  return env("PRICE_DISPLAY_LICENSED")?.trim().toLowerCase() === "true";
}
