// Feature "jobs". Owner: M2 (docs/rebuild/OWNERSHIP.md). POST /jobs and GET /jobs/:id (contract.md, Jobs).
import { readJson } from "../../../_shared/http.ts";
import { checkRateLimit, type LimitRule } from "../../../_lib/store/rate_limit.ts";
import { createDeepDiveJob, getDeepDiveJob } from "../../../_lib/jobs/service.ts";
import { jobsDeps, requestIdOf } from "../../../_lib/jobs/wiring.ts";
import type { FeatureModule, RouteContext } from "../../router.ts";

// Audit S8: starting a Deep Dive costs runner minutes, so POST /jobs has its own per-IP limit.
const CREATE_JOB_RULE: LimitRule = { bucket: "jobs_create", max: 10, windowSeconds: 60 };

export const feature: FeatureModule = {
  name: "jobs",
  owner: "M2",
  routes: [
    {
      method: "POST",
      path: "/jobs",
      auth: "user",
      handler: async ({ req, auth }: RouteContext) => {
        const limited = await checkRateLimit(req, CREATE_JOB_RULE, "/jobs");
        if (limited) return limited;
        const body = await readJson<{ ticker?: unknown; period?: unknown }>(req);
        return createDeepDiveJob(jobsDeps(), {
          userId: auth.userId!,
          ticker: body?.ticker,
          period: body?.period,
          requestId: requestIdOf(req),
        });
      },
    },
    {
      method: "GET",
      path: "/jobs/:id",
      auth: "user",
      handler: ({ params, auth }: RouteContext) =>
        getDeepDiveJob(jobsDeps(), { userId: auth.userId!, jobId: params.id }),
    },
  ],
};
