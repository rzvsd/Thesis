// The server's side of the number check (DECISIONS D22). The runner checks a Deep Dive before it hands it in; here the
// same rule decides again, because only the server knows who has to pay.
import { type CheckablePack } from "../figure_check/types.ts";
import { type Refusal, REFUSAL_OPENING, refusalIn, STRICTNESS, verdict } from "../figure_check/rule.ts";
import { apiError } from "../../_shared/http.ts";
import { parsePeriod, periodName } from "../reports/period.ts";
import { readFactPack } from "../reports/deep_dive_v2/fact_pack.ts";
import { A_KIND, type FinancialKind } from "../sec/financial.ts";
import type { ArtifactStore } from "./artifacts.ts";
import type { AnalysisReport, JobRecord, ReportRecord } from "./types.ts";
import { DEEP_DIVE_PRODUCT_ID, productFor, type ProductId } from "../billing/products.ts";
import type { SameDeepDive } from "../billing/deep_dive_sales.ts";
import {
  analysedPeriod,
  findPaidDeepDive,
  findStored,
  isBefore,
  isBuildAllowed,
  type JobsDeps,
  type KnownPeriods,
  namesOf,
  periodNotAvailable,
} from "./service.ts";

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
  if (!report) return false;
  const pack = packOf(report);
  // One from before "Let us disagree" lacks the chapter that the buying screen promises (DECISIONS D24).
  return !!pack?.customers && verdict(pack, { strictness: STRICTNESS, priced: true }).ok;
}

const TRY_AGAIN_MS = 24 * 3_600_000;

const WHY_NOT_SOLD: Record<Refusal, string> = {
  numbers: "we could not confirm its main numbers in the company's report.",
  conclusions: "something in the company's report speaks against our conclusions.",
  not_read: "we could not finish reading the company's reports. Try again tomorrow.",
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
): Promise<Refusal | undefined> {
  const last = await deps.store.findLastJudgedRun(ticker, names, REFUSAL_OPENING);
  const refusal = last && await lastRefusal(deps, last);
  if (!last || !refusal) return undefined;
  const { kind, at } = refusal;
  if (isBefore(at, deps.config.figuresFixedAt)) return undefined;
  const now = (deps.now ?? (() => new Date()))().getTime();
  if (kind !== "numbers" && now - Date.parse(at) >= TRY_AGAIN_MS) return undefined;
  // It was about the newest report of that day.
  if (!last.period && isBefore(at, await deps.newestReportFiledAt(ticker))) return undefined;
  return kind;
}

const notForSale = (kind: FinancialKind) =>
  `This Deep Dive is not for sale: ours does not measure ${A_KIND[kind]} well enough yet.`;

// Why nobody is asked to pay for this one now, as an answer. The newest one is not sold while a newer report is out whose
// numbers the SEC does not have yet; the report before it can still be bought by its name.
export async function refusedNow(
  deps: JobsDeps,
  input: {
    ticker: string;
    period?: string;
    names: Array<string | undefined>;
    known: KnownPeriods;
    filedAt: () => Promise<string | undefined>;
    // There is a stored one that passed the check, so what the check said before does not matter.
    isStored?: boolean;
  },
): Promise<Response | undefined> {
  const { ticker, period, names, known } = input;
  const financial = await deps.financialKind?.(ticker);
  // Nobody pays for a company that we know nothing about.
  if (financial === "unknown") {
    return apiError(503, "sec_unavailable", "The SEC can't be reached. Try again.");
  }
  if (financial) return apiError(403, "deep_dive_not_available", notForSale(financial));
  const kind = !period && await deps.numbersBehind(ticker, known, await input.filedAt())
    ? "not_yet"
    : input.isStored
    ? undefined
    : await refusedBefore(deps, ticker, names);
  return kind &&
    apiError(403, "deep_dive_not_available", `This Deep Dive is not for sale now: ${WHY_NOT_SOLD[kind]}`);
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
  const { names } = await namesOf(deps, ticker, period, known);
  return await refusedNow(deps, {
    ticker,
    period,
    names,
    known,
    filedAt: () => deps.newestReportFiledAt(ticker),
  });
}

// What the Deep Dive on this period is sold as to a person with Deep Dives on the `held` ones. null: it costs nothing.
export async function soldAs(
  deps: JobsDeps,
  ticker: string,
  period: string,
  held: string[],
): Promise<ProductId | null | "refused"> {
  if (!deps.sales.priced(ticker)) return null;
  if (await notOffered(deps, ticker, period)) return "refused";
  return deps.sales.updatePrices() ? productFor(period, held) : DEEP_DIVE_PRODUCT_ID;
}

// A new payment that has just been made at Google, before it is kept. `refused`: this person has the Deep Dive already, or
// it is free or cannot be made. Such a payment is not kept, so Google gives it back. An SEC that does not answer is no
// reason: then the payment is kept. Else what PurchaseStore.save looks at in the same moment.
export async function judgePayment(
  deps: JobsDeps,
  userId: string,
  ticker: string,
  period: string | undefined,
  product: ProductId = DEEP_DIVE_PRODUCT_ID,
): Promise<{ refused: Response } | { same: SameDeepDive }> {
  const refused = (why: string) => ({ refused: notKept(why) });
  const now = (deps.now ?? (() => new Date()))();
  if (!deps.sales.priced(ticker)) return refused("Deep Dives on this company are free.");
  if (!(await deps.store.isSupportedTicker(ticker))) return refused("Thesis does not know this ticker.");
  const known = await deps.periods(ticker);
  const financial = await deps.financialKind?.(ticker);
  if (financial && financial !== "unknown") return refused(notForSale(financial));
  const { newest, otherName, names } = await namesOf(deps, ticker, period, known);
  let newestFiled: Promise<string | undefined> | undefined;
  const filedAt = () => newestFiled ??= deps.newestReportFiledAt(ticker);
  const { report } = await findStored(deps, { ticker, period, newest, priced: true, filedAt, now });
  const reading = { userId, ticker, period, known, newest, otherName, reusable: report, filedAt, now };
  if (await findPaidDeepDive(deps, reading)) return { refused: alreadyPaid() };
  // The lower price is for newer results than the person has. Asked also while the update prices are switched off: the
  // payment began when they were on.
  if (product !== DEEP_DIVE_PRODUCT_ID) {
    const due = productFor(period ?? parsePeriod(newest), await deps.sales.held(userId, ticker));
    if (due !== product) return refused("This price is for an update of a Deep Dive you have.");
  }
  if (!report) {
    const exists = !period || known.stale || known.has(period);
    if (!exists || !isBuildAllowed(deps.config.buildTickers, ticker)) {
      return refused("This Deep Dive can't be made.");
    }
    if (await refusedBefore(deps, ticker, names) === "numbers") {
      return refused("This Deep Dive can't be made now: we could not confirm its main numbers.");
    }
  }
  return { same: { names, sinceIso: now.toISOString() } };
}

const notKept = (why: string) =>
  apiError(409, "already_paid", `${why} Google gives this payment back in about three days.`);

export const alreadyPaid = () => notKept("You already have this Deep Dive.");

// A pack whose check has another shape than ours counts as not checked.
function packOf(report: AnalysisReport): CheckablePack | null {
  const pack = readFactPack(report);
  if (!pack) return null;
  const check = pack.check;
  const isOurs = check?.version === 1 && Array.isArray(check.figures) && check.figures.every((one) => !!one);
  return isOurs ? pack : { ...pack, check: undefined };
}
