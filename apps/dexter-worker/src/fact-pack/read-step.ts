// The reading step (DECISIONS D39): an AI reads the newest reports behind the pack for one-time events, for what the
// company sells and for its own reasons why the figures moved (D41); fixed code checks every sentence. A last reader holds the finished conclusions against the report (D40). Off unless DEXTER_READ_REPORTS=true: it costs money. Never throws:
// without a reading the pack has none, and the Deep Dive says nothing about it.
import { logInfo, logWarn } from "../logging.ts";
import { hasContactAddress } from "../../../../supabase/functions/_lib/figure_check/reports.ts";
import { newAi } from "../../../../supabase/functions/_lib/reading/ai.ts";
import type { PackReading } from "../../../../supabase/functions/_lib/reading/pack.ts";
import { type Conclude, readAndReview } from "../../../../supabase/functions/_lib/reading/whole.ts";
import { filingHtmlToText } from "../section-sources/filing-html.ts";
import { SecClient, type SecClientOptions } from "./sec-client.ts";
import type { FactPack } from "./types.ts";

export const READ_TIME_BOX_MS = 300_000;
/** The most the reading of one Deep Dive may cost. Two reports and the last reader take 2 to 4 cents. */
const MAX_USD = 0.15;
/** A yearly report has up to 15 megabytes. */
const PAGE_TIMEOUT_MS = 30_000;

export interface ReadStepInput {
  jobId?: string;
  clientOptions: SecClientOptions;
  /** Where each filed report stands, by its number. */
  documents: Map<string, string>;
  ai: { key: string; model: string; request?: typeof fetch };
  /** The finished sentences of the page. Without them nobody can review them, and the Deep Dive is not sold. */
  conclude?: Conclude;
  timeBoxMs?: number;
}

export async function readReports(pack: FactPack, input: ReadStepInput): Promise<PackReading | null> {
  if (!hasContactAddress(input.clientOptions.userAgent) || pack.check?.why === "sec_refused") return null;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, input.timeBoxMs ?? READ_TIME_BOX_MS);
  });
  const client = new SecClient({ retries: 1, timeoutMs: PAGE_TIMEOUT_MS, ...input.clientOptions, signal: controller.signal });
  const { ask, meter } = newAi({ ...input.ai, maxUsd: MAX_USD });
  try {
    const reading = await Promise.race([
      readAndReview(pack, {
        textOf: async (accession) => {
          const url = input.documents.get(accession);
          return url && /\.html?$/i.test(url) ? { text: filingHtmlToText(await client.getText(url)), url } : undefined;
        },
        // After the time is up nothing new is asked, so nothing more is paid.
        ask: (prompt) => (controller.signal.aborted ? Promise.resolve(null) : ask(prompt))
      }, input.conclude),
      timeout
    ]);
    logInfo("Reports read", {
      job_id: input.jobId,
      ticker: pack.ticker,
      done: reading !== null,
      timed_out: controller.signal.aborted,
      reports: reading?.reports.length ?? 0,
      events: reading?.events.length ?? 0,
      objections: reading?.review?.objections.length,
      reasons: reading?.reasons.length,
      questions: meter.calls,
      cost_usd: Number(meter.spent.toFixed(4))
    });
    // What was raised and not upheld is for the exam, not for a stored Deep Dive.
    return reading?.review ? { ...reading, review: { ...reading.review, dropped: [] } } : reading;
  } catch (error) {
    logWarn("Reports could not be read", {
      job_id: input.jobId,
      ticker: pack.ticker,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown"
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
