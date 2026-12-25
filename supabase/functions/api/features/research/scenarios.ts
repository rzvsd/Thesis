// Scenario stress cards: GET /v1/scenarios/templates, POST /v1/scenarios/runs, GET /v1/scenarios/runs/:id.
// Pro only (403 upgrade_required, feature scenario_stress).
import { json } from "../../../_shared/http.ts";
import { appendAudit, requestId } from "../../../_lib/research/audit.ts";
import { readJsonBody, requireUserId, type ResearchDeps } from "../../../_lib/research/deps.ts";
import {
  buildScenarioStressRunResponse,
  runScenarioStressEvaluation,
  toScenarioStressTemplateView,
} from "../../../_lib/research/scenario_stress.ts";
import { type ScenarioStressTemplateId, scenarioStressTemplateIds } from "../../../_lib/research/types.ts";
import { buildUpgradeRequiredPayload, dateInTimeZone, isStrictIsoDate } from "../../../_lib/research/util.ts";
import { isShockValue, scenarioShocks } from "../../../_lib/research/scenario_shocks.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import type { RouteContext } from "../../router.ts";

// Companies one run can be asked for by name.
const MAX_TICKERS = 50;

const upgrade = () =>
  json(
    buildUpgradeRequiredPayload("scenario_stress", "Scenario stress cards are available on the Pro tier."),
    403,
  );

export function scenarioTemplatesHandler({ store }: ResearchDeps) {
  return async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const userId = requireUserId(auth.userId);
    if ((await store.getSubscriptionTier(userId)) !== "PRO") return upgrade();
    const templates = await store.listScenarioStressTemplates({ includeInactive: false, limit: 20 });
    await appendAudit(store, "scenario_stress.templates_listed", {
      request_id: requestId(req),
      route: path,
      count: templates.length,
    }, userId);
    return json({ data: templates.map(toScenarioStressTemplateView) });
  };
}

export function scenarioRunCreateHandler({ store, readStressCompanies }: ResearchDeps) {
  return async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const userId = requireUserId(auth.userId);
    if ((await store.getSubscriptionTier(userId)) !== "PRO") return upgrade();

    const body = await readJsonBody<
      { scenario_id?: string; as_of?: string; shock?: unknown; tickers?: unknown }
    >(req);
    const scenarioId = body.scenario_id as ScenarioStressTemplateId | undefined;
    if (!scenarioId || !scenarioStressTemplateIds.includes(scenarioId)) {
      return json({
        error: "validation_failed",
        error_message: `scenario_id must be one of: ${scenarioStressTemplateIds.join(", ")}.`,
      }, 422);
    }

    const template = await store.getScenarioStressTemplate(scenarioId);
    if (!template || !template.isActive) {
      return json({ error: "scenario_not_found", error_message: "This stress test is not there." }, 404);
    }

    let asOf = dateInTimeZone(new Date(), "America/New_York");
    if (body.as_of !== undefined) {
      if (!isStrictIsoDate(body.as_of)) {
        return json({
          error: "validation_failed",
          error_message: "as_of must be a valid ISO date (YYYY-MM-DD).",
        }, 422);
      }
      asOf = body.as_of;
    }

    const shock = scenarioShocks[scenarioId];
    if (body.shock !== undefined && !isShockValue(shock, body.shock)) {
      return json({
        error: "validation_failed",
        error_message: `shock must be a number from ${shock.min} to ${shock.max}.`,
      }, 422);
    }
    const tickers = body.tickers === undefined ? undefined : tickersOf(body.tickers);
    if (tickers === null) {
      return json({
        error: "validation_failed",
        error_message: `tickers must be a list of 1 to ${MAX_TICKERS} US symbols.`,
      }, 422);
    }

    const evaluation = await runScenarioStressEvaluation(store, readStressCompanies, {
      userId,
      scenarioId,
      asOf,
      nowIso: new Date().toISOString(),
      ...(tickers ? { tickers } : {}),
      ...(body.shock !== undefined ? { shock: body.shock as number } : {}),
    });
    await appendAudit(store, "scenario_stress.run_created", {
      request_id: requestId(req),
      route: path,
      scenario_id: scenarioId,
      scenario_run_id: evaluation.run.id,
      impacted_names: evaluation.run.impactedNames,
      critical_names: evaluation.run.criticalNames,
    }, userId);
    return json(buildScenarioStressRunResponse(evaluation));
  };
}

// null: not a list this route takes.
function tickersOf(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const tickers = [...new Set(raw.map(normalizeTicker))];
  if (tickers.length === 0 || tickers.length > MAX_TICKERS || tickers.includes(undefined)) return null;
  return tickers as string[];
}

export function scenarioRunGetHandler({ store }: ResearchDeps) {
  return async ({ req, path, params, auth }: RouteContext): Promise<Response> => {
    const userId = requireUserId(auth.userId);
    if ((await store.getSubscriptionTier(userId)) !== "PRO") return upgrade();
    const scenarioRunId = params.id;
    const run = await store.getScenarioStressRun({ id: scenarioRunId, userId });
    if (!run) {
      return json(
        { error: "scenario_run_not_found", error_message: "This stress test is no longer there." },
        404,
      );
    }
    const impacts = await store.listScenarioStressImpactsByRun({ scenarioRunId, userId });
    const suggestions = await store.listScenarioStressRuleSuggestionsByRun({ scenarioRunId, userId });
    await appendAudit(store, "scenario_stress.run_retrieved", {
      request_id: requestId(req),
      route: path,
      scenario_run_id: scenarioRunId,
      scenario_id: run.scenarioId,
      impact_count: impacts.length,
      suggestion_count: suggestions.length,
    }, userId);
    return json(buildScenarioStressRunResponse({ run, impacts, suggestions }));
  };
}
