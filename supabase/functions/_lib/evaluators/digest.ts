// POST /internal/notifications/weekly-digest. Copied from server.ts.
// Body: { digest_date?, limit?, cursor? }. Runs on Sundays only, else { status: "skipped" }.
// Audience: PRO users with weekly_digest on (paged); email goes to the verified, opted-in subset.
// Retry fix: the old code sent push, email and a new inbox row on every run. Now the alert id is stable
// per user and digest date, and a user that already has it is skipped (no push, no email, no row).
import { logError } from "../../_shared/log.ts";
import { deliveryStateFor } from "../push/delivery_state.ts";
import {
  legacySnapshotToMacroStress,
  type MacroStressSnapshot,
  stressScore,
} from "../research/macro_stress.ts";
import { nextResults } from "../sec/results_dates.ts";
import { countCompanies, pressureWord } from "../words.ts";
import { recordAlertLedgerItem, sendPush, stateBeforePush } from "./alerts.ts";
import { appendAudit } from "./audit.ts";
import type { EvaluatorDeps } from "./deps.ts";
import { dayWords } from "./pulse/official_editorial.ts";
import { type EvalMeta, type EvalResult, ok } from "./result.ts";
import {
  addDaysToIsoDate,
  cursorValue,
  dateInTimeZone,
  isSundayIsoDate,
  nextCursor,
  normalizeDateInput,
  notificationRoute,
  notificationTitle,
  pageLimit,
  stableId,
} from "./util.ts";

const lookaheadDays = 7;
const MACRO_DAYS = 7;

// Market pressure in the app's words and with the app's number: the stress score (high = stressed), not the
// stored fear and greed score, which runs the other way. The state uses the same bands as the app (35 and 69).
// Empty: the last reading is over a week old, so it says nothing about this week.
export function macroSentence(macro: MacroStressSnapshot | undefined, today = macro?.as_of): string {
  const score = macro ? stressScore(macro) : null;
  if (macro && today && macro.as_of < addDaysToIsoDate(today, -MACRO_DAYS)) return "";
  if (!macro || score === null) return "Market pressure is not available yet.";
  return `Market pressure is ${pressureWord(macro.state)}, ${Math.round(score)} of 100.`;
}

// The companies that show their results in the coming week: from the calendar when it has them, and as Today works it out
// from the results they have published (sec/results_dates.ts).
async function resultsWithin(deps: EvaluatorDeps, tickers: string[], from: string): Promise<string[]> {
  if (tickers.length === 0) return [];
  const until = addDaysToIsoDate(from, lookaheadDays);
  const events = await deps.store.listCalendarEvents({
    tickers,
    fromDate: from,
    toDate: until,
    eventType: "earnings",
  });
  const planned = new Set(events.map((e) => e.ticker));
  const known = await deps.store.listCompanyDates(tickers);
  const noon = new Date(`${from}T16:00:00.000Z`);
  return tickers.filter((ticker) => {
    const next = nextResults(ticker, known.get(ticker)?.resultsDates ?? [], noon);
    return planned.has(ticker) || (next !== null && next.date <= until);
  });
}

export const digestPageSize = 200;

export async function dispatchWeeklyDigest(
  deps: EvaluatorDeps,
  body: Record<string, unknown>,
  meta: EvalMeta,
): Promise<EvalResult> {
  const today = dateInTimeZone(deps.now(), deps.timeZone);
  const digestDate = normalizeDateInput(body.digest_date ?? today) ?? today;
  if (!isSundayIsoDate(digestDate)) {
    return ok({ status: "skipped", digest_date: digestDate, reason: "not_weekly_digest_day" });
  }
  const limit = pageLimit(body.limit, digestPageSize);
  const audience = await deps.store.listAudience({
    notificationType: "weekly_digest",
    tier: "PRO",
    page: { afterUserId: cursorValue(body.cursor), limit },
  });
  const userIds = audience.map((m) => m.userId);
  const emails = userIds.length > 0
    ? await deps.store.listEmailRecipients({ notificationType: "weekly_digest", tier: "PRO", userIds })
    : [];
  const emailByUser = new Map(emails.map((e) => [e.userId, e]));
  const legacy = await deps.store.getLatestFearGreedSnapshot();
  const macro = legacy ? legacySnapshotToMacroStress(legacy) : undefined;
  const route = notificationRoute("weekly_digest");
  const title = notificationTitle("weekly_digest");

  const t = { attempted: 0, delivered: 0, failed: 0, emailAttempted: 0, emailDelivered: 0, emailFailed: 0 };
  let skippedExisting = 0;
  for (const { userId, targets } of audience) {
    const alertId = await stableId(`weekly_digest:${userId}:${digestDate}`);
    if (await deps.store.alertExists(alertId)) {
      skippedExisting += 1;
      continue;
    }
    const watchlist = await deps.store.listWatchlistTickers(userId);
    const upcoming = await resultsWithin(deps, watchlist, digestDate);
    // Plain sentences, in the app's words (phone test: "Macro Stress: mixed ... cross-currents", "1 watchlist names").
    const parts = [
      macroSentence(macro, digestDate),
      watchlist.length > 0
        ? `You follow ${countCompanies(watchlist.length)}.`
        : "You don’t follow any companies yet.",
      watchlist.length === 0
        ? ""
        : upcoming.length > 0
        ? `${countCompanies(upcoming.length)} ${
          upcoming.length === 1 ? "is expected to show its" : "are expected to show their"
        } results in the next ${lookaheadDays} days.`
        : `Thesis knows of no results day for ${
          watchlist.length === 1 ? "it" : "them"
        } in the next ${lookaheadDays} days.`,
    ].filter((part) => part !== "");
    const reasonText = "Your weekly summary of the companies you follow.";

    const target = emailByUser.get(userId);
    const before = target ? "failed" : stateBeforePush(targets);
    // The row first: a second run at the same time finds it and sends nothing.
    const alert = await recordAlertLedgerItem(deps, {
      id: alertId,
      userId,
      notificationType: "weekly_digest",
      route,
      title,
      body: parts.join(" "),
      reasonCode: "weekly_summary_ready",
      reasonText,
      deliveryState: before,
      data: {
        digest_date: digestDate,
        ...(watchlist[0] ? { ticker: watchlist[0] } : {}),
        tickers: watchlist.join(","),
        deep_link_target: route,
      },
    });
    if (!alert) {
      skippedExisting += 1;
      continue;
    }

    const push = await sendPush(deps, targets, {
      notificationType: "weekly_digest",
      route,
      title,
      body: parts.join(" "),
      data: {
        alert_id: alertId,
        digest_date: digestDate,
        macro_stress_state: macro?.state ?? "",
        macro_stress_summary: macro?.summary ?? "",
        fear_greed_score: legacy ? String(legacy.score) : "",
        fear_greed_label: legacy?.label ?? "",
        watchlist_count: String(watchlist.length),
        upcoming_earnings_count: String(upcoming.length),
        reason_code: "weekly_summary_ready",
        reason_text: reasonText,
        deep_link_target: route,
      },
    });
    t.attempted += push.attempted;
    t.delivered += push.delivered;
    t.failed += push.failed;

    const email = target
      ? await deps.email.send([target], {
        subject: `Thesis: your week, ${dayWords(digestDate)}`,
        text: parts.join("\n"),
      })
      : { attempted: 0, delivered: 0, failed: 0, skipped: 0 };
    t.emailAttempted += email.attempted;
    t.emailDelivered += email.delivered;
    t.emailFailed += email.failed;

    const state = deliveryStateFor({
      delivered: push.delivered + email.delivered,
      failed: push.failed + email.failed,
    });
    if (state !== before) await deps.store.setAlertDeliveryState(alertId, state);
  }

  const counts = {
    attempted: t.attempted,
    delivered: t.delivered,
    failed: t.failed,
    email_attempted: t.emailAttempted,
    email_delivered: t.emailDelivered,
    email_failed: t.emailFailed,
    total_attempted: t.attempted + t.emailAttempted,
    total_delivered: t.delivered + t.emailDelivered,
    total_failed: t.failed + t.emailFailed,
  };
  if (counts.total_failed > 0) {
    logError("Weekly digest notification delivery partially failed", {
      request_id: meta.requestId,
      route: meta.route,
      digest_date: digestDate,
      ...counts,
    });
  }
  await appendAudit(deps.store, "weekly_digest.dispatched", {
    request_id: meta.requestId,
    route: meta.route,
    digest_date: digestDate,
    sunday_schedule: true,
    ...counts,
    already_sent: skippedExisting,
  });
  return ok({
    status: "ok",
    digest_date: digestDate,
    ...counts,
    already_sent: skippedExisting,
    next_cursor: nextCursor(userIds, limit),
  });
}
