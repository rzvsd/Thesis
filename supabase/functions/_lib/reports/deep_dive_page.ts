// The Deep Dive page, shared by the public share reader (GET /r/:token) and the in-app page
// (GET /v1/reports/:id/page): load and validate the stored artifact, enrich the issuer, render Deep Dive 2.0, and
// fall back to the editorial page when 2.0 throws (log deep_dive_v2_render_failed with the report id).
import { logError } from "../../_shared/log.ts";
import type { ArtifactReader } from "./artifacts.ts";
import { isPeriodic } from "../sec/filings.ts";
import { pgMonthPriceStore } from "../sec/month_prices_pg.ts";
import { type CompanySecRow, pgCompanySecStore } from "../sec/store.ts";
import { asOfDate, readReportFacts } from "./deep_dive_v2/adapter.ts";
import { buildDeepDiveV2Html, type RenderOptions } from "./deep_dive_v2/render.ts";
import { buildEditorialReportHtml } from "./editorial/html.ts";
import { enrichAnalysisReportIssuer, type IssuerDeps } from "./issuer.ts";
import { READER_CSP, READER_V2_CSP, readerHtml } from "./share_reader.ts";
import { sharePricesAdder } from "./share_prices.ts";
import type { AnalysisReport, ReportRecord } from "./types.ts";
import { assertIncomingAnalysisReport } from "./validation.ts";

export interface DeepDivePageDeps {
  readArtifact: ArtifactReader;
  issuer: IssuerDeps;
  /** Deep Dive 2.0 page builder; tests pass one that throws to exercise the editorial fallback. */
  renderV2?: typeof buildDeepDiveV2Html;
  /** What Thesis keeps of the company's filings. Default: the stored row, never a request to the SEC. */
  filings?: (ticker: string) => Promise<Pick<CompanySecRow, "filings" | "filingsFetchedAt"> | undefined>;
  /** Adds the share prices that the stored Deep Dive lacks. Default: from the stored rows. */
  withPrices?: (report: AnalysisReport) => Promise<AnalysisReport>;
  now?: () => Date;
}

const DAY_MS = 86_400_000;
const EXTRA_WAIT_MS = 1_500;
// The stored list of filings still says that nothing newer is out.
const FRESH_MS = 7 * DAY_MS;
// An American company publishes four times a year, the last time up to four months after the time before. A foreign one
// has to only once.
const QUARTERLY_MS = 120 * DAY_MS;
const YEARLY_MS = 400 * DAY_MS;

const storedPrices = sharePricesAdder(pgMonthPriceStore.withDays);

/** What is only an extra on the page never keeps the reader waiting, and never fails the page. */
async function inTime<T>(work: () => Promise<T>, otherwise: T): Promise<T> {
  let timer: number | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), EXTRA_WAIT_MS);
  });
  const out = await Promise.race([Promise.resolve().then(work), late]).catch(() => otherwise);
  clearTimeout(timer);
  return out;
}

/** Whether the company has published since. Looked up when the page is served, because the page itself is never made anew.
 *  Never throws, and never keeps the reader waiting. */
async function newerReport(deps: DeepDivePageDeps, report: AnalysisReport): Promise<RenderOptions["newer"]> {
  const facts = readReportFacts(report);
  const known = facts.newerReport ?? asOfDate(facts);
  if (!facts.ticker || !known || facts.sample) return undefined;
  const read = deps.filings ?? ((ticker: string) => pgCompanySecStore.get(ticker));
  const row = await inTime(() => read(facts.ticker), undefined);
  const newest = row?.filings.find((f) => isPeriodic(f.form))?.accepted_at.slice(0, 10);
  // A report can reach the SEC in the evening and count for the next day.
  if (newest && Date.parse(newest) - Date.parse(known) > 2 * DAY_MS) return newest;
  const now = (deps.now ?? (() => new Date()))().getTime();
  if (newest && now - Date.parse(row!.filingsFetchedAt) < FRESH_MS) return undefined;
  const isForeign = /^(20|40)-F/.test(facts.latestFiling?.form ?? "");
  return now - Date.parse(known) > (isForeign ? YEARLY_MS : QUARTERLY_MS) ? "probably" : undefined;
}

/**
 * The validated Deep Dive body of a report row. Undefined when there is no row, the row is not a deep_dive, or the
 * artifact is missing, unreadable or invalid.
 */
export async function loadDeepDive(
  readArtifact: ArtifactReader,
  record: ReportRecord | undefined,
): Promise<AnalysisReport | undefined> {
  if (!record || record.type !== "deep_dive") {
    return undefined;
  }
  const artifact = await readArtifact(record.artifactKey).catch(() => undefined);
  try {
    return artifact ? assertIncomingAnalysisReport(artifact) : undefined;
  } catch {
    return undefined;
  }
}

export interface DeepDivePage {
  body: string;
  /** READER_V2_CSP for the Deep Dive 2.0 page, READER_CSP for the editorial fallback (no script). */
  csp: string;
  fallback: boolean;
}

/** Renders a loaded Deep Dive. With opts.embed the editorial fallback also leaves out the app link. */
export async function renderDeepDivePage(
  deps: DeepDivePageDeps,
  reportId: string,
  report: AnalysisReport,
  opts: RenderOptions,
): Promise<DeepDivePage> {
  const [issued, priced] = await Promise.all([
    enrichAnalysisReportIssuer(deps.issuer, report).catch(() => report),
    inTime(() => (deps.withPrices ?? storedPrices)(report), report),
  ]);
  const { month_prices, report_prices, action_prices } = priced as Record<string, unknown>;
  const enriched = { ...issued, month_prices, report_prices, action_prices } as AnalysisReport;
  try {
    const newer = await newerReport(deps, enriched);
    const body = (deps.renderV2 ?? buildDeepDiveV2Html)(enriched, { ...opts, newer });
    return { body, csp: READER_V2_CSP, fallback: false };
  } catch (e) {
    // Deep Dive 2.0 could not render this report: serve the editorial page as before, and say so in the logs.
    // The report id only, never a share token.
    logError("deep_dive_v2_render_failed", {
      report_id: reportId,
      error: String((e as Error)?.message ?? e).slice(0, 200),
    });
  }
  const link = opts.embed ? null : opts.downloadUrl;
  return { body: readerHtml(buildEditorialReportHtml(enriched), link), csp: READER_CSP, fallback: true };
}
