// Push + inbox row for one alert. Replaces the repeated "sendNotification, invalidate bad tokens,
// recordAlertLedgerItem" blocks of the old server.
//
// Inbox rule: the alert_ledger row is written first, whatever push does then, and delivery_state says what really
// happened (see _lib/push/delivery_state.ts). Retries: callers pass a stable alert id; only who writes that row sends, so a
// run that starts twice or was cut off tells nobody twice.
import { logError } from "../../_shared/log.ts";
import { deliveryStateFor } from "../push/delivery_state.ts";
import type { EvaluatorDeps } from "./deps.ts";
import { recordConvictionJournalEntryFromAlert } from "./journal.ts";
import type { PushResult } from "./push_port.ts";
import type {
  AlertLedgerCategory,
  AlertLedgerRecord,
  AlertRouteTarget,
  NotificationType,
  PushTarget,
} from "./types.ts";
import { alertLedgerContextFromData, notificationCategory } from "./util.ts";

export interface PushTally {
  attempted: number;
  delivered: number;
  failed: number;
}

export function emptyTally(): PushTally {
  return { attempted: 0, delivered: 0, failed: 0 };
}

export function addTally(
  tally: PushTally,
  result: { attempted: number; delivered: number; failed: number },
): void {
  tally.attempted += result.attempted;
  tally.delivered += result.delivered;
  tally.failed += result.failed;
}

export async function sendPush(
  deps: EvaluatorDeps,
  targets: PushTarget[],
  payload: {
    notificationType: NotificationType;
    route: string;
    title: string;
    body: string;
    data: Record<string, string>;
  },
): Promise<PushResult> {
  if (targets.length === 0) return { attempted: 0, delivered: 0, failed: 0, skipped: 0, invalidTargets: [] };
  let result: PushResult;
  try {
    result = await deps.push.send(targets, payload);
  } catch (err) {
    logError("Push sender failed", { error: err instanceof Error ? err.name : "unknown" });
    return { ...noPush, attempted: targets.length, failed: targets.length };
  }
  for (const t of result.invalidTargets) {
    await deps.store.invalidateDevice({
      userId: t.userId,
      installationId: t.installationId,
      at: deps.now().toISOString(),
      reason: "fcm_invalid_registration",
    });
  }
  return result;
}

export interface LedgerInput {
  id: string;
  userId: string;
  notificationType: NotificationType;
  category?: AlertLedgerCategory;
  route: AlertRouteTarget;
  title: string;
  body: string;
  reasonCode: string;
  reasonText: string;
  deliveryState: AlertLedgerRecord["deliveryState"];
  data?: Record<string, string>;
}

// Writes the inbox row and, for Pro users, the conviction journal entry. Returns undefined when the
// row already existed (retry).
export async function recordAlertLedgerItem(
  deps: EvaluatorDeps,
  input: LedgerInput,
): Promise<AlertLedgerRecord | undefined> {
  const now = deps.now().toISOString();
  const alert: AlertLedgerRecord = {
    id: input.id,
    userId: input.userId,
    notificationType: input.notificationType,
    category: input.category ?? notificationCategory(input.notificationType),
    route: input.route,
    title: input.title,
    body: input.body,
    reasonCode: input.reasonCode,
    reasonText: input.reasonText,
    deliveryState: input.deliveryState,
    context: alertLedgerContextFromData(input.data),
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await deps.store.insertAlertLedgerItem(alert);
  if (!inserted) return undefined;
  try {
    await recordConvictionJournalEntryFromAlert(deps, alert);
  } catch (err) {
    // The row is there, so no later run comes back to this alert: it must still go out.
    logError("Timeline entry for an alert failed", { error: err instanceof Error ? err.name : "unknown" });
  }
  return alert;
}

export interface DeliverInput {
  alertId: string;
  userId: string;
  targets: PushTarget[];
  notificationType: NotificationType;
  category?: AlertLedgerCategory;
  route: AlertRouteTarget;
  title: string;
  body: string;
  reasonCode: string;
  reasonText: string;
  // Push data (alert_id is added here).
  pushData: Record<string, string>;
  // Data that becomes the ledger context.
  ledgerData: Record<string, string>;
}

export interface DeliverResult {
  duplicate: boolean;
  push: PushResult;
  alert?: AlertLedgerRecord;
}

const noPush: PushResult = { attempted: 0, delivered: 0, failed: 0, skipped: 0, invalidTargets: [] };

// What the row says while the push is on its way. A run that is cut off in between leaves it as failed, not as sent.
export const stateBeforePush = (targets: PushTarget[]) => targets.length > 0 ? "failed" : "not_sent";

export async function deliverAlert(deps: EvaluatorDeps, input: DeliverInput): Promise<DeliverResult> {
  const before = stateBeforePush(input.targets);
  const alert = await recordAlertLedgerItem(deps, {
    id: input.alertId,
    userId: input.userId,
    notificationType: input.notificationType,
    category: input.category,
    route: input.route,
    title: input.title,
    body: input.body,
    reasonCode: input.reasonCode,
    reasonText: input.reasonText,
    deliveryState: before,
    data: input.ledgerData,
  });
  if (!alert) return { duplicate: true, push: noPush };
  const push = await sendPush(deps, input.targets, {
    notificationType: input.notificationType,
    route: input.route,
    title: input.title,
    body: input.body,
    data: { alert_id: input.alertId, ...input.pushData },
  });
  alert.deliveryState = deliveryStateFor(push);
  if (alert.deliveryState !== before) await deps.store.setAlertDeliveryState(alert.id, alert.deliveryState);
  return { duplicate: false, push, alert };
}

const AT_ONCE = 20;

// Tells many people, 20 at the same time. One failure stops nobody else; it is thrown at the end. false: `stop` said so
// before everybody was told.
export async function tellAll<T>(
  people: T[],
  tell: (person: T) => Promise<void>,
  stop: () => boolean = () => false,
): Promise<boolean> {
  let next = 0;
  const errors: unknown[] = [];
  const worker = async () => {
    while (next < people.length && !stop()) {
      try {
        await tell(people[next++]);
      } catch (err) {
        errors.push(err);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, people.length) }, worker));
  if (errors.length > 0) throw errors[0];
  return next >= people.length;
}
