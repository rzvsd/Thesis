// The pipeline's fact-pack step: build the pack within a time box, check it against the printed reports, then send its
// rows to the API.
// Runs in fixture mode too (SEC data is free). Never throws; a failure or a timeout means no fact_pack.
import { logWarn } from "../logging.ts";
import { buildFactPack, type BuildFactPackDeps } from "./build.ts";
import { checkFactPack } from "./check-step.ts";
import { readCustomers } from "./customers.ts";
import { postFinancialsIngest } from "./ingest.ts";
import { readReports } from "./read-step.ts";
import type { Conclude } from "../../../../supabase/functions/_lib/reading/whole.ts";
import type { FetchLike } from "./sec-client.ts";
import type { FactPack } from "./types.ts";
import type { Restated } from "../../../../supabase/functions/_lib/figure_check/check.ts";

export const FACT_PACK_TIME_BOX_MS = 25_000;

export interface FactPackStepConfig {
  factPackEnabled: boolean;
  secUserAgent?: string;
  financialsIngestUrl?: string;
  financialsIngestToken?: string;
  /** The AI that reads the yearly reports. Absent: they are not read. */
  reportReader?: { key: string; model: string };
}

export interface FactPackStepDeps {
  /** fetch for SEC requests (tests pass a fake). */
  secFetch?: FetchLike;
  /** fetch for the ingest call (tests pass a fake). */
  ingestFetch?: FetchLike;
  timeBoxMs?: number;
  checkTimeBoxMs?: number;
  /** fetch for the AI (tests pass a fake). */
  aiFetch?: typeof fetch;
  /** The finished sentences of the page, for the last reader (DECISIONS D40). */
  conclude?: Conclude;
  /** Extra SEC client options (tests turn the throttle and backoff off). */
  build?: Omit<BuildFactPackDeps, "jobId" | "period">;
}

export async function runFactPackStep(
  input: { ticker: string; jobId?: string; period?: string },
  config: FactPackStepConfig,
  deps: FactPackStepDeps = {}
): Promise<FactPack | null> {
  if (!config.factPackEnabled || !input.ticker.trim()) return null;
  const controller = new AbortController();
  const timeBoxMs = deps.timeBoxMs ?? FACT_PACK_TIME_BOX_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      deps.build?.onSecDown?.();
      logWarn("Fact pack timed out", { job_id: input.jobId, ticker: input.ticker, time_box_ms: timeBoxMs });
      resolve(null);
    }, timeBoxMs);
  });
  const clientOptions = {
    userAgent: config.secUserAgent,
    ...(deps.secFetch ? { fetchImpl: deps.secFetch } : {}),
    ...deps.build?.clientOptions
  };
  let restated: Restated[] = [];
  let documents = new Map<string, string>();
  const build = buildFactPack(input.ticker, {
    ...deps.build,
    jobId: input.jobId,
    ...(input.period ? { period: input.period } : {}),
    onRestated: (list) => {
      restated = list;
    },
    onDocuments: (found) => {
      documents = found;
    },
    clientOptions: { ...clientOptions, signal: controller.signal }
  });
  const built = await Promise.race([build, timeout]);
  clearTimeout(timer);
  if (!built) return null;
  const checked = await checkFactPack(built, {
    jobId: input.jobId,
    restated,
    clientOptions,
    timeBoxMs: deps.checkTimeBoxMs
  });
  const customers = await readCustomers(checked, { jobId: input.jobId, clientOptions });
  const reading = config.reportReader
    ? await readReports(checked, {
        jobId: input.jobId,
        clientOptions,
        documents,
        conclude: deps.conclude,
        ai: { ...config.reportReader, ...(deps.aiFetch ? { request: deps.aiFetch } : {}) }
      })
    : null;
  const pack: FactPack = { ...checked, customers, ...(reading ? { reading } : config.reportReader ? { reading_failed: true as const } : {}) };

  // An older period must not become what the server knows as the company's newest numbers.
  if (!pack.as_of?.older && config.financialsIngestUrl && config.financialsIngestToken) {
    await postFinancialsIngest(
      pack,
      {
        baseUrl: config.financialsIngestUrl,
        token: config.financialsIngestToken,
        ...(deps.ingestFetch ? { fetchImpl: deps.ingestFetch } : {})
      },
      input.jobId
    );
  }
  return pack;
}
