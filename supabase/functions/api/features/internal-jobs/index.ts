// Feature "internal-jobs". Owner: M2 (docs/rebuild/OWNERSHIP.md). The runner's routes (H5), behind the
// internal token: claim, complete, fail, the comparable-report read the pipeline uses, and the run log + owner test
// runs (_lib/jobs/run_log.ts). And the Worker's morning timer (_lib/jobs/timer.ts).
import { fromFrontDoor } from "../../../_shared/auth.ts";
import { db } from "../../../_shared/db.ts";
import { json, readJson } from "../../../_shared/http.ts";
import { comparableLatest } from "../../../_lib/jobs/historical.ts";
import { listRunLogs, postgresRunLogStore, recordRunLog, startTestRuns } from "../../../_lib/jobs/run_log.ts";
import { checkRefundsQuietly } from "../../../_lib/billing/refunds.ts";
import { claimJob, completeJob, failJob } from "../../../_lib/jobs/service.ts";
import { startDueJobs } from "../../../_lib/jobs/timer.ts";
import { background, jobsDeps, requestIdOf } from "../../../_lib/jobs/wiring.ts";
import { watchQuietly } from "../../../_lib/ops/watch.ts";
import { watchDeps } from "../../../_lib/ops/wiring.ts";
import type { FeatureModule, RouteContext } from "../../router.ts";

export const feature: FeatureModule = {
  name: "internal-jobs",
  owner: "M2",
  routes: [
    {
      // Only the Worker's own timer gets in: it has the edge token, and the Worker drops every x-thesis-* header
      // that a visitor sends, so nobody else can add x-thesis-timer to it.
      method: "POST",
      path: "/internal/timer",
      auth: "none",
      handler: async ({ req }: RouteContext) => {
        if (!fromFrontDoor(req) || req.headers.get("x-thesis-timer") !== "1") {
          return json({ status: "not_found" }, 404);
        }
        const result = await startDueJobs();
        // The same call looks for things that need the owner and sends an alarm for each (DECISIONS D16).
        const watch = await watchQuietly(watchDeps(), result.failed);
        // Asks Google Play for refunds once a day, after the answer: a slow Google holds nothing up.
        background(checkRefundsQuietly());
        return json({ ...result, alarms: watch?.sent ?? [] }, result.failed.length > 0 ? 502 : 200);
      },
    },
    {
      method: "POST",
      path: "/internal/jobs/:id/claim",
      auth: "internal",
      handler: async ({ req, params }: RouteContext) => {
        const body = await readJson<{ run_url?: string }>(req);
        return claimJob(jobsDeps(), { jobId: params.id, runUrl: body?.run_url, requestId: requestIdOf(req) });
      },
    },
    {
      method: "POST",
      path: "/internal/jobs/:id/complete",
      auth: "internal",
      handler: async ({ req, params }: RouteContext) => {
        const body = await readJson<{ report?: unknown; llm_usage?: unknown; test_data?: unknown }>(req);
        return completeJob(jobsDeps(), { jobId: params.id, body, requestId: requestIdOf(req) });
      },
    },
    {
      method: "POST",
      path: "/internal/jobs/:id/fail",
      auth: "internal",
      handler: async ({ req, params }: RouteContext) => {
        const body = await readJson<{ error_message?: unknown }>(req);
        return failJob(jobsDeps(), {
          jobId: params.id,
          errorMessage: body?.error_message,
          requestId: requestIdOf(req),
        });
      },
    },
    {
      method: "POST",
      path: "/internal/jobs/:id/run-log",
      auth: "internal",
      handler: async ({ req, params }: RouteContext) => {
        const deps = jobsDeps();
        return recordRunLog(
          { store: deps.store, runLogs: postgresRunLogStore(db()) },
          { jobId: params.id, body: await readJson(req) },
        );
      },
    },
    {
      method: "GET",
      path: "/internal/deep-dive/runs",
      auth: "internal",
      handler: ({ url }: RouteContext) => listRunLogs({ runLogs: postgresRunLogStore(db()) }, url),
    },
    {
      method: "POST",
      path: "/internal/deep-dive/test-runs",
      auth: "internal",
      handler: async ({ req }: RouteContext) => startTestRuns(jobsDeps(), await readJson(req)),
    },
    {
      method: "GET",
      path: "/internal/reports/comparable-latest",
      auth: "internal",
      handler: ({ url }: RouteContext) => {
        const deps = jobsDeps();
        return comparableLatest({
          store: deps.store,
          artifacts: deps.artifacts,
          enrichIssuer: deps.effects.enrichIssuer,
        }, url);
      },
    },
  ],
};
