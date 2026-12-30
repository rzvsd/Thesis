// Step 2 of the runner: run the existing Dexter pipeline (apps/dexter-worker, built to dist/) for the
// claimed job, then call complete or fail. Usage: node jobs/deep-dive/main.mts <claim.json>
// The Redis queue consumer of the old worker is not used.
import { appendFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import process from "node:process";
import { conclude } from "../../supabase/functions/_lib/reports/deep_dive_v2/conclusions.ts";
import {
  type AnalysisRequest,
  buildRunLog,
  jsonLogger,
  missingAiTexts,
  missingNumbers,
  postRunLog,
  reportFailure,
  runClaimedDetailed,
  runLogMarkdown,
  type RunOutcome,
  wrongNumbers,
} from "./runner.mts";

const require = createRequire(import.meta.url);
const dist = "../../apps/dexter-worker/dist/apps/dexter-worker/src";
const shared = "../../apps/dexter-worker/dist/supabase/functions/_lib";

const request = JSON.parse(
  readFileSync(process.argv[2], "utf-8"),
) as AnalysisRequest;
const api = {
  baseUrl: process.env.THESIS_API_URL ?? "",
  token: process.env.THESIS_INTERNAL_TOKEN ?? "",
};

const startedAt = new Date();
let result: RunOutcome;
let usage: unknown;
let fixtureMode = (process.env.DEXTER_FIXTURE_MODE ?? "true").trim().toLowerCase() !== "false";
let configured: { provider: string; model: string } | undefined;
try {
  const { loadConfig, validateLiveModeConfig, resolveLiveProviderAttempts } = require(`${dist}/config.js`);
  const { runAnalysisPipeline } = require(`${dist}/pipeline.js`);
  const { trackDeepDiveLlmUsage, runUsageFromError } = require(`${dist}/llm-usage.js`);
  const { executableSectionDefinitions } = require(`${dist}/sections.js`);
  const { STRICTNESS, verdict } = require(`${shared}/figure_check/rule.js`);
  const aiSections: string[] = executableSectionDefinitions.map((section: { id: string }) => section.id);
  // Owner, 2026-12-24: Deep Dives cost nothing until the app is live, so the runner makes no AI calls. The page does not
  // show the AI texts. DEXTER_AI_CALLS=true (an env line in rebuild-deep-dive.yml) brings them back.
  const config = loadConfig({
    ...process.env,
    DEXTER_AI_CALLS: process.env.DEXTER_AI_CALLS || "false",
    PRODUCT_API_INTERNAL_BASE_URL: api.baseUrl,
    INTERNAL_WORKER_TOKEN: api.token,
  });
  fixtureMode = config.fixtureMode;
  configured = resolveLiveProviderAttempts(config)[0];
  const errors: string[] = validateLiveModeConfig(config);
  if (errors.length > 0) {
    throw new Error(`Invalid runner configuration: ${errors.join("; ")}`);
  }
  jsonLogger.info("Deep Dive engine", {
    job_id: request.job_id,
    fixture_mode: config.fixtureMode,
    ai_calls: config.aiCallsEnabled,
    provider: configured?.provider,
    model: configured?.model,
  });

  result = await runClaimedDetailed(api, request, async (req) => {
    try {
      let secDown = false;
      const tracked = await trackDeepDiveLlmUsage(
        config,
        { job_id: req.job_id, ticker: req.ticker },
        () =>
          runAnalysisPipeline(req, config, {
            factPack: {
              conclude,
              build: {
                onSecDown: () => {
                  secDown = true;
                },
              },
            },
          }),
      );
      usage = tracked.usage;
      // Fixture text is not written by an AI engine, so there is nothing to check there.
      const { result: made } = tracked;
      const differs = () =>
        wrongNumbers(made, (pack) => verdict(pack, { strictness: STRICTNESS, priced: false }));
      const problem = config.fixtureMode
        ? undefined
        : config.aiCallsEnabled
        ? (req.period ? missingNumbers(made, req.period, secDown) : undefined) ?? differs() ??
          missingAiTexts(made, aiSections)
        : missingNumbers(made, req.period, secDown) ?? differs();
      return { report: tracked.result, usage: tracked.usage, problem, testData: config.fixtureMode };
    } catch (err) {
      usage = runUsageFromError(err);
      throw err;
    }
  });
} catch (err) {
  jsonLogger.error("Runner setup failed", { job_id: request.job_id });
  const message = err instanceof Error ? err.message : String(err);
  await reportFailure(api, request.job_id, message);
  result = { outcome: "failed", error_message: message };
}

const runLog = buildRunLog({
  request,
  outcome: result,
  startedAt,
  finishedAt: new Date(),
  fixtureMode,
  configured,
  usage,
  runUrl: process.env.RUN_URL,
});
await postRunLog(api, runLog);
if (process.env.GITHUB_STEP_SUMMARY) {
  try {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, runLogMarkdown(runLog));
  } catch {
    jsonLogger.error("Run summary not written", { job_id: request.job_id });
  }
}
// A failed Deep Dive is a normal outcome, not a broken run: exit 0 either way so Actions does not retry.
jsonLogger.info("Runner finished", {
  job_id: request.job_id,
  outcome: result.outcome,
  duration_ms: runLog.duration_ms,
  provider: runLog.provider,
  model: runLog.model,
});
