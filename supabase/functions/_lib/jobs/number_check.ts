// The server's side of the number check (DECISIONS D22). The runner checks a Deep Dive before it hands it in; here the
// same rule decides again, because only the server knows who has to pay.
import { type CheckablePack } from "../figure_check/types.ts";
import { type Refusal, REFUSAL_OPENING, refusalIn, STRICTNESS, verdict } from "../figure_check/rule.ts";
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

const WHY_NOT_SOLD: Record<Refusal, string> = {
  numbers: "we could not confirm its main numbers in the company's report.",
  not_opened: "the company's report can't be opened at the SEC. Try again tomorrow.",
  not_yet: "the SEC does not have the numbers of this report yet. Try again tomorrow.",
};

type Judge = Pick<JobsDeps, "store" | "artifacts" | "config" | "newestReportFiledAt" | "now">;

// What the check says of the last run when somebody has to pay. A Deep Dive that was delivered free can still be one that
// is not sold.
async function lastRefusal(deps: Judge, last: JobRecord): Promise<{ kind: Refusal; at: string } | undefined> {
  if (last.status === "failed") {
    const kind = refusalIn(last.errorMessage);
    return kind && { kind, at: last.completedAt ?? last.createdAt };
  }
  const stored = last.reportId ? await deps.store.getReport(last.reportId) : undefined;
  const report = stored && await deps.artifacts.readReport(stored.artifactKey);
  const pack = report ? packOf(report) : null;
  // From before the check: nothing is known against it.
  if (!pack?.check) return undefined;
  const { ok, message } = verdict(pack, { strictness: STRICTNESS, priced: true });
  const kind = ok ? undefined : refusalIn(message);
  return kind && { kind, at: pack.check.checked_at };
}

// Nobody is asked to pay for a Deep Dive that the check refused the last time. That ends with a new report of the company,
// with a change of our rules (FIGURES_FIXED_AT), or when somebody who had paid already gets one. A report that could not
// be opened is no proof against the numbers: a day later it may be tried again. `names`: the names the Deep Dive can have
// been asked for by; undefined is the newest one.
export async function refusedBefore(
  deps: Judge,
  ticker: string,
  names: Array<string | undefined>,
): Promise<Response | undefined> {
  const last = await deps.store.findLastJudgedRun(ticker, names, REFUSAL_OPENING);
  const refusal = last && await lastRefusal(deps, last);
  if (!last || !refusal) return undefined;
  const { kind, at } = refusal;
  if (isBefore(at, deps.config.figuresFixedAt)) return undefined;
  const now = (deps.now ?? (() => new Date()))().getTime();
  if (kind !== "numbers" && now - Date.parse(at) >= TRY_AGAIN_MS) return undefined;
  // It was about the newest report of that day.
  if (!last.period && isBefore(at, await deps.newestReportFiledAt(ticker))) return undefined;
  return apiError(
    403,
    "deep_dive_not_available",
    `This Deep Dive is not for sale now: ${WHY_NOT_SOLD[kind]}`,
  );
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
