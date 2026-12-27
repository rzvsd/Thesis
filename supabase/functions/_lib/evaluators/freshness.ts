// POST /internal/notifications/freshness-decay. Copied from dispatchFreshnessDecayNotifications in server.ts.
// Retry fix: the old code could fire a second alert (for the next ticker) when run twice on one date.
// Now each user gets at most one freshness alert per as_of date (stable alert id per user and date).
// Batched by user: { as_of?, user_ids?, limit?, cursor? } -> { ..., next_cursor }.
// Only "stale" names alert: a fired kill switch ("triggered") has its own alert. A name alerts again only
// when its freshness state or its Deep Dive changes.
// An old Deep Dive alerts only when the company has published a yearly or quarterly report since: without one, a new Deep
// Dive would say the same again.
import { logError } from "../../_shared/log.ts";
import { addTally, deliverAlert, emptyTally } from "./alerts.ts";
import { appendAudit } from "./audit.ts";
import type { EvaluatorDeps } from "./deps.ts";
import { type EvalMeta, type EvalResult, ok } from "./result.ts";
import type { AlertLedgerRecord, ThesisFreshnessState, ThesisMonitorSnapshotRecord } from "./types.ts";
import {
  cursorValue,
  dateInTimeZone,
  nextCursor,
  normalizeDateInput,
  notificationRoute,
  pageLimit,
  stableId,
  stringList,
} from "./util.ts";

export const freshnessPageSize = 200;
const staleDays = 45;
const dayMs = 24 * 60 * 60 * 1000;

function severity(state: ThesisFreshnessState): number {
  return state === "triggered" ? 4 : state === "stale" ? 3 : state === "aging" ? 2 : 1;
}

function parseState(value: unknown): ThesisFreshnessState | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim().toLowerCase();
  return v === "current" || v === "aging" || v === "stale" || v === "triggered" ? v : undefined;
}

export function shouldDispatchFreshnessAlert(input: {
  previous?: AlertLedgerRecord;
  candidate: ThesisMonitorSnapshotRecord;
  asOfDate: string;
}): boolean {
  const previous = input.previous;
  if (!previous) return true;
  const prevState = parseState(previous.context.freshness_state);
  if (previous.context.report_date === input.asOfDate) return false;
  if (prevState && prevState !== input.candidate.freshnessState) return true;
  if (prevState && severity(input.candidate.freshnessState) > severity(prevState)) return true;
  // A new Deep Dive is a new baseline.
  return (previous.context.last_deep_dive_at ?? "") !== (input.candidate.lastDeepDiveAt ?? "");
}

// Title, body and reason from the Deep Dive age and the new events, not from the monitor's reason text.
function freshnessCopy(lead: ThesisMonitorSnapshotRecord, asOf: string) {
  const lastMs = lead.lastDeepDiveAt ? Date.parse(lead.lastDeepDiveAt) : NaN;
  const age = Math.floor((Date.parse(`${asOf}T12:00:00.000Z`) - lastMs) / dayMs);
  const events = lead.unreviewedEventsCount;
  if (!Number.isFinite(age)) {
    return {
      title: `${lead.ticker} has no current Deep Dive`,
      body: "Get a Deep Dive to see what its numbers say.",
      reason: "You get this when a company you follow has no current Deep Dive.",
    };
  }
  const reason =
    `You get this when a company has published a new report and your Deep Dive on it is over ${staleDays} days old or 3 new events arrived after it.`;
  const body = "Get a new Deep Dive to bring it up to date.";
  if (age > staleDays || events < 3) {
    return { title: `Your ${lead.ticker} Deep Dive is ${age} days old`, body, reason };
  }
  return { title: `${events} new events since your ${lead.ticker} Deep Dive`, body, reason };
}

export async function dispatchFreshnessDecay(
  deps: EvaluatorDeps,
  body: Record<string, unknown>,
  meta: EvalMeta,
): Promise<EvalResult> {
  const today = dateInTimeZone(deps.now(), deps.timeZone);
  const asOf = normalizeDateInput(body.as_of ?? today) ?? today;
  // An empty list means everyone, as in the old SQL.
  const listed = stringList(body.user_ids);
  const userIds = listed && listed.length > 0 ? listed : undefined;
  const limit = pageLimit(body.limit, freshnessPageSize);

  const audience = await deps.store.listAudience({
    notificationType: "freshness_decay",
    userIds,
    page: { afterUserId: cursorValue(body.cursor), limit },
  });

  let evaluated = 0;
  let fired = 0;
  const tally = emptyTally();
  for (const { userId, targets } of audience) {
    const snapshots = await deps.store.listThesisMonitorSnapshotsByUser(userId);
    const recent = (await deps.store.listAlertLedgerItemsByUser({ userId, limit: 200 }))
      .filter((a) => a.notificationType === "freshness_decay")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latestByTicker = new Map<string, AlertLedgerRecord>();
    for (const a of recent) {
      const t = typeof a.context.ticker === "string" ? a.context.ticker.trim().toUpperCase() : "";
      if (t && !latestByTicker.has(t)) latestByTicker.set(t, a);
    }
    evaluated += snapshots.length;

    const candidates = snapshots
      .filter((s) => s.freshnessState === "stale")
      .sort((a, b) =>
        severity(b.freshnessState) - severity(a.freshnessState) ||
        b.unreviewedEventsCount - a.unreviewedEventsCount ||
        a.freshnessScore - b.freshnessScore ||
        a.ticker.localeCompare(b.ticker)
      );
    const dates = await deps.store.listCompanyDates(candidates.map((c) => c.ticker.trim().toUpperCase()));
    const isWorthRenewing = (c: ThesisMonitorSnapshotRecord) => {
      if (!c.lastDeepDiveAt) return true;
      const reportAt = dates.get(c.ticker.trim().toUpperCase())?.newestReportAt;
      return reportAt !== undefined && Date.parse(reportAt) > Date.parse(c.lastDeepDiveAt);
    };
    const lead = candidates.find((c) =>
      isWorthRenewing(c) &&
      shouldDispatchFreshnessAlert({
        previous: latestByTicker.get(c.ticker.trim().toUpperCase()),
        candidate: c,
        asOfDate: asOf,
      })
    );
    if (!lead) continue;

    const route = notificationRoute("freshness_decay");
    const remaining = candidates.filter((c) => c.ticker !== lead.ticker && isWorthRenewing(c));
    const copy = freshnessCopy(lead, asOf);
    const related = remaining.slice(0, 4).map((r) => r.ticker).join(",");
    const shared = {
      ticker: lead.ticker,
      tickers: related,
      freshness_state: lead.freshnessState,
      freshness_score: lead.freshnessScore.toFixed(3),
      material_events_count: String(lead.materialEventsCount),
      unreviewed_events_count: String(lead.unreviewedEventsCount),
      last_deep_dive_at: lead.lastDeepDiveAt ?? "",
      kill_switch_triggered_at: lead.killSwitchTriggeredAt ?? "",
    };
    const result = await deliverAlert(deps, {
      alertId: await stableId(`freshness_decay:${userId}:${asOf}`),
      userId,
      targets,
      notificationType: "freshness_decay",
      route,
      title: copy.title,
      body: copy.body,
      reasonCode: "freshness_decay_review_needed",
      reasonText: copy.reason,
      pushData: {
        ...shared,
        reason_code: "freshness_decay_review_needed",
        reason_text: copy.reason,
        deep_link_target: route,
      },
      ledgerData: { ...shared, report_date: asOf, deep_link_target: route },
    });
    if (result.duplicate) continue;
    fired += 1;
    addTally(tally, result.push);
  }

  if (tally.failed > 0) {
    logError("Freshness-decay notification delivery partially failed", { ...tally, fired });
  }
  await appendAudit(deps.store, "freshness_decay.dispatched", {
    request_id: meta.requestId,
    route: meta.route,
    as_of: asOf,
    evaluated,
    fired,
    ...tally,
    targeted_users: userIds?.length ?? null,
  });
  return ok({
    status: "ok",
    as_of: asOf,
    evaluated,
    fired,
    ...tally,
    next_cursor: nextCursor(audience.map((m) => m.userId), limit),
  });
}
