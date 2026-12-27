// How much of its sales the company makes with its largest customers, read from the newest yearly report itself (DECISIONS
// D24): the SEC's data file does not have it. Never throws: a report that cannot be read is "unknown".
import { logInfo, logWarn } from "../logging.ts";
import { customersIn } from "../../../../supabase/functions/_lib/before_buy/customers.ts";
import { hasContactAddress } from "../../../../supabase/functions/_lib/figure_check/reports.ts";
import { filingHtmlToText } from "../section-sources/filing-html.ts";
import { SecClient, type SecClientOptions } from "./sec-client.ts";
import type { FactPack, PackCustomers } from "./types.ts";

export const CUSTOMERS_TIME_BOX_MS = 20_000;
/** Below this a report does not have to name anybody, and we say nothing. */
const LARGE = 10;

export async function readCustomers(
  pack: FactPack,
  input: { jobId?: string; clientOptions: SecClientOptions; timeBoxMs?: number }
): Promise<PackCustomers> {
  const year = pack.annual[pack.annual.length - 1];
  const report = [...(pack.latest_filing ? [pack.latest_filing] : []), ...pack.filings].find(
    (filing) => filing.accession === year?.accession
  );
  // Reports are only opened with a contact address, and not again right after the SEC refused the number check.
  if (!hasContactAddress(input.clientOptions.userAgent) || pack.check?.why === "sec_refused") return { status: "unknown" };
  // Without the name of the document the link leads to the folder of the report.
  if (!year || !report?.url || !/\.html?$/i.test(report.url)) return { status: "unknown" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeBoxMs ?? CUSTOMERS_TIME_BOX_MS);
  try {
    const client = new SecClient({ retries: 1, ...input.clientOptions, signal: controller.signal });
    const html = await client.getText(report.url);
    const found = customersIn(html, filingHtmlToText(html), year.period_end);
    const shares = found.shares.map((share) => share.percent).filter((percent) => percent >= LARGE);
    const before = found.before[0]?.percent;
    logInfo("Largest customers read", {
      job_id: input.jobId,
      ticker: pack.ticker,
      shares: shares.length,
      none: found.none,
      from: found.from ?? undefined
    });
    if (shares.length > 0) {
      return {
        status: "found",
        period_end: year.period_end,
        shares,
        ...(before !== undefined && before >= LARGE ? { before } : {})
      };
    }
    return { status: found.none ? "none" : "unknown" };
  } catch (error) {
    logWarn("Largest customers could not be read", {
      job_id: input.jobId,
      ticker: pack.ticker,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown"
    });
    return { status: "unknown" };
  } finally {
    clearTimeout(timer);
  }
}
