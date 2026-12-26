// POST /v1/feedback/report, POST /v1/feedback/subscription and POST /v1/feedback/app (Settings > Report a problem,
// DECISIONS D15). All answer 202 queued_for_review.
import { saveWouldPay, wouldPayId } from "../../../_lib/billing/would_pay.ts";
import { json } from "../../../_shared/http.ts";
import { appendAudit, requestId } from "../../../_lib/research/audit.ts";
import { readJsonBody, requireUserId, type ResearchDeps } from "../../../_lib/research/deps.ts";
import {
  type FeedbackSeverity,
  feedbackSeverityLevels,
  type ReportFeedbackCode,
  reportFeedbackCodes,
  type SubscriptionFeedbackCode,
  subscriptionFeedbackCodes,
  type UserFeedbackQueueRecord,
  wouldPayCodes,
} from "../../../_lib/research/types.ts";
import { createId, normalizeFeedbackMessage } from "../../../_lib/research/util.ts";
import type { RouteContext } from "../../router.ts";

interface FeedbackBody {
  report_id?: string;
  ticker?: string;
  code?: string;
  severity?: string;
  source_surface?: string;
  message?: unknown;
}

const invalid = (message: string) => json({ error: "validation_failed", error_message: message }, 422);

// Shared checks: source_surface, severity, message. Returns a Response on failure.
function validateCommon(body: FeedbackBody):
  | { ok: true; sourceSurface: string; severity: FeedbackSeverity; message: string }
  | { ok: false; response: Response } {
  const sourceSurface = body.source_surface?.trim();
  if (!sourceSurface || sourceSurface.length > 100) {
    return { ok: false, response: invalid("source_surface is required and must be at most 100 characters.") };
  }
  const severity = body.severity?.trim() ?? "normal";
  if (!(feedbackSeverityLevels as readonly string[]).includes(severity)) {
    return { ok: false, response: invalid("severity must be one of: normal, high, blocker.") };
  }
  const message = normalizeFeedbackMessage(body.message);
  if (body.message !== undefined && message === undefined) {
    return { ok: false, response: invalid("message must be at most 2000 characters.") };
  }
  return { ok: true, sourceSurface, severity: severity as FeedbackSeverity, message: message ?? "" };
}

function accepted(queued: UserFeedbackQueueRecord): Response {
  return json({
    data: {
      feedback_id: queued.id,
      status: "queued_for_review",
      triage_status: queued.triageStatus,
      route_status: queued.routeStatus,
      created_at: queued.createdAt,
    },
  }, 202);
}

export function reportFeedbackHandler(
  { store }: ResearchDeps,
  saveAnswer: (answer: UserFeedbackQueueRecord) => Promise<void> = saveWouldPay,
) {
  return async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const userId = requireUserId(auth.userId);
    const body = await readJsonBody<FeedbackBody>(req);
    const reportId = body.report_id?.trim();
    if (!reportId) return invalid("report_id is required.");
    const code = body.code?.trim();
    if (!code || !(reportFeedbackCodes as readonly string[]).includes(code)) {
      return invalid(`code must be one of: ${reportFeedbackCodes.join(", ")}.`);
    }
    const common = validateCommon(body);
    if (!common.ok) return common.response;

    const notFound = () =>
      json({ error: "report_not_found", error_message: "This Deep Dive was not found." }, 404);
    const report = await store.getReportById(reportId);
    if (!report) return notFound();
    if (!(await store.hasReportAccessForUser(userId, report.id))) return notFound();

    const tier = await store.getSubscriptionTier(userId);
    const ticker = body.ticker?.trim().toUpperCase() || report.ticker?.trim().toUpperCase() || undefined;
    const nowIso = new Date().toISOString();
    const rid = requestId(req);
    // An answer to "would you pay" is counted, not worked on: one per person and report, and nothing to look at.
    const isAnswer = (wouldPayCodes as readonly string[]).includes(code);
    const entry: UserFeedbackQueueRecord = {
      id: isAnswer ? await wouldPayId(userId, reportId) : createId(),
      userId,
      feedbackType: "report",
      code: code as ReportFeedbackCode,
      severity: common.severity,
      sourceSurface: common.sourceSurface,
      userTier: tier,
      reportId,
      ticker,
      message: common.message,
      metadata: { request_id: rid, report_type: report.type, report_schema_version: report.schemaVersion },
      triageStatus: isAnswer ? "resolved" : "new",
      routeStatus: isAnswer ? "not_applicable" : "pending",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    if (isAnswer) await saveAnswer(entry);
    const queued = isAnswer ? entry : await store.enqueueUserFeedback(entry);
    await appendAudit(store, "feedback.report_submitted", {
      request_id: rid,
      route: path,
      feedback_id: queued.id,
      report_id: reportId,
      code,
      severity: common.severity,
      source_surface: common.sourceSurface,
      user_tier: tier,
    }, userId);
    return accepted(queued);
  };
}

export function subscriptionFeedbackHandler({ store }: ResearchDeps) {
  return async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const userId = requireUserId(auth.userId);
    const body = await readJsonBody<FeedbackBody>(req);
    const code = body.code?.trim();
    if (!code || !(subscriptionFeedbackCodes as readonly string[]).includes(code)) {
      return invalid("code must be one of: cancel_price, cancel_low_value, cancel_too_noisy, cancel_other.");
    }
    const common = validateCommon(body);
    if (!common.ok) return common.response;

    const tier = await store.getSubscriptionTier(userId);
    const nowIso = new Date().toISOString();
    const rid = requestId(req);
    const queued = await store.enqueueUserFeedback({
      id: createId(),
      userId,
      feedbackType: "subscription",
      code: code as SubscriptionFeedbackCode,
      severity: common.severity,
      sourceSurface: common.sourceSurface,
      userTier: tier,
      message: common.message,
      metadata: { request_id: rid },
      triageStatus: "new",
      routeStatus: "pending",
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    await appendAudit(store, "feedback.subscription_submitted", {
      request_id: rid,
      route: path,
      feedback_id: queued.id,
      code,
      severity: common.severity,
      source_surface: common.sourceSurface,
      user_tier: tier,
    }, userId);
    return accepted(queued);
  };
}

interface AppFeedbackBody {
  message?: unknown;
  source_surface?: unknown;
  app_version?: unknown;
  os_version?: unknown;
}

// One person can send this many messages an hour. The page says so when the limit is reached.
export const APP_MESSAGES_PER_HOUR = 5;
const HOUR_MS = 3_600_000;

// A short label such as "1.0.0 (1012)" or "Android 16". Anything else is left out.
function shortLabel(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length > 0 && text.length <= 40 && /^[\w .()+-]+$/.test(text) ? text : undefined;
}

// A message that hangs on no Deep Dive: a problem, or something that is missing. The app has no accounts, so
// nobody can answer it; the owner reads it on the numbers page.
export function appFeedbackHandler({ store }: ResearchDeps, now: () => Date = () => new Date()) {
  return async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const userId = requireUserId(auth.userId);
    const body = await readJsonBody<AppFeedbackBody>(req);
    const message = normalizeFeedbackMessage(body.message);
    if (!message) return invalid("message is required and must be at most 2000 characters.");
    const sourceSurface = typeof body.source_surface === "string" && body.source_surface.trim()
      ? body.source_surface.trim()
      : "settings";
    if (sourceSurface.length > 100) return invalid("source_surface must be at most 100 characters.");

    const at = now();
    const tier = await store.getSubscriptionTier(userId);
    const nowIso = at.toISOString();
    const rid = requestId(req);
    const appVersion = shortLabel(body.app_version);
    const osVersion = shortLabel(body.os_version);
    // The count and the insert are one locked step in the store, so calls sent together cannot all pass.
    const queued = await store.enqueueUserFeedbackWithin({
      id: createId(),
      userId,
      feedbackType: "app",
      code: "message",
      severity: "normal",
      sourceSurface,
      userTier: tier,
      message,
      metadata: {
        request_id: rid,
        ...(appVersion ? { app_version: appVersion } : {}),
        ...(osVersion ? { os_version: osVersion } : {}),
      },
      triageStatus: "new",
      routeStatus: "not_applicable",
      createdAt: nowIso,
      updatedAt: nowIso,
    }, { since: new Date(at.getTime() - HOUR_MS).toISOString(), max: APP_MESSAGES_PER_HOUR });
    if (!queued) {
      return json({
        error: "rate_limited",
        error_message: "You sent several messages in the last hour. Please try again later.",
      }, 429);
    }
    // The words of the message stay out of the action log.
    await appendAudit(store, "feedback.app_submitted", {
      request_id: rid,
      route: path,
      feedback_id: queued.id,
      source_surface: sourceSurface,
      user_tier: tier,
    }, userId);
    return accepted(queued);
  };
}
