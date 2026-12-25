// Scenario stress cards: template profiles, a run over the followed names, and the views. The score of a name comes
// from its own yearly report (scenario_scores.ts, DECISIONS D11).
import type { ResearchStore } from "./store.ts";
import { scoreScenario } from "./scenario_scores.ts";
import { scenarioShocks, shockLabel } from "./scenario_shocks.ts";
import type { StressReader } from "./stress_companies.ts";
import type {
  KillSwitchDirection,
  KillSwitchSignalType,
  ScenarioStressImpactRecord,
  ScenarioStressRuleSuggestionRecord,
  ScenarioStressRunRecord,
  ScenarioStressTemplateId,
  ScenarioStressTemplateRecord,
} from "./types.ts";
import { clampNumber, createId, roundTo } from "./util.ts";

interface ScenarioStressTemplateProfile {
  scenarioId: ScenarioStressTemplateId;
  signalType: KillSwitchSignalType;
  direction: KillSwitchDirection;
  rationaleLead: string;
  // What the score is made of, in one sentence.
  scoredOn: string;
  conditionFragment: string;
}

const scenarioStressTemplateProfiles: Record<ScenarioStressTemplateId, ScenarioStressTemplateProfile> = {
  rates_higher_for_longer: {
    scenarioId: "rates_higher_for_longer",
    signalType: "macro_regime",
    direction: "above",
    rationaleLead: "When rates stay high, companies with a lot of debt pay more for it.",
    scoredOn: "how much of its operating profit goes to interest on its debt",
    conditionFragment: "rates stay high and valuation support weakens",
  },
  recession_in_6m: {
    scenarioId: "recession_in_6m",
    signalType: "thesis_state",
    direction: "below",
    rationaleLead: "A recession cuts demand, which can hurt growth and margins faster than expected.",
    scoredOn: "its worst year for sales since 2008 and how much of each sale it keeps as profit",
    conditionFragment: "demand stays soft and your confidence in the thesis drops",
  },
  usd_up_10: {
    scenarioId: "usd_up_10",
    signalType: "macro_regime",
    direction: "above",
    rationaleLead: "A strong dollar shrinks what companies earn abroad.",
    scoredOn: "how much of its profit is made abroad",
    conditionFragment: "the dollar stays strong and overseas assumptions weaken",
  },
  ai_hype_burst: {
    scenarioId: "ai_hype_burst",
    signalType: "news_sentiment",
    direction: "below",
    rationaleLead:
      "If AI excitement fades, high growth hopes and high share prices both come under pressure.",
    scoredOn:
      "how fast a technology company's sales grew in three years, and how much more of its sales it spends on equipment such as data centres",
    conditionFragment: "AI sentiment sours and results start to disappoint",
  },
  oil_120_spike: {
    scenarioId: "oil_120_spike",
    signalType: "macro_regime",
    direction: "above",
    rationaleLead: "High energy costs squeeze margins and can cut demand.",
    scoredOn: "what it spends on fuel and how much of each sale it keeps as profit",
    conditionFragment: "energy costs stay high and margin assumptions weaken",
  },
};

export function scenarioStressImpactLevelFromScore(
  score: number,
): "none" | "watch" | "elevated" | "high" | "critical" {
  if (score >= 0.86) return "critical";
  if (score >= 0.7) return "high";
  if (score >= 0.52) return "elevated";
  if (score >= 0.32) return "watch";
  return "none";
}

function scenarioStressThesisBreakLikelihoodFromScore(
  score: number,
): "low" | "moderate" | "high" | "very_high" {
  if (score >= 0.86) return "very_high";
  if (score >= 0.7) return "high";
  if (score >= 0.48) return "moderate";
  return "low";
}

export async function runScenarioStressEvaluation(store: ResearchStore, readCompanies: StressReader, input: {
  userId: string;
  scenarioId: ScenarioStressTemplateId;
  asOf: string;
  nowIso: string;
  // Only these companies. Missing: every name the user follows.
  tickers?: string[];
  // How hard the scenario hits. Missing: its usual size.
  shock?: number;
}): Promise<{
  run: ScenarioStressRunRecord;
  impacts: ScenarioStressImpactRecord[];
  suggestions: ScenarioStressRuleSuggestionRecord[];
}> {
  const profile = scenarioStressTemplateProfiles[input.scenarioId];
  const spec = scenarioShocks[input.scenarioId];
  const shock = input.shock ?? spec.default;
  const names = (input.tickers ?? await store.listWatchlistTickersByUser(input.userId))
    .map((ticker) => ticker.trim().toUpperCase())
    .filter((ticker) => ticker.length > 0)
    .sort((left, right) => left.localeCompare(right));
  const companies = await readCompanies(names);

  const impacts: ScenarioStressImpactRecord[] = [];
  const suggestions: ScenarioStressRuleSuggestionRecord[] = [];
  const noFigures: string[] = [];
  const waiting: string[] = [];

  for (const ticker of names) {
    const company = companies.get(ticker) ?? "waiting";
    if (company === "waiting") {
      waiting.push(ticker);
      continue;
    }
    const scored = company === "none" ? null : scoreScenario(input.scenarioId, company.facts, shock);
    if (company === "none" || !scored) {
      noFigures.push(ticker);
      continue;
    }
    const stressScore = scored.score;
    const impactLevel = scenarioStressImpactLevelFromScore(stressScore);
    // A name the scenario hardly touches is kept too: its figure says why.
    const thesisBreakLikelihood = scenarioStressThesisBreakLikelihoodFromScore(stressScore);
    impacts.push({
      id: createId(),
      scenarioRunId: "",
      userId: input.userId,
      ticker,
      impactLevel,
      thesisBreakLikelihood,
      stressScore,
      rationale: scored.line,
      evidenceRefs: [company.reportUrl],
      createdAt: input.nowIso,
    });

    if (impactLevel === "elevated" || impactLevel === "high" || impactLevel === "critical") {
      suggestions.push({
        id: createId(),
        scenarioRunId: "",
        userId: input.userId,
        ticker,
        signalType: profile.signalType,
        direction: profile.direction,
        conditionText: `Watch for signs that ${profile.conditionFragment}.`,
        // The app adds the ticker, and the scenario's lead is said once, in the run summary. A suggestion never
        // becomes a rule by itself, so the line says so.
        rationale: "This is not set as an alert.",
        confidence: roundTo(clampNumber(stressScore * 0.88 + 0.08, 0, 1), 4),
        createdAt: input.nowIso,
      });
    }
  }

  const runId = createId();
  const impactsWithRun = impacts.map((impact) => ({ ...impact, scenarioRunId: runId }));
  const suggestionsWithRun = suggestions.map((suggestion) => ({ ...suggestion, scenarioRunId: runId }));
  const criticalCount = impactsWithRun.filter((impact) => impact.impactLevel === "critical").length;
  // The counts are in the run's fields (the app shows them as KPIs). The summary says what the scenario does, what the
  // scores are made of, and which names have none.
  const summary = [
    profile.rationaleLead,
    // A run is stored without its size, so the summary says it when it is not the usual one.
    ...(shock !== spec.default ? [`You set it to ${shockLabel(spec, shock)}.`] : []),
    `Each score comes from the company's latest yearly report: ${profile.scoredOn}. It is not a forecast.`,
    ...(noFigures.length > 0
      ? [`No score, because the reports lack the figures: ${noFigures.join(", ")}.`]
      : []),
    ...(waiting.length > 0 ? [`Not read yet: ${waiting.join(", ")}. Run this again in a minute.`] : []),
  ].join(" ");

  const run = await store.createScenarioStressRun({
    id: runId,
    scenarioId: input.scenarioId,
    userId: input.userId,
    status: waiting.length > 0 ? "degraded" : "completed",
    runMode: "manual",
    asOf: input.asOf,
    totalNames: names.length,
    impactedNames: impactsWithRun.filter((impact) => impact.impactLevel !== "none").length,
    criticalNames: criticalCount,
    summary,
    createdAt: input.nowIso,
    completedAt: input.nowIso,
  });
  const createdImpacts = await store.createScenarioStressImpacts(impactsWithRun);
  const createdSuggestions = await store.createScenarioStressRuleSuggestions(suggestionsWithRun);
  return { run, impacts: createdImpacts, suggestions: createdSuggestions };
}

function routeTarget(input: {
  scenarioId: ScenarioStressTemplateId;
  scenarioRunId: string;
  ticker?: string;
  ruleId?: string;
}) {
  return {
    open_tab: "research" as const,
    scenario_id: input.scenarioId,
    scenario_run_id: input.scenarioRunId,
    ...(input.ticker ? { ticker: input.ticker } : {}),
    ...(input.ruleId ? { rule_id: input.ruleId } : {}),
  };
}

export function toScenarioStressTemplateView(record: ScenarioStressTemplateRecord) {
  return {
    scenario_id: record.templateId,
    title: record.title,
    summary: record.summary,
    hypothesis: record.hypothesis,
    active: record.isActive,
    // Additive: the slider that sets how hard it hits.
    shock: scenarioShocks[record.templateId],
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

export function buildScenarioStressRunResponse(input: {
  run: ScenarioStressRunRecord;
  impacts: ScenarioStressImpactRecord[];
  suggestions: ScenarioStressRuleSuggestionRecord[];
}) {
  const run = input.run;
  return {
    data: {
      run: {
        scenario_run_id: run.id,
        scenario_id: run.scenarioId,
        user_id: run.userId,
        status: run.status,
        run_mode: run.runMode,
        as_of: run.asOf,
        total_names: run.totalNames,
        impacted_names: run.impactedNames,
        critical_names: run.criticalNames,
        summary: run.summary,
        route: routeTarget({ scenarioId: run.scenarioId, scenarioRunId: run.id }),
        created_at: run.createdAt,
        completed_at: run.completedAt,
      },
      impacts: input.impacts.map((record) => ({
        scenario_impact_id: record.id,
        scenario_run_id: record.scenarioRunId,
        user_id: record.userId,
        ticker: record.ticker,
        impact_level: record.impactLevel,
        thesis_break_likelihood: record.thesisBreakLikelihood,
        stress_score: record.stressScore,
        rationale: record.rationale,
        evidence_refs: [...record.evidenceRefs],
        route: routeTarget({ scenarioId: run.scenarioId, scenarioRunId: run.id, ticker: record.ticker }),
        created_at: record.createdAt,
      })),
      rule_suggestions: input.suggestions.map((record) => ({
        scenario_rule_suggestion_id: record.id,
        scenario_run_id: record.scenarioRunId,
        user_id: record.userId,
        ticker: record.ticker,
        signal_type: record.signalType,
        direction: record.direction,
        condition_text: record.conditionText,
        rationale: record.rationale,
        confidence: record.confidence,
        route: routeTarget({
          scenarioId: run.scenarioId,
          scenarioRunId: run.id,
          ticker: record.ticker,
          ruleId: record.id,
        }),
        created_at: record.createdAt,
      })),
    },
  };
}
