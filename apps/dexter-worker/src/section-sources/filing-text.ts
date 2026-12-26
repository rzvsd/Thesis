// The words of the company's newest report: the management discussion of a 10-K, 10-Q or 20-F, from its HTML on
// sec.gov. Used as the source of the Management Commentary text and for the reasons behind the numbers.
// Reports differ a lot in layout. When the part is not found, there is no text: never a guess.
import { SecClient, type SecClientOptions } from "../fact-pack/sec-client";
import { logWarn } from "../logging";
import type { FactPack } from "../fact-pack/types";
import { readFilingText, type FilingText } from "./filing-html";

export * from "./filing-html";

/** The newest report's text, or null when there is no document or the request failed. Never throws. */
export async function fetchFilingText(
  pack: FactPack,
  options: SecClientOptions & { timeBoxMs?: number },
  jobId?: string
): Promise<FilingText | null> {
  const filing = pack.latest_filing;
  if (!filing?.url || !/\.html?$/i.test(filing.url) || filing.url.endsWith("-index.htm")) return null;
  const { timeBoxMs = 20_000, ...clientOptions } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeBoxMs);
  try {
    const client = new SecClient({ retries: 1, ...clientOptions, signal: controller.signal });
    return readFilingText(await client.getText(filing.url), filing.form);
  } catch (error) {
    logWarn("Filing text unavailable", {
      job_id: jobId,
      ticker: pack.ticker,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown"
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
