// The number check (DECISIONS D22): after the pack is built and before anything is written from it, its figures are set
// against the statements the company printed. Figures that differ leave the pack. Never throws: without a check the pack
// says so, and the server decides what that means.
import { logInfo, logWarn } from "../logging.ts";
import {
  checkPack,
  type Restated,
  uncheckedBecause,
  withoutDifferent
} from "../../../../supabase/functions/_lib/figure_check/check.ts";
import { hasContactAddress } from "../../../../supabase/functions/_lib/figure_check/reports.ts";
import { SecClient, type SecClientOptions } from "./sec-client.ts";
import type { FactPack } from "./types.ts";

export const CHECK_TIME_BOX_MS = 60_000;

export interface CheckStepInput {
  jobId?: string;
  restated: Restated[];
  clientOptions: SecClientOptions;
  timeBoxMs?: number;
}

export async function checkFactPack(pack: FactPack, input: CheckStepInput): Promise<FactPack> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeBoxMs ?? CHECK_TIME_BOX_MS);
  const client = new SecClient({ retries: 1, ...input.clientOptions, signal: controller.signal });
  try {
    const check = await checkPack(pack, {
      read: (url) => client.getText(url),
      restated: input.restated,
      isOver: () => controller.signal.aborted,
      ...(hasContactAddress(input.clientOptions.userAgent) ? {} : { blocked: "no_contact_address" })
    });
    logInfo("Fact pack checked against the printed reports", {
      job_id: input.jobId,
      ticker: pack.ticker,
      done: check.done,
      why: check.why,
      reports: check.reports.length,
      ...check.counts,
      different: check.figures.filter((one) => one.status === "different").map((one) => `${one.period} ${one.field}`),
      sec_requests: client.requestCount
    });
    return withoutDifferent(pack, check);
  } catch (error) {
    logWarn("Fact pack check failed", {
      job_id: input.jobId,
      ticker: pack.ticker,
      reason: error instanceof Error ? error.message.slice(0, 200) : "unknown"
    });
    return { ...pack, check: uncheckedBecause("failed") };
  } finally {
    clearTimeout(timer);
  }
}
