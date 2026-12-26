// After new results: tells each person with checks on the company, once per company and period. Called by the filing
// sweep with the figures as they are now, so the alert waits until the numbers are really there. Safe to repeat: the
// alert id is fixed per user, company and period.
import { deliverAlert } from "../evaluators/alerts.ts";
import type { EvaluatorDeps } from "../evaluators/deps.ts";
import { stableId } from "../evaluators/util.ts";
import { carriesNumbers } from "../sec/filings.ts";
import type { CompanySecRow } from "../sec/store.ts";
import type { CheckFigures } from "./metrics.ts";
import { evaluate } from "./rules.ts";
import type { CheckStore, SavedChecks } from "./store_pg.ts";
import { checksAlert } from "./words.ts";

export interface CheckAlertDeps {
  checks: CheckStore;
  alerts: EvaluatorDeps;
  now: () => Date;
}

// As long as a filing alert waits for a person who has paused these alerts. After that the results are old news.
const WAIT_MS = 3 * 86_400_000;

// Results are news when they are for a newer period than the person's checks were last looked at with. When that is not
// known (the SEC did not answer while they saved), only results from after that day count.
const isNews = (saved: SavedChecks, figures: CheckFigures) =>
  saved.seen === null ? figures.filed > saved.savedOn : figures.period_end > saved.seen;

// The period a person has seen when they save their checks now. null: nobody knows, because the SEC could not be read or
// the numbers kept here are behind the company's newest report.
export function seenPeriod({ row, stale }: { row?: CompanySecRow; stale: boolean }): string | null {
  if (!row?.checks || stale) return null;
  const report = row.filings.find((f) => carriesNumbers(f.form));
  return report && report.accession !== row.numbersAccession ? null : row.checks.period_end;
}

export async function alertChecks(
  d: CheckAlertDeps,
  ticker: string,
  figures: CheckFigures | null | undefined,
): Promise<number> {
  if (!figures) return 0;
  const due = (await d.checks.onCompany(ticker)).filter((s) => !s.seen || s.seen < figures.period_end);
  const news = due.filter((s) => isNews(s, figures));
  for (const old of due.filter((s) => !news.includes(s))) {
    await d.checks.markSeen(old.userId, ticker, figures.period_end);
  }
  if (news.length === 0) return 0;

  // Leaves out people who turned these alerts off or paused them.
  const audience = await d.alerts.store.listAudience({
    notificationType: "filing_change",
    userIds: news.map((s) => s.userId),
  });
  const isOld = d.now().getTime() - Date.parse(figures.filed) > WAIT_MS;
  let sent = 0;
  for (const { userId, checks } of news) {
    const member = audience.find((a) => a.userId === userId);
    if (member) {
      const data = { ticker, reason_code: "checks_result" };
      const result = await deliverAlert(d.alerts, {
        alertId: await stableId(`checks:${userId}:${ticker}:${figures.period_end}`),
        userId,
        targets: member.targets,
        notificationType: "filing_change",
        route: "names",
        ...checksAlert(ticker, evaluate(checks, figures), figures.currency),
        reasonCode: "checks_result",
        reasonText: "You get this when a company you set checks on reports new results.",
        pushData: { ...data, deep_link: `thesis://name/${ticker}` },
        ledgerData: data,
      });
      if (!result.duplicate) sent += 1;
    }
    if (member || isOld) await d.checks.markSeen(userId, ticker, figures.period_end);
  }
  return sent;
}
