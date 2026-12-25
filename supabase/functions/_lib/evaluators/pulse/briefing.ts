// Morning Exception Briefing for Pro users, sent with each new Pulse issue.
// Copied from apps/product-api/src/server.ts (buildMorningExceptionBriefing, safeParseDateMs,
// contextPulseDate, hasAlertForPulseDate). Keep tested logic.
// Copy is time-neutral (the issue can be sent at any hour) and has no macro headline.
// flaggedKey lists every flagged ticker with its state, so notify.ts can skip a briefing identical to the last.
import type {
  AlertLedgerRecord,
  AlertRouteTarget,
  KillSwitchEvaluationRecord,
  NotificationType,
  ThesisMonitorSnapshotRecord,
} from "../types.ts";
import { unclearStory, weakerStory } from "../../words.ts";
import { notificationTitle } from "../util.ts";

export type MorningExceptionBriefingMode = "no_change" | "exceptions_present";

interface MorningExceptionCandidate {
  ticker: string;
  priority: number;
  route: AlertRouteTarget;
  reasonCode: string;
  // The state behind the flag; a kill switch is keyed by when it fired, so one episode keeps one key.
  stateKey: string;
  sentence: string;
  reportId?: string;
}

export interface MorningExceptionBriefingOutcome {
  mode: MorningExceptionBriefingMode;
  watchlistCount: number;
  exceptionsCount: number;
  title: string;
  body: string;
  reasonCode: string;
  reasonText: string;
  leadRoute?: AlertRouteTarget;
  leadTicker?: string;
  leadReportId?: string;
  relatedTickers: string[];
  flaggedKey: string;
}

function safeParseDateMs(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) {
    return undefined;
  }
  return parsed;
}

function contextPulseDate(alert: AlertLedgerRecord): string | undefined {
  const context = alert.context as Record<string, unknown> | undefined;
  const pulseDate = typeof context?.pulse_date === "string" && context.pulse_date.trim().length > 0
    ? context.pulse_date.trim()
    : undefined;
  if (pulseDate) {
    return pulseDate;
  }
  return typeof context?.report_date === "string" && context.report_date.trim().length > 0
    ? context.report_date.trim()
    : undefined;
}

export function hasAlertForPulseDate(
  alerts: AlertLedgerRecord[],
  input: { notificationType: NotificationType; pulseDate: string },
): boolean {
  return alerts.some(
    (alert) =>
      alert.notificationType === input.notificationType && contextPulseDate(alert) === input.pulseDate,
  );
}

export function buildMorningExceptionBriefing(input: {
  watchlistTickers: string[];
  snapshots: ThesisMonitorSnapshotRecord[];
  matchedEvaluations: KillSwitchEvaluationRecord[];
}): MorningExceptionBriefingOutcome {
  const normalizedWatchlist = input.watchlistTickers
    .map((ticker) => ticker.trim().toUpperCase())
    .filter((ticker) => ticker.length > 0);
  const watchlistSet = new Set(normalizedWatchlist);
  const snapshotByTicker = new Map<string, ThesisMonitorSnapshotRecord>();
  for (const snapshot of input.snapshots) {
    snapshotByTicker.set(snapshot.ticker.trim().toUpperCase(), snapshot);
  }

  const matchedEvaluationByTicker = new Map<string, KillSwitchEvaluationRecord>();
  for (const evaluation of input.matchedEvaluations) {
    const ticker = evaluation.ticker.trim().toUpperCase();
    if (!watchlistSet.has(ticker)) {
      continue;
    }
    const current = matchedEvaluationByTicker.get(ticker);
    const currentMs = safeParseDateMs(current?.createdAt) ?? 0;
    const nextMs = safeParseDateMs(evaluation.createdAt) ?? 0;
    if (!current || nextMs >= currentMs) {
      matchedEvaluationByTicker.set(ticker, evaluation);
    }
  }

  const candidates: MorningExceptionCandidate[] = [];
  for (const ticker of normalizedWatchlist) {
    const snapshot = snapshotByTicker.get(ticker);
    const matchedEvaluation = matchedEvaluationByTicker.get(ticker);
    if (matchedEvaluation) {
      candidates.push({
        ticker,
        priority: 1,
        route: "research",
        reasonCode: "morning_exception_kill_switch",
        stateKey: `kill_switch@${matchedEvaluation.createdAt}`,
        sentence: `${ticker} crossed a warning line.`,
        reportId: snapshot?.reportId,
      });
      continue;
    }

    if (snapshot?.freshnessState === "triggered") {
      candidates.push({
        ticker,
        priority: 2,
        route: "names",
        reasonCode: "morning_exception_freshness",
        stateKey: `kill_switch@${snapshot.killSwitchTriggeredAt ?? ""}`,
        sentence: `${ticker} crossed a warning line after your last Deep Dive.`,
        reportId: snapshot.reportId,
      });
      continue;
    }

    if (snapshot?.freshnessState === "stale") {
      // The monitor also marks a name with no readable Deep Dive as stale; it has no Deep Dive date.
      const hasDeepDive = Number.isFinite(Date.parse(snapshot.lastDeepDiveAt ?? ""));
      candidates.push({
        ticker,
        priority: 3,
        route: "names",
        reasonCode: "morning_exception_freshness",
        stateKey: hasDeepDive ? "stale" : "no_deep_dive",
        sentence: hasDeepDive
          ? `Your ${ticker} Deep Dive is out of date.`
          : `${ticker} has no current Deep Dive.`,
        reportId: snapshot.reportId,
      });
      continue;
    }

    if (snapshot?.state === "weakened" || snapshot?.state === "unresolved") {
      candidates.push({
        ticker,
        priority: 4,
        route: "names",
        reasonCode: "morning_exception_thesis_state",
        stateKey: snapshot.state,
        sentence: snapshot.state === "weakened" ? weakerStory(ticker) : unclearStory(ticker),
        reportId: snapshot.reportId,
      });
    }
  }

  candidates.sort((left, right) => {
    const byPriority = left.priority - right.priority;
    if (byPriority !== 0) {
      return byPriority;
    }
    return left.ticker.localeCompare(right.ticker);
  });

  if (candidates.length === 0) {
    const noChangeBody = normalizedWatchlist.length === 0
      ? "You don’t follow any companies yet. Follow a company to read here when it needs a look."
      : normalizedWatchlist.length === 1
      ? "Nothing changed at the company you follow."
      : `Nothing changed at the ${normalizedWatchlist.length} companies you follow.`;
    return {
      mode: "no_change",
      watchlistCount: normalizedWatchlist.length,
      exceptionsCount: 0,
      title: notificationTitle("morning_exception_briefing"),
      body: noChangeBody,
      reasonCode: "morning_exception_no_change",
      reasonText: noChangeBody,
      leadRoute: normalizedWatchlist.length > 0 ? "today" : "names",
      relatedTickers: [],
      flaggedKey: "",
    };
  }

  const lead = candidates[0] as MorningExceptionCandidate;
  const relatedTickers = candidates
    .slice(1, 5)
    .map((candidate) => candidate.ticker);
  const remaining = Math.max(0, candidates.length - 1);
  const more = remaining === 0
    ? ""
    : remaining === 1
    ? " 1 more company needs a look."
    : ` ${remaining} more companies need a look.`;

  return {
    mode: "exceptions_present",
    watchlistCount: normalizedWatchlist.length,
    exceptionsCount: candidates.length,
    title: candidates.length === 1
      ? `${lead.ticker} needs a look`
      : `${candidates.length} companies need a look`,
    body: `${lead.sentence}${more}`,
    reasonCode: lead.reasonCode,
    reasonText: "You get this with every new Morning markets page, about the companies you follow.",
    leadRoute: lead.route,
    leadTicker: lead.ticker,
    leadReportId: lead.reportId,
    relatedTickers,
    flaggedKey: candidates.map((candidate) => `${candidate.ticker}:${candidate.stateKey}`).join(","),
  };
}
