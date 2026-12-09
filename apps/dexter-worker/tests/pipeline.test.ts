import assert from "node:assert/strict";
import test from "node:test";

import type { AnalysisRequest, ReportSection } from "../../../packages/contracts/src";

import { loadConfig, resolveLiveProviderAttempts, validateLiveModeConfig } from "../src/config";
import { runAnalysisPipeline } from "../src/pipeline";
import { loadRuntimePrompts } from "../src/prompt-store";
import { validateAnalysisReport } from "../src/schema-validation";

function buildRequest(ticker: string): AnalysisRequest {
  return {
    request_id: `req-${ticker.toLowerCase()}`,
    type: "deep_dive",
    ticker,
    job_id: `job-${ticker.toLowerCase()}`,
    requested_at: "2026-03-15T12:00:00.000Z",
    options: {}
  };
}

function buildFixtureConfig(overrides: Record<string, string> = {}) {
  return loadConfig({
    ...process.env,
    DEXTER_FIXTURE_MODE: "true",
    ...overrides
  });
}

function findSection(sections: ReportSection[], sectionId: string): ReportSection {
  const section = sections.find((entry) => entry.section_id === sectionId);
  assert.ok(section, `expected section ${sectionId} to be present`);
  return section;
}

function dueDiligenceWordCount(report: Awaited<ReturnType<typeof runAnalysisPipeline>>): number {
  return report.due_diligence?.sections
    .flatMap((section) => section.narrative_paragraphs)
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .length ?? 0;
}

test("MSFT fixture request produces a schema-valid report with no blank sections", async (t) => {
  // Freshness is measured against "now"; pin the clock to the fixture date so the result does not depend on the run date.
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-03-15T12:00:00.000Z") });
  const report = await runAnalysisPipeline(buildRequest("MSFT"), buildFixtureConfig());

  assert.equal(validateAnalysisReport(report).length, 0);
  assert.equal(report.schema_version, "2.1");
  assert.equal(report.type, "deep_dive");
  assert.equal(report.signal?.value, "positive");
  assert.equal(report.issuer?.name, "Microsoft Corporation");
  assert.equal(report.issuer?.exchange, "NASDAQ");
  assert.ok(report.sections.every((section) => section.body.trim().length > 0));
  assert.ok(report.sections.every((section) => section.status.length > 0));
  assert.equal(report.sections[0]?.section_id, "thesis_statement");
  assert.ok(report.story_header?.headline.includes("MSFT"));
  assert.ok((report.story_header?.reader_takeaway.length ?? 0) > 20);
  assert.ok((report.change_summary?.top_changes.length ?? 0) >= 1);
  assert.ok(report.visual_panels?.some((panel) => panel.type === "trust_scorecard"));
  assert.ok(report.visual_panels?.some((panel) => panel.type === "metric_delta"));
  assert.ok(report.explainers?.signal.length);
  assert.ok((report.watch_items?.length ?? 0) >= 1);
  assert.ok((report.coverage_truth?.covered.length ?? 0) >= 1);
  assert.ok((report.financial_analysis?.annual_history.length ?? 0) >= 3);
  assert.ok((report.financial_analysis?.trend_metrics.length ?? 0) >= 1);
  assert.ok((report.financial_analysis?.quality_metrics.length ?? 0) >= 1);
  assert.ok((report.value_discipline?.signals.length ?? 0) >= 1);
  assert.ok((report.value_discipline?.available_signals ?? 0) >= 1);
  assert.ok((report.value_discipline?.does_not_prove.length ?? 0) > 20);
  assert.ok(report.investment_memo);
  assert.equal(report.investment_memo?.prompt_version, "m4-synthesizer-fixture-v1");
  assert.equal(report.investment_memo?.generation_mode, "deterministic_fixture");
  assert.equal(report.investment_memo?.sections.length, 5);
  assert.ok((report.investment_memo?.material_claims.length ?? 0) >= 1);
  assert.equal(report.investment_memo?.unsupported_claims.length, 0);
  assert.ok(report.filing_intelligence);
  assert.equal(report.filing_intelligence?.prompt_version, "ph7-m11-filing-intelligence-v1");
  assert.equal(report.filing_intelligence?.generation_mode, "deterministic_fixture");
  assert.ok((report.filing_intelligence?.metric_deltas.length ?? 0) >= 8);
  assert.ok((report.filing_intelligence?.top_changes.length ?? 0) >= 1);
  assert.ok((report.filing_intelligence?.memo.the_filing_read.length ?? 0) > 100);
  // M11: reviewed filing sections reach the Filing Read, so filing text is no longer reported missing.
  assert.ok(
    !report.filing_intelligence?.omissions.some(
      (omission) => omission.reason_code === "missing_filing_text"
    )
  );
  const riskDelta = report.filing_intelligence?.language_deltas.find((delta) => delta.section === "risk_factors");
  assert.equal(riskDelta?.change_type, "revised");
  assert.match(riskDelta?.current_excerpt ?? "", /capacity constraints/);
  assert.match(riskDelta?.prior_excerpt ?? "", /competition and regulatory review/);
  assert.equal(
    report.filing_intelligence?.language_deltas.find((delta) => delta.section === "mda")?.change_type,
    "unchanged"
  );
  assert.ok(report.financial_indicators);
  assert.equal(report.financial_indicators?.prompt_version, "ph7-m13-financial-indicators-v2");
  assert.ok((report.financial_indicators?.valuation.length ?? 0) >= 5);
  assert.ok((report.financial_indicators?.profitability.length ?? 0) >= 5);
  assert.ok((report.financial_indicators?.cash_flow_quality.length ?? 0) >= 2);
  assert.ok((report.financial_indicators?.five_year_trends.length ?? 0) >= 4);
  assert.ok((report.financial_indicators?.benchmarks?.length ?? 0) >= 4);
  assert.ok((report.financial_indicators?.education?.length ?? 0) >= 3);
  assert.ok(report.financial_indicators?.price_reference);
  assert.ok(report.financial_indicators?.calculation_basis);
  assert.ok(
    (report.financial_indicators?.calculation_basis?.ttm_periods.length ?? 0) >= 1 ||
    report.financial_indicators?.omissions.some((omission) => omission.reason_code === "insufficient_ttm_quarters")
  );
  assert.ok(report.financial_indicators?.value_classification.classification);
  assert.ok((report.financial_indicators?.plain_english.value_lens.length ?? 0) > 80);
  assert.ok(report.due_diligence);
  assert.equal(report.due_diligence?.prompt_version, "m9-due-diligence-fixture-v1");
  assert.equal(report.due_diligence?.generation_mode, "deterministic_fixture");
  assert.equal(report.due_diligence?.sections.length, 6);
  assert.deepEqual(
    report.due_diligence?.sections.map((section) => section.section_id),
    [
      "financial_analysis",
      "competitive_positioning",
      "management_and_governance",
      "risks_and_challenges",
      "growth_opportunities_and_outlook",
      "valuation_and_thesis_stance"
    ]
  );
  assert.ok(
    report.due_diligence?.sections.every((section) => section.summary.trim().length > 20)
  );
  assert.ok(
    report.due_diligence?.sections
      .filter((section) => section.coverage_state !== "limited")
      .every((section) =>
        section.section_id == "management_and_governance"
          ? section.narrative_paragraphs.length >= 3
          : section.narrative_paragraphs.length >= 4
      )
  );
  assert.ok(
    report.due_diligence?.sections.every((section) =>
      section.evidence_refs.length > 0 || section.omissions.length > 0
    )
  );
  assert.ok(
    report.due_diligence?.sections.every((section) =>
      section.narrative_paragraphs.join(" ").length > 300
    )
  );
  assert.ok(dueDiligenceWordCount(report) >= 1700);
  assert.ok(
    report.due_diligence?.sections.every((section) =>
      !/\b[a-z]+(?:_[a-z0-9]+)+\b/.test(section.summary) &&
      !/\b[a-z]+(?:_[a-z0-9]+)+\b/.test(section.narrative_paragraphs.join(" ")) &&
      !/\bundefined\b/i.test(section.narrative_paragraphs.join(" ")) &&
      !/\bnull\b/i.test(section.narrative_paragraphs.join(" "))
    )
  );
  assert.equal(findSection(report.sections, "what_changed").status, "complete");
  assert.ok(["complete", "data_incomplete", "data_unavailable"].includes(
    findSection(report.sections, "value_discipline").status
  ));
  assert.equal(findSection(report.sections, "valuation").status, "complete");
  assert.equal(findSection(report.sections, "quarter_over_quarter_changes").status, "complete");
  assert.equal(findSection(report.sections, "year_over_year_changes").status, "complete");
  assert.equal(findSection(report.sections, "management_commentary").status, "complete");
  assert.ok(["fresh", "degraded"].includes(report.trust_metadata?.freshness_state ?? ""));
  assert.ok((report.trust_metadata?.evidence_count ?? 0) > 0);
  assert.equal(report.trust_metadata?.thesis_drift.status, "available");
  assert.ok((report.trust_metadata?.quote_provenance.length ?? 0) > 0);
  assert.ok((report.kill_switch_conditions?.length ?? 0) >= 3);
  assert.ok((report.kill_switch_conditions?.length ?? 0) <= 5);
  assert.match(
    findSection(report.sections, "executive_summary").body,
    /This is a research summary, not financial advice\. Always do your own research\./
  );
});

test("tools-enabled fixture request stays schema-valid and does not leak internal recent context", async () => {
  const report = await runAnalysisPipeline(
    buildRequest("MSFT"),
    buildFixtureConfig({
      DEXTER_TOOLS_ENABLED: "true",
      DEXTER_FINANCIAL_ANALYSIS_TOOL_ENABLED: "true",
      DEXTER_EVIDENCE_DEBATE_TOOL_ENABLED: "true",
      DEXTER_RECENT_CONTEXT_TOOL_ENABLED: "true",
      DEXTER_RECENT_CONTEXT_CUSTOMER_VISIBLE: "false",
      DEXTER_TOOL_MAX_RESULTS: "4"
    })
  );

  assert.equal(validateAnalysisReport(report).length, 0);
  const customerText = [
    ...report.sections.map((section) => section.body),
    report.story_header?.headline,
    report.story_header?.reader_takeaway,
    report.investment_memo?.sections
      .flatMap((section) => [section.narrative, ...section.key_points])
      .join(" "),
    report.due_diligence?.sections
      .flatMap((section) => [section.summary, ...section.narrative_paragraphs])
      .join(" ")
  ].filter(Boolean).join(" ");

  assert.doesNotMatch(customerText, /\bINTERNAL ONLY\b|\breddit\b|\bhackernews\b|\bpolymarket\b/i);
});

test("LIMITED fixture request degrades affected sections honestly", async () => {
  const report = await runAnalysisPipeline(buildRequest("LIMITED"), buildFixtureConfig());
  assert.ok(
    report.filing_intelligence?.omissions.some((omission) => omission.reason_code === "missing_filing_text")
  );

  assert.equal(report.signal?.value, "no_signal");
  assert.equal(findSection(report.sections, "what_changed").status, "data_incomplete");
  assert.equal(findSection(report.sections, "valuation").status, "data_incomplete");
  assert.equal(
    findSection(report.sections, "acquisitions_major_events").status,
    "data_unavailable"
  );
  assert.equal(
    findSection(report.sections, "management_commentary").status,
    "data_incomplete"
  );
  assert.equal(report.trust_metadata?.thesis_drift.status, "unavailable");
  assert.equal(report.trust_metadata?.valuation_state, "degraded");
  assert.ok((report.trust_metadata?.missing_data_notes.length ?? 0) > 0);
  assert.ok((report.financial_analysis?.omissions.length ?? 0) > 0);
  assert.equal(report.value_discipline?.context_label, "sparse_data");
  assert.ok((report.value_discipline?.missing_signals.length ?? 0) > 0);
  assert.notEqual(report.value_discipline?.completeness, "complete");
  assert.ok(
    report.investment_memo?.material_claims.some((claim) =>
      claim.supports.some((support) => support.support_type === "omission")
    )
  );
  assert.ok(report.investment_memo?.sparse_data_honesty_note.includes("Sparse-data handling"));
  assert.ok(report.due_diligence);
  assert.equal(report.due_diligence?.sections.length, 6);
  assert.ok(
    report.due_diligence?.sections.some((section) => section.coverage_state === "limited")
  );
  assert.ok(
    report.due_diligence?.sections.some((section) => section.omissions.length > 0)
  );
  assert.ok(
    report.due_diligence?.sections
      .filter((section) => section.coverage_state === "limited")
      .every((section) => section.narrative_paragraphs[0]?.toLowerCase().includes("limited"))
  );
  assert.ok(report.coverage_truth?.missing.some((entry) => entry.includes("Valuation")));
  assert.ok(report.coverage_truth?.missing.some((entry) => entry.includes("Annual history is insufficient")));
  assert.ok(report.coverage_truth?.missing.some((entry) => entry.includes("Value signal unavailable")));
  assert.ok(report.explainers?.omissions.includes("Valuation"));
});

test("NOSIG fixture request returns no_signal with an explicit reason", async () => {
  const report = await runAnalysisPipeline(buildRequest("NOSIG"), buildFixtureConfig());

  assert.equal(report.signal?.value, "no_signal");
  assert.ok((report.signal?.reasons.length ?? 0) > 0);
  assert.ok(report.flags.includes("signal_insufficient_data"));
});

test("TIMEOUT fixture request marks the failed section and completes the report", async () => {
  const report = await runAnalysisPipeline(buildRequest("TIMEOUT"), buildFixtureConfig());

  assert.equal(
    findSection(report.sections, "revenue_margin_analysis").status,
    "failed"
  );
  assert.equal(findSection(report.sections, "executive_summary").status, "complete");
});

test("forced failure tickers stop processing with a deterministic error", async () => {
  const config = buildFixtureConfig({
    DEXTER_FORCE_FAIL_TICKERS: "FAILME"
  });

  await assert.rejects(
    () => runAnalysisPipeline(buildRequest("FAILME"), config),
    /Forced failure for ticker FAILME/
  );
});

test("invalid analysis reports are rejected by runtime validation", () => {
  const errors = validateAnalysisReport({
    report_id: "bad-report",
    job_id: "job-bad",
    schema_version: "1.0.0",
    type: "deep_dive",
    generated_at: "not-a-date",
    confidence: {
      score: 0.1,
      label: "low",
      limiting_factors: []
    },
    signal: {
      value: "positive",
      reasons: [],
      evidence: []
    },
    sections: [
      {
        section_id: "executive_summary",
        title: "Executive Summary",
        body: "",
        status: "complete",
        evidence: []
      }
    ],
    flags: [],
    data_sources: []
  });

  assert.ok(errors.some((error) => error.includes("generated_at")));
  assert.ok(errors.some((error) => error.includes("sections[0].body")));
});

test("fixture mode loads prompts from the local manifest", async () => {
  const prompts = await loadRuntimePrompts(buildFixtureConfig());

  assert.equal(prompts.planner.version, "m2-planner-fixture-v1");
  assert.equal(prompts.sectionExecutor.version, "m2-section-fixture-v1");
  assert.equal(prompts.synthesizer.version, "m4-synthesizer-fixture-v1");
  assert.equal(prompts.killSwitchExtractor.version, "m5-kill-switch-fixture-v1");
  assert.equal(prompts.relationshipExtractor.version, "m5-relationship-fixture-v1");
});

test("GRAPH fixture extracts report-backed name relationships", async () => {
  const report = await runAnalysisPipeline(buildRequest("GRAPH"), buildFixtureConfig());

  assert.equal(validateAnalysisReport(report).length, 0);
  assert.ok((report.name_relationships?.length ?? 0) >= 2);
  assert.ok(report.name_relationships?.some((relationship) =>
    relationship.source_ticker === "NVDA" &&
    relationship.target_ticker === "GRAPH" &&
    relationship.relationship_type === "supplier" &&
    relationship.confidence >= 0.7
  ));
  assert.ok(report.name_relationships?.some((relationship) =>
    relationship.source_ticker === "QQQ" &&
    relationship.target_ticker === "GRAPH" &&
    relationship.relationship_type === "sector" &&
    relationship.confidence >= 0.7
  ));
});

test("live mode validation accepts an openrouter-first config without paid data dependencies", () => {
  const config = loadConfig({
    PORT: "3002",
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_PROVIDER_ORDER: "openrouter,anthropic,openai",
    DEXTER_OPENROUTER_MODEL: "openrouter:openai/gpt-5.4-mini",
    OPENROUTER_API_KEY: "test-openrouter-key",
    DEXTER_ALLOW_PAID_MODELS: "true",
    LANGSMITH_TRACING: "false",
    LANGSMITH_PROJECT: "",
    LANGSMITH_API_KEY: ""
  });

  const errors = validateLiveModeConfig(config);

  assert.deepEqual(errors, []);
  assert.deepEqual(resolveLiveProviderAttempts(config), [
    {
      provider: "openrouter",
      model: "openrouter:openai/gpt-5.4-mini"
    }
  ]);
});

test("live mode validation fails when no provider credential is configured", () => {
  const config = loadConfig({
    PORT: "3002",
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_PROVIDER_ORDER: "openrouter,anthropic,openai",
    DEXTER_OPENROUTER_MODEL: "openrouter:openai/gpt-5.4-mini",
    DEXTER_OPENAI_MODEL: "gpt-5.4-mini",
    DEXTER_ANTHROPIC_MODEL: "claude-sonnet-4-5-20250929",
    OPENROUTER_API_KEY: "",
    OPENAI_API_KEY: "",
    ANTHROPIC_API_KEY: "",
    DEXTER_ALLOW_PAID_MODELS: "true"
  });

  const errors = validateLiveModeConfig(config);

  assert.ok(
    errors.some((error) =>
      error.includes("At least one live provider is required when DEXTER_FIXTURE_MODE=false")
    )
  );
});

test("free-only default skips paid engines even when their keys are set", () => {
  const config = loadConfig({
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_PROVIDER_ORDER: "openrouter,anthropic,openai",
    DEXTER_OPENROUTER_MODEL: "openai/gpt-5.4-mini",
    DEXTER_ANTHROPIC_MODEL: "claude-haiku-5-5",
    OPENROUTER_API_KEY: "k",
    ANTHROPIC_API_KEY: "k",
    OPENAI_API_KEY: "k"
  });

  assert.deepEqual(resolveLiveProviderAttempts(config), []);
  assert.ok(validateLiveModeConfig(config).some((error) => error.includes("No free live engine")));
});

test("free-only default allows an OpenRouter :free model", () => {
  const config = loadConfig({
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_OPENROUTER_MODEL: "openai/gpt-oss-120b:free",
    OPENROUTER_API_KEY: "k"
  });

  assert.deepEqual(validateLiveModeConfig(config), []);
  assert.deepEqual(resolveLiveProviderAttempts(config), [
    { provider: "openrouter", model: "openai/gpt-oss-120b:free" }
  ]);
  assert.equal(config.model, "openai/gpt-oss-120b:free");
});

test("an OpenAI-compatible endpoint goes first when its base URL is set", () => {
  const config = loadConfig({
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_LLM_BASE_URL: "https://api.groq.com/openai/v1/",
    DEXTER_LLM_API_KEY: "k",
    DEXTER_LLM_MODEL: "openai/gpt-oss-120b",
    DEXTER_OPENROUTER_MODEL: "openai/gpt-oss-120b:free",
    OPENROUTER_API_KEY: "k"
  });

  assert.equal(config.compatibleBaseUrl, "https://api.groq.com/openai/v1");
  assert.deepEqual(validateLiveModeConfig(config), []);
  assert.deepEqual(resolveLiveProviderAttempts(config), [
    { provider: "compatible", model: "openai/gpt-oss-120b" },
    { provider: "openrouter", model: "openai/gpt-oss-120b:free" }
  ]);
});

test("an OpenAI-compatible endpoint must use https", () => {
  const config = loadConfig({
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_LLM_BASE_URL: "http://example.com/v1",
    DEXTER_LLM_API_KEY: "k",
    DEXTER_LLM_MODEL: "m"
  });

  assert.deepEqual(resolveLiveProviderAttempts(config), []);
  assert.ok(validateLiveModeConfig(config).includes("DEXTER_LLM_BASE_URL must be an https URL"));
});

test("production validation rejects fixture mode and local internal token", () => {
  const config = loadConfig({
    NODE_ENV: "production",
    DEXTER_FIXTURE_MODE: "true",
    INTERNAL_WORKER_TOKEN: "dev-internal-worker-token"
  });

  const errors = validateLiveModeConfig(config);

  assert.ok(
    errors.includes(
      "INTERNAL_WORKER_TOKEN must not use the local development default when NODE_ENV=production"
    )
  );
  assert.ok(
    errors.includes(
      "DEXTER_FIXTURE_MODE must be false when NODE_ENV=production unless THESIS_ALLOW_PRODUCTION_FIXTURES=true"
    )
  );
});

test("langsmith prompt mode falls back to the local prompt manifest when remote pull is unavailable", async () => {
  const config = loadConfig({
    ...process.env,
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_PROVIDER_ORDER: "anthropic",
    DEXTER_ANTHROPIC_MODEL: "claude-sonnet-4-5-20250929",
    ANTHROPIC_API_KEY: "test-anthropic-key",
    DEXTER_PROMPT_SOURCE: "langsmith",
    LANGSMITH_API_KEY: ""
  });

  const prompts = await loadRuntimePrompts(config);

  assert.equal(prompts.planner.version, "m2-planner-fixture-v1");
  assert.equal(prompts.sectionExecutor.version, "m2-section-fixture-v1");
});

test("a failed live call keeps its retry count for the run log", async () => {
  const { retriesFromFailedRun } = await import("../src/live-dexter");
  assert.equal(retriesFromFailedRun('{"error":"HTTP 429: slow","retries":2}'), 2);
  assert.equal(retriesFromFailedRun(""), 0);
  assert.equal(retriesFromFailedRun("not json"), 0);
});

test("a failed live call keeps the tokens it used", async () => {
  const { usageFromFailedRun } = await import("../src/live-dexter");
  assert.deepEqual(
    usageFromFailedRun('{"error":"Empty answer","retries":0,"usage":{"input_tokens":100,"cached_input_tokens":0,"output_tokens":4000}}'),
    { input_tokens: 100, cached_input_tokens: 0, output_tokens: 4000 }
  );
  assert.equal(usageFromFailedRun('{"error":"x","retries":0}'), undefined);
});
