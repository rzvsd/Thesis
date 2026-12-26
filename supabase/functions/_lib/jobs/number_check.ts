// The server's side of the number check (DECISIONS D22). The runner checks a Deep Dive before it hands it in; here the
// same rule decides again, because only the server knows who has to pay.
import { type CheckablePack } from "../figure_check/types.ts";
import { REFUSAL_OPENING, refusalIn, STRICTNESS, verdict } from "../figure_check/rule.ts";
import { apiError } from "../../_shared/http.ts";
import { parsePeriod, periodName } from "../reports/period.ts";
import { readFactPack } from "../reports/deep_dive_v2/fact_pack.ts";
import type { ArtifactStore } from "./artifacts.ts";
import type { AnalysisReport, JobRecord, ReportRecord } from "./types.ts";
import { analysedPeriod, isBefore, type JobsDeps, namesOf, periodNotAvailable } from "./service.ts";

// Why this Deep Dive may not be delivered, in words the reader may see. Undefined: it may.
export function reasonToRefuse(job: JobRecord, report: AnalysisReport, priced: boolean): string | undefined {
  if (job.period && parsePeriod(analysedPeriod(report)) !== job.period) {
    return `The Deep Dive is not on ${periodName(job.period)}. Please try again.`;
  }
  if (report.type !== "deep_dive") return undefined;
  const { ok, message } = verdict(packOf(report), { strictness: STRICTNESS, priced });
  return ok ? undefined : message;
}

// A stored report can be from before the check, or from when the company was free: that one is not sold.
export async function maySell(artifacts: ArtifactStore, stored: ReportRecord): Promise<boolean> {
  const report = await artifacts.readReport(stored.artifactKey);
  return !!report && verdict(packOf(report), { strictness: STRICTNESS, priced: true }).ok;
}

const TRY_AGAIN_MS = 24 * 3_600_000;

// Nobody is asked to pay for a Deep Dive that the check refused the last time. That ends with a new report of the company,
// with a change of our rules (FIGURES_FIXED_AT), or when somebody who had paid already gets one. A report that could not
// be opened is no proof against the numbers: a day later it may be tried again. `names`: the names the Deep Dive can have
// been asked for by; undefined is the newest one.
export async function refusedBefore(
  deps: Pick<JobsDeps, "store" | "config" | "newestReportFiledAt" | "now">,
  ticker: string,
  names: Array<string | undefined>,
): Promise<Response | undefined> {
  const last = await deps.store.findLastJudgedRun(ticker, names, REFUSAL_OPENING);
  const kind = last?.status === "failed" ? refusalIn(last.errorMessage) : undefined;
  if (!last || !kind) return undefined;
  const at = last.completedAt ?? last.createdAt;
  if (isBefore(at, deps.config.figuresFixedAt)) return undefined;
  const now = (deps.now ?? (() => new Date()))().getTime();
  if (kind === "not_opened" && now - Date.parse(at) >= TRY_AGAIN_MS) return undefined;
  // It was about the newest report of that day.
  if (!last.period && isBefore(at, await deps.newestReportFiledAt(ticker))) return undefined;
  const why = kind === "not_opened"
    ? "the company's report can't be opened at the SEC. Try again tomorrow."
    : "we could not confirm its main numbers in the company's report.";
  return apiError(403, "deep_dive_not_available", `This Deep Dive is not for sale now: ${why}`);
}

// The same questions as POST /jobs asks before a payment, for the screen that sells. Undefined: it may be offered.
export async function notOffered(
  deps: JobsDeps,
  ticker: string,
  period: string | undefined,
): Promise<Response | undefined> {
  const known = await deps.periods(ticker);
  if (period && !known.stale && !known.has(period)) return periodNotAvailable(ticker, period);
  if (!deps.sales.priced(ticker)) return undefined;
  return await refusedBefore(deps, ticker, (await namesOf(deps, ticker, period, known)).names);
}

// A pack whose check has another shape than ours counts as not checked.
function packOf(report: AnalysisReport): CheckablePack | null {
  const pack = readFactPack(report);
  if (!pack) return null;
  const check = pack.check;
  const isOurs = check?.version === 1 && Array.isArray(check.figures) && check.figures.every((one) => !!one);
  return isOurs ? pack : { ...pack, check: undefined };
}
