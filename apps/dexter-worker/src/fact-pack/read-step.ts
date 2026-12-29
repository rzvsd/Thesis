// The reading step (DECISIONS D39): an AI reads the yearly reports behind the pack for one-time events and for what the
// company sells; fixed code checks every sentence. Off unless DEXTER_READ_REPORTS=true: it costs money. Never throws:
// without a reading the pack has none, and the Deep Dive says nothing about it.
import { logInfo, logWarn } from "../logging.ts";
import { hasContactAddress } from "../../../../supabase/functions/_lib/figure_check/reports.ts";
import { newAi } from "../../../../supabase/functions/_lib/reading/ai.ts";
import { type PackReading, readPack } from "../../../../supabase/functions/_lib/reading/pack.ts";
import { filingHtmlToText } from "../section-sources/filing-html.ts";
import { SecClient, type SecClientOptions } from "./sec-client.ts";
import type { FactPack } from "./types.ts";

export const READ_TIME_BOX_MS = 300_000;
/** The most the reading of one Deep Dive may cost. Three reports take 2 to 3 cents. */
const MAX_USD = 0.15;
/** A yearly report has up to 15 megabytes. */
const PAGE_TIMEOUT_MS = 30_000;

export interface ReadStepInput {
  jobId?: string;
  clientOptions: SecClientOptions;
  /** Where each filed report stands, by its number. */
  documents: Map<string, string>;
  ai: { key: string; model: string; request?: typeof fetch };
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
      readPack(pack, {
        textOf: async (accession) => {
          const url = input.documents.get(accession);
          return url && /\.html?$/i.test(url) ? { text: filingHtmlToText(await client.getText(url)), url } : undefined;
        },
        // After the time is up nothing new is asked, so nothing more is paid.
        ask: (prompt) => (controller.signal.aborted ? Promise.resolve(null) : ask(prompt))
      }),
      timeout
    ]);
    logInfo("Reports read for one-time events", {
      job_id: input.jobId,
      ticker: pack.ticker,
      done: reading !== null,
      timed_out: controller.signal.aborted,
      reports: reading?.reports.length ?? 0,
      events: reading?.events.length ?? 0,
      questions: meter.calls,
      cost_usd: Number(meter.spent.toFixed(4))
    });
    return reading;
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
