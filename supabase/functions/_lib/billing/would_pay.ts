// "Would you pay EUR 9.99 for this?" at the end of a Deep Dive. One answer per person and report: a later one replaces
// it. The numbers page counts them (_lib/ops/numbers.ts).
import { db, type Sql } from "../../_shared/db.ts";
import { stableId } from "../evaluators/util.ts";
import type { UserFeedbackQueueRecord } from "../research/types.ts";

export const wouldPayId = (userId: string, reportId: string): Promise<string> =>
  stableId(`would_pay:${userId}:${reportId}`);

// The row's id is made from the person and the report, so the primary key keeps it to one.
export async function saveWouldPay(a: UserFeedbackQueueRecord, sql: Sql = db()): Promise<void> {
  await sql`
    insert into user_feedback_queue (id, user_id, feedback_type, code, severity, source_surface, user_tier, report_id,
      ticker, message, metadata, triage_status, route_status, created_at, updated_at)
    values (${a.id}, ${a.userId}, ${a.feedbackType}, ${a.code}, ${a.severity}, ${a.sourceSurface}, ${a.userTier},
      ${a.reportId ?? null}, ${a.ticker ?? null}, ${a.message}, ${sql.json(a.metadata as never)},
      ${a.triageStatus}, ${a.routeStatus}, ${a.createdAt}, ${a.updatedAt})
    on conflict (id) do update set
      code = excluded.code, source_surface = excluded.source_surface, metadata = excluded.metadata,
      -- The same answer sent again without words keeps the words of the first time.
      message = case when excluded.message = '' and excluded.code = user_feedback_queue.code
                     then user_feedback_queue.message else excluded.message end,
      created_at = excluded.created_at, updated_at = excluded.updated_at`;
}
