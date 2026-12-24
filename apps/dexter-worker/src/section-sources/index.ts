// The sources of the AI texts for one run: the fact pack, the quarters and balance sheets of the SEC company facts,
// and the words of the newest report.
import type { CompanyFactsJson } from "../fact-pack/companyfacts";
import type { FactPackStepDeps } from "../fact-pack/step";
import type { FactPack } from "../fact-pack/types";
import { timeRunStep } from "../llm-usage";
import { logWarn } from "../logging";
import { buildSectionSources, type SectionSource } from "./fact-sheet";
import { fetchFilingText } from "./filing-text";

export type { SectionSource } from "./fact-sheet";
export { writeSourcedSection } from "./section-writer";

/** Sources by section id. Never throws; without a fact pack there are no sources, so no AI texts. */
export async function loadSectionSources(
  pack: FactPack | null,
  companyFacts: CompanyFactsJson | null,
  options: { secUserAgent?: string; jobId?: string; deps?: FactPackStepDeps }
): Promise<Map<string, SectionSource>> {
  if (!pack) return new Map();
  const { secUserAgent, jobId, deps } = options;
  const filingText = await timeRunStep(
    "filing_text",
    () =>
      fetchFilingText(
        pack,
        {
          userAgent: secUserAgent,
          ...(deps?.secFetch ? { fetchImpl: deps.secFetch } : {}),
          ...deps?.build?.clientOptions
        },
        jobId
      ),
    (text) => (text?.discussion ? "ok" : text ? "no_discussion" : "unavailable")
  );
  try {
    return buildSectionSources({ pack, companyFacts, filingText });
  } catch (error) {
    logWarn("Section sources could not be built", {
      job_id: jobId,
      ticker: pack.ticker,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown"
    });
    return new Map();
  }
}
