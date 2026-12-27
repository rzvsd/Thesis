package com.thesis.mobile.model

import org.json.JSONArray
import org.json.JSONObject

object ReportViewMapper {
    fun mapAnalysisReport(payload: JSONObject): DeepDiveReportView {
        val sectionsJson = payload.optJSONArray("sections") ?: JSONArray()
        val sections = (0 until sectionsJson.length()).mapNotNull { index ->
            sectionsJson.optJSONObject(index)?.let(::mapSection)
        }

        val schemaVersion = payload.optString("schema_version", "1.0")
        val majorVersion = schemaVersion.substringBefore(".").toIntOrNull() ?: 1
        val thesisFromSection = sections
            .firstOrNull { section ->
                section.sectionId == "thesis_statement" ||
                    section.title.equals("Thesis Statement", ignoreCase = true)
            }
            ?.body
            ?.takeIf { it.isNotBlank() }

        val legacy = DeepDiveReportView(
            reportId = payload.optString("report_id"),
            ticker = payload.optNullableString("ticker"),
            generatedAt = payload.optNullableString("generated_at"),
            issuer = mapIssuer(payload.optJSONObject("issuer"), payload),
            schemaVersion = schemaVersion,
            isLegacy = majorVersion < 2,
            isTestData = isTestData(payload),
            thesisStatement = thesisFromSection,
            storyHeader = mapStoryHeader(payload.optJSONObject("story_header")),
            changeSummary = mapChangeSummary(payload.optJSONObject("change_summary")),
            visualPanels = mapVisualPanels(payload.optJSONArray("visual_panels")),
            explainers = mapExplainers(payload.optJSONObject("explainers")),
            watchItems = mapStringArray(payload.optJSONArray("watch_items")),
            coverageTruth = mapCoverageTruth(payload.optJSONObject("coverage_truth")),
            investmentMemo = mapInvestmentMemo(payload.optJSONObject("investment_memo")),
            dueDiligence = mapDueDiligence(payload.optJSONObject("due_diligence")),
            financialAnalysis = mapFinancialAnalysis(payload.optJSONObject("financial_analysis")),
            valueDiscipline = mapValueDiscipline(payload.optJSONObject("value_discipline")),
            confidence = mapConfidence(payload.optJSONObject("confidence")),
            signalValue = payload.optJSONObject("signal")?.optNullableString("value"),
            signalReasons = mapStringArray(payload.optJSONObject("signal")?.optJSONArray("reasons")),
            confidenceLabel = payload.optJSONObject("confidence")?.optNullableString("label"),
            confidenceScore = payload.optJSONObject("confidence")?.optNullableDouble("score"),
            valuation = mapValuation(payload.optJSONObject("valuation")),
            historical = mapHistorical(payload.optJSONObject("historical_context")),
            trustMetadata = mapTrustMetadata(payload.optJSONObject("trust_metadata")),
            killSwitchConditions = mapKillSwitchConditions(payload.optJSONArray("kill_switch_conditions")),
            sections = sections,
            filingRead = mapFilingRead(payload.optJSONObject("filing_intelligence")),
            indicatorsRead = mapIndicatorsRead(payload.optJSONObject("financial_indicators"))
        )
        val factPack = mapFactPack(payload.optJSONObject("fact_pack")) ?: return legacy
        return withFactPack(legacy, factPack)
    }

    /** Made in the runner's fixture mode (jobs/deep-dive), which marks the texts it fills in. */
    private fun isTestData(payload: JSONObject): Boolean = payload.optBoolean("test_data", false) ||
        listOf("investment_memo", "due_diligence").any {
            payload.optJSONObject(it)?.optString("generation_mode") == "deterministic_fixture"
        }

    /**
     * A report with a fact pack, read the way its page reads it (phone test D-01, T-04, D-03, D-06, D-10). The page
     * (Deep Dive 2.0, `deep_dive_v2/adapter.ts`) draws only the fact pack and never reads the legacy blocks; in
     * these reports the legacy blocks can come from the runner's fixture path (another period, made-up figures, a
     * "prior thesis" that does not exist). So every screen keeps only what the page shows: the report's identity,
     * the fact pack, and annual figures built from it. The classic view, Name, Compare and Research then agree with
     * the page on the period, the filing and the figures.
     */
    internal fun withFactPack(report: DeepDiveReportView, factPack: ReportFactPackView): DeepDiveReportView =
        DeepDiveReportView(
            reportId = report.reportId,
            ticker = report.ticker,
            generatedAt = report.generatedAt,
            issuer = report.issuer,
            schemaVersion = report.schemaVersion,
            isLegacy = report.isLegacy,
            isTestData = report.isTestData,
            financialAnalysis = FinancialAnalysisView(annualHistory = factPack.annual, quarterlyHistory = factPack.quarters),
            signalValue = null,
            confidenceLabel = null,
            confidenceScore = null,
            sections = emptyList(),
            factPack = factPack
        )

    /** `report.fact_pack` (fact_pack.ts): null when absent or when it holds neither a latest filing nor a year. */
    internal fun mapFactPack(row: JSONObject?): ReportFactPackView? {
        if (row == null) return null
        val latest = row.optJSONObject("latest_filing")?.let { filing ->
            val form = filing.optNullableString("form")?.trim()
            val period = filing.optNullableString("period_label")?.trim()
                ?: factPackPeriod(filing.optNullableInt("fiscal_year"), filing.optNullableString("fiscal_period"))
            if (form.isNullOrBlank() || period.isNullOrBlank()) {
                null
            } else {
                FactPackFilingView(
                    form = form,
                    period = period,
                    fiscalYear = filing.optNullableInt("fiscal_year"),
                    filingDate = filing.optNullableString("filing_date"),
                    periodEnd = filing.optNullableString("period_end")
                )
            }
        }
        val wrong = wrongFigures(row.optJSONObject("check"))
        val rows = row.optJSONArray("annual") ?: JSONArray()
        val annual = (0 until rows.length())
            .mapNotNull { i -> rows.optJSONObject(i)?.let { mapFactPackYear(it, wrong) } }
            .groupBy { it.fiscalYear }
            .map { (_, sameYear) -> sameYear.last() }
            .sortedBy { it.fiscalYear }
        if (latest == null && annual.isEmpty()) return null
        val quarterRows = row.optJSONArray("quarters") ?: JSONArray()
        return ReportFactPackView(
            latestFiling = latest,
            annual = annual,
            quarters = (0 until quarterRows.length())
                .mapNotNull { i -> quarterRows.optJSONObject(i)?.let { mapFactPackQuarter(it, wrong) } }
                .distinctBy { it.period }
                .sortedBy { it.fiscalYear * 4 + (it.fiscalQuarter ?: 0) }
        )
    }

    /** "2026-FY" / "2026-Q1", the period format of the legacy rows and the job fingerprint. */
    private fun factPackPeriod(fiscalYear: Int?, fiscalPeriod: String?): String? {
        val year = fiscalYear ?: return null
        val part = fiscalPeriod?.trim()?.uppercase()?.ifBlank { null } ?: return null
        return "$year-$part"
    }

    /**
     * `fact_pack.check` (the number check, docs/rebuild/contract.md): the figures of each period that the company's report
     * prints otherwise, or prints while the pack has none. They are gaps, never zero.
     */
    private fun wrongFigures(check: JSONObject?): Map<String, Set<String>> {
        val figures = check?.optJSONArray("figures") ?: return emptyMap()
        return (0 until figures.length()).mapNotNull { figures.optJSONObject(it) }
            .filter { it.optString("status") == "different" || it.optString("status") == "missing" }
            .groupBy({ it.optString("period") }, { it.optString("field") })
            .mapValues { it.value.toSet() }
    }

    /**
     * One fact pack year as an annual history row: money as stored, margins in percent (the scale live reports
     * use, MarginScale.kt), free cash flow as stored or operating cash flow less capex (fact_pack.ts).
     */
    private fun mapFactPackYear(row: JSONObject, wrong: Map<String, Set<String>>): FinancialHistoryRowView? {
        val year = row.optNullableInt("fiscal_year") ?: return null
        return mapFactPackRow(row, "$year-FY", "annual", year, quarter = null, wrong)
    }

    /** One of `fact_pack.quarters`: a single quarter, with its months. */
    private fun mapFactPackQuarter(row: JSONObject, wrong: Map<String, Set<String>>): FinancialHistoryRowView? {
        val year = row.optNullableInt("fiscal_year") ?: return null
        val quarter = row.optNullableInt("fiscal_quarter")?.takeIf { it in 1..4 } ?: return null
        return mapFactPackRow(row, "$year-Q$quarter", "quarterly", year, quarter, wrong)
    }

    private fun mapFactPackRow(
        row: JSONObject, period: String, type: String, year: Int, quarter: Int?, wrong: Map<String, Set<String>>,
    ): FinancialHistoryRowView {
        val leftOut = mapStringArray(row.optJSONArray("left_out")).toSet() + wrong[period].orEmpty()
        fun given(field: String): Double? = if (field in leftOut) null else row.optNullableDouble(field)
        val revenue = given("revenue")
        fun marginOf(value: Double?): Double? =
            if (value == null || revenue == null || revenue <= 0.0) null else value / revenue * 100.0
        val ocf = given("operating_cash_flow")
        val capex = given("capex")
        val fcf = given("free_cash_flow")
            ?: if (ocf != null && capex != null && "free_cash_flow" !in leftOut) ocf - capex else null
        // Cash as the page counts it (derive.ts): cash and equivalents plus marketable securities, so net cash/debt
        // reads the same on the page, the company page and Compare (phone re-test R-1: $43.8B vs $23.4B). Investments
        // that were left out are not zero: without them there is no such sum.
        val cash = given("cash")?.takeIf { "short_term_investments" !in leftOut }
            ?.let { it + (given("short_term_investments") ?: 0.0) }
        return FinancialHistoryRowView(
            period = period,
            periodType = type,
            fiscalYear = year,
            fiscalQuarter = quarter,
            revenue = revenue,
            grossMargin = marginOf(given("gross_profit")),
            operatingMargin = marginOf(given("operating_income")),
            netIncome = given("net_income"),
            freeCashFlow = fcf,
            debtTotal = given("debt_total"),
            cashAndEquivalents = cash,
            sharesOutstanding = given("shares_outstanding"),
            periodStart = row.optNullableString("period_start"),
            periodEnd = row.optNullableString("period_end"),
            filed = row.optNullableString("filed"),
            recountedSince = row.optInt("recounted_since", 0),
            leftOut = leftOut.sorted()
        )
    }

    private fun mapIssuer(row: JSONObject?, payload: JSONObject): IssuerView? {
        val rolloutIssuer = payload.opt("issuer")
        val name = row?.optNullableString("name")
            ?: row?.optNullableString("company_name")
            ?: payload.optNullableString("company_name")
            ?: payload.optNullableString("issuer_name")
            ?: (rolloutIssuer as? String)?.trim()?.takeIf { it.isNotBlank() }
            ?: return null
        val exchange = row?.optNullableString("exchange")
            ?: payload.optNullableString("exchange")
        return IssuerView(
            name = name,
            exchange = exchange
        )
    }

    private fun mapStoryHeader(row: JSONObject?): DeepDiveStoryHeaderView? {
        if (row == null) {
            return null
        }
        val headline = row.optString("headline", "").trim()
        val thesisSummary = row.optString("thesis_summary", "").trim()
        val whyNow = row.optString("why_now", "").trim()
        val readerTakeaway = row.optString("reader_takeaway", "").trim()
        val stanceLabel = row.optString("stance_label", "").trim()
        if (
            headline.isBlank() ||
            thesisSummary.isBlank() ||
            whyNow.isBlank() ||
            readerTakeaway.isBlank() ||
            stanceLabel.isBlank()
        ) {
            return null
        }
        return DeepDiveStoryHeaderView(
            headline = headline,
            thesisSummary = thesisSummary,
            whyNow = whyNow,
            readerTakeaway = readerTakeaway,
            stanceLabel = stanceLabel
        )
    }

    private fun mapChangeSummary(row: JSONObject?): DeepDiveChangeSummaryView? {
        if (row == null) {
            return null
        }
        val previousView = row.optString("previous_view", "").trim()
        val currentView = row.optString("current_view", "").trim()
        if (previousView.isBlank() || currentView.isBlank()) {
            return null
        }
        val changes = row.optJSONArray("top_changes")
        return DeepDiveChangeSummaryView(
            previousView = previousView,
            currentView = currentView,
            topChanges = if (changes == null) {
                emptyList()
            } else {
                (0 until changes.length()).mapNotNull { index ->
                    changes.optJSONObject(index)?.let(::mapTopChange)
                }
            }
        )
    }

    private fun mapTopChange(row: JSONObject): DeepDiveTopChangeView? {
        val title = row.optString("title", "").trim()
        val direction = row.optString("direction", "").trim()
        val impactLevel = row.optString("impact_level", "").trim()
        val whyItChanged = row.optString("why_it_changed", "").trim()
        val whyItMatters = row.optString("why_it_matters", "").trim()
        if (
            title.isBlank() ||
            direction.isBlank() ||
            impactLevel.isBlank() ||
            whyItChanged.isBlank() ||
            whyItMatters.isBlank()
        ) {
            return null
        }
        return DeepDiveTopChangeView(
            title = title,
            direction = direction,
            impactLevel = impactLevel,
            whyItChanged = whyItChanged,
            whyItMatters = whyItMatters
        )
    }

    private fun mapVisualPanels(rows: JSONArray?): List<DeepDiveVisualPanelView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let(::mapVisualPanel)
        }
    }

    private fun mapVisualPanel(row: JSONObject): DeepDiveVisualPanelView? {
        val type = row.optString("type", "").trim()
        val title = row.optString("title", "").trim()
        if (type.isBlank() || title.isBlank()) {
            return null
        }
        val eyebrow = row.optNullableString("eyebrow")
        val summary = row.optNullableString("summary")
        return when (type) {
            "metric_delta" -> MetricDeltaPanelView(
                title = title,
                eyebrow = eyebrow,
                summary = summary,
                metrics = row.optJSONArray("metrics")?.let(::mapMetricDeltaItems).orEmpty()
            )
            "timeline" -> TimelinePanelView(
                title = title,
                eyebrow = eyebrow,
                summary = summary,
                points = row.optJSONArray("points")?.let(::mapTimelinePoints).orEmpty()
            )
            "range_band" -> RangeBandPanelView(
                title = title,
                eyebrow = eyebrow,
                summary = summary,
                lowValue = row.optNullableDouble("low_value"),
                midValue = row.optNullableDouble("mid_value"),
                highValue = row.optNullableDouble("high_value"),
                referenceValue = row.optNullableDouble("reference_value"),
                valueLabel = row.optNullableString("value_label"),
                referenceLabel = row.optNullableString("reference_label")
            )
            "trust_scorecard" -> TrustScorecardPanelView(
                title = title,
                eyebrow = eyebrow,
                summary = summary,
                freshnessState = row.optNullableString("freshness_state"),
                contradictionState = row.optNullableString("contradiction_state"),
                valuationState = row.optNullableString("valuation_state"),
                evidenceCount = row.optNullableInt("evidence_count")
            )
            "evidence_ladder" -> EvidenceLadderPanelView(
                title = title,
                eyebrow = eyebrow,
                summary = summary,
                rungs = row.optJSONArray("rungs")?.let(::mapEvidenceLadderRungs).orEmpty()
            )
            "valuation_bridge" -> ValuationBridgePanelView(
                title = title,
                eyebrow = eyebrow,
                summary = summary,
                points = row.optJSONArray("points")?.let(::mapValuationBridgePoints).orEmpty()
            )
            "scenario_compare" -> {
                val baseLabel = row.optString("base_label", "").trim()
                val scenarioLabel = row.optString("scenario_label", "").trim()
                if (baseLabel.isBlank() || scenarioLabel.isBlank()) {
                    null
                } else {
                    ScenarioComparePanelView(
                        title = title,
                        eyebrow = eyebrow,
                        summary = summary,
                        baseLabel = baseLabel,
                        scenarioLabel = scenarioLabel,
                        baseValue = row.optNullableDouble("base_value"),
                        scenarioValue = row.optNullableDouble("scenario_value"),
                        deltaText = row.optNullableString("delta_text")
                    )
                }
            }
            else -> null
        }
    }

    private fun mapMetricDeltaItems(rows: JSONArray): List<MetricDeltaItemView> =
        (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { row ->
                val label = row.optString("label", "").trim()
                val basis = row.optString("basis", "").trim()
                val direction = row.optString("direction", "").trim()
                if (label.isBlank() || basis.isBlank() || direction.isBlank()) {
                    null
                } else {
                    MetricDeltaItemView(
                        label = label,
                        currentValue = row.optNullableDouble("current_value"),
                        referenceValue = row.optNullableDouble("reference_value"),
                        deltaPct = row.optNullableDouble("delta_pct"),
                        basis = basis,
                        direction = direction,
                        note = row.optNullableString("note")
                    )
                }
            }
        }

    private fun mapTimelinePoints(rows: JSONArray): List<TimelinePointView> =
        (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { row ->
                val label = row.optString("label", "").trim()
                val value = row.optString("value", "").trim()
                if (label.isBlank() || value.isBlank()) {
                    null
                } else {
                    TimelinePointView(
                        label = label,
                        value = value,
                        emphasis = row.optNullableString("emphasis")
                    )
                }
            }
        }

    private fun mapEvidenceLadderRungs(rows: JSONArray): List<EvidenceLadderRungView> =
        (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { row ->
                val label = row.optString("label", "").trim()
                val tone = row.optString("tone", "").trim()
                val count = row.optInt("count", -1)
                if (label.isBlank() || tone.isBlank() || count < 0) {
                    null
                } else {
                    EvidenceLadderRungView(
                        label = label,
                        count = count,
                        tone = tone
                    )
                }
            }
        }

    private fun mapValuationBridgePoints(rows: JSONArray): List<ValuationBridgePointView> =
        (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { row ->
                val label = row.optString("label", "").trim()
                val tone = row.optString("tone", "").trim()
                val value = row.optNullableDouble("value")
                if (label.isBlank() || tone.isBlank() || value == null) {
                    null
                } else {
                    ValuationBridgePointView(
                        label = label,
                        value = value,
                        tone = tone
                    )
                }
            }
        }

    private fun mapExplainers(row: JSONObject?): DeepDiveExplainersView? {
        if (row == null) {
            return null
        }
        val signal = row.optString("signal", "").trim()
        val confidence = row.optString("confidence", "").trim()
        val freshness = row.optString("freshness", "").trim()
        val valuation = row.optString("valuation", "").trim()
        val omissions = row.optString("omissions", "").trim()
        if (
            signal.isBlank() ||
            confidence.isBlank() ||
            freshness.isBlank() ||
            valuation.isBlank() ||
            omissions.isBlank()
        ) {
            return null
        }
        return DeepDiveExplainersView(
            signal = signal,
            confidence = confidence,
            freshness = freshness,
            valuation = valuation,
            omissions = omissions
        )
    }

    private fun mapCoverageTruth(row: JSONObject?): DeepDiveCoverageTruthView? {
        if (row == null) {
            return null
        }
        val summary = row.optString("summary", "").trim()
        if (summary.isBlank()) {
            return null
        }
        return DeepDiveCoverageTruthView(
            summary = summary,
            covered = mapStringArray(row.optJSONArray("covered")),
            missing = mapStringArray(row.optJSONArray("missing"))
        )
    }

    private fun mapInvestmentMemo(row: JSONObject?): InvestmentMemoView? {
        if (row == null) {
            return null
        }
        val promptVersion = row.optString("prompt_version", "").trim()
        val generationMode = row.optString("generation_mode", "").trim()
        val companyAngle = row.optString("company_angle", "").trim()
        val decisionQuestion = row.optString("decision_question", "").trim()
        val sparseDataHonestyNote = row.optString("sparse_data_honesty_note", "").trim()
        if (
            promptVersion.isBlank() ||
            generationMode.isBlank() ||
            companyAngle.isBlank() ||
            decisionQuestion.isBlank() ||
            sparseDataHonestyNote.isBlank()
        ) {
            return null
        }
        return InvestmentMemoView(
            promptVersion = promptVersion,
            generationMode = generationMode,
            companyAngle = companyAngle,
            decisionQuestion = decisionQuestion,
            sections = mapInvestmentMemoSections(row.optJSONArray("sections")),
            materialClaims = mapInvestmentMemoClaims(row.optJSONArray("material_claims")),
            unsupportedClaims = mapStringArray(row.optJSONArray("unsupported_claims")),
            sparseDataHonestyNote = sparseDataHonestyNote
        )
    }

    private fun mapInvestmentMemoSections(rows: JSONArray?): List<InvestmentMemoSectionView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { section ->
                val sectionId = section.optString("section_id", "").trim()
                val title = section.optString("title", "").trim()
                val narrative = section.optString("narrative", "").trim()
                if (sectionId.isBlank() || title.isBlank() || narrative.isBlank()) {
                    null
                } else {
                    InvestmentMemoSectionView(
                        sectionId = sectionId,
                        title = title,
                        narrative = narrative,
                        keyPoints = mapStringArray(section.optJSONArray("key_points"))
                    )
                }
            }
        }
    }

    private fun mapInvestmentMemoClaims(rows: JSONArray?): List<InvestmentMemoClaimView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { claim ->
                val claimId = claim.optString("claim_id", "").trim()
                val sectionId = claim.optString("section_id", "").trim()
                val statement = claim.optString("statement", "").trim()
                val materiality = claim.optString("materiality", "").trim()
                if (claimId.isBlank() || sectionId.isBlank() || statement.isBlank() || materiality.isBlank()) {
                    null
                } else {
                    InvestmentMemoClaimView(
                        claimId = claimId,
                        sectionId = sectionId,
                        statement = statement,
                        materiality = materiality,
                        supports = mapMemoClaimSupports(claim.optJSONArray("supports"))
                    )
                }
            }
        }
    }

    private fun mapMemoClaimSupports(rows: JSONArray?): List<MemoClaimSupportRefView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { support ->
                val supportType = support.optString("support_type", "").trim()
                val refId = support.optString("ref_id", "").trim()
                val summary = support.optString("summary", "").trim()
                if (supportType.isBlank() || refId.isBlank() || summary.isBlank()) {
                    null
                } else {
                    MemoClaimSupportRefView(
                        supportType = supportType,
                        refId = refId,
                        summary = summary
                    )
                }
            }
        }
    }

    private fun mapDueDiligence(row: JSONObject?): DueDiligenceView? {
        if (row == null) {
            return null
        }
        val promptVersion = row.optString("prompt_version", "").trim()
        val generationMode = row.optString("generation_mode", "").trim()
        val sections = mapDueDiligenceSections(row.optJSONArray("sections"))
        if (promptVersion.isBlank() || generationMode.isBlank() || sections.isEmpty()) {
            return null
        }
        return DueDiligenceView(
            promptVersion = promptVersion,
            generationMode = generationMode,
            sections = sections
        )
    }

    private fun mapDueDiligenceSections(rows: JSONArray?): List<DueDiligenceSectionView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { section ->
                val sectionId = section.optString("section_id", "").trim()
                val title = section.optString("title", "").trim()
                val summary = section.optString("summary", "").trim()
                val coverageState = section.optString("coverage_state", "").trim()
                val narrativeParagraphs = mapNarrativeParagraphs(section)
                if (
                    sectionId.isBlank() ||
                    title.isBlank() ||
                    summary.isBlank() ||
                    coverageState.isBlank() ||
                    narrativeParagraphs.isEmpty()
                ) {
                    null
                } else {
                    DueDiligenceSectionView(
                        sectionId = sectionId,
                        title = title,
                        summary = summary,
                        narrativeParagraphs = narrativeParagraphs,
                        keyPoints = mapStringArray(section.optJSONArray("key_points")),
                        evidenceRefs = mapStringArray(section.optJSONArray("evidence_refs")),
                        omissions = mapStringArray(section.optJSONArray("omissions")),
                        coverageState = coverageState
                    )
                }
            }
        }
    }

    private fun mapNarrativeParagraphs(section: JSONObject): List<String> {
        val paragraphs = mapStringArray(section.optJSONArray("narrative_paragraphs"))
        if (paragraphs.isNotEmpty()) {
            return paragraphs
        }

        return listOfNotNull(
            section.optNullableString("narrative"),
            section.optNullableString("full_narrative"),
            section.optNullableString("body")
        ).flatMap(::splitNarrativeParagraphs).distinct()
    }

    private fun splitNarrativeParagraphs(text: String): List<String> =
        text.replace("\r\n", "\n")
            .split(Regex("\\n\\s*\\n"))
            .map { paragraph -> paragraph.replace(Regex("\\s+"), " ").trim() }
            .filter { paragraph -> paragraph.isNotBlank() }

    private fun mapFinancialAnalysis(row: JSONObject?): FinancialAnalysisView? {
        if (row == null) {
            return null
        }
        return FinancialAnalysisView(
            annualHistory = mapFinancialHistory(row.optJSONArray("annual_history")),
            quarterlyHistory = mapFinancialHistory(row.optJSONArray("quarterly_history")),
            trendMetrics = mapFinancialDerivedMetrics(row.optJSONArray("trend_metrics")),
            qualityMetrics = mapFinancialDerivedMetrics(row.optJSONArray("quality_metrics")),
            omissions = mapFinancialOmissions(row.optJSONArray("omissions"))
        )
    }

    private fun mapFinancialHistory(rows: JSONArray?): List<FinancialHistoryRowView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { entry ->
                val period = entry.optString("period", "").trim()
                val periodType = entry.optString("period_type", "").trim()
                if (period.isBlank() || periodType.isBlank() || !entry.has("fiscal_year")) {
                    null
                } else {
                    FinancialHistoryRowView(
                        period = period,
                        periodType = periodType,
                        fiscalYear = entry.optInt("fiscal_year"),
                        fiscalQuarter = entry.optNullableInt("fiscal_quarter"),
                        revenue = entry.optNullableDouble("revenue"),
                        grossMargin = entry.optNullableDouble("gross_margin"),
                        operatingMargin = entry.optNullableDouble("operating_margin"),
                        netIncome = entry.optNullableDouble("net_income"),
                        freeCashFlow = entry.optNullableDouble("free_cash_flow"),
                        debtTotal = entry.optNullableDouble("debt_total"),
                        cashAndEquivalents = entry.optNullableDouble("cash_and_equivalents"),
                        sharesOutstanding = entry.optNullableDouble("shares_outstanding"),
                        periodStart = entry.optNullableString("period_start"),
                        periodEnd = entry.optNullableString("period_end"),
                        filed = entry.optNullableString("filed"),
                        recountedSince = entry.optInt("recounted_since", 0),
                        leftOut = mapStringArray(entry.optJSONArray("left_out"))
                    )
                }
            }
        }
    }

    private fun mapFinancialDerivedMetrics(rows: JSONArray?): List<FinancialDerivedMetricView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { metric ->
                val key = metric.optString("key", "").trim()
                val label = metric.optString("label", "").trim()
                val unit = metric.optString("unit", "").trim()
                val status = metric.optString("status", "").trim()
                val direction = metric.optString("direction", "").trim()
                if (key.isBlank() || label.isBlank() || unit.isBlank() || status.isBlank() || direction.isBlank()) {
                    null
                } else {
                    FinancialDerivedMetricView(
                        key = key,
                        label = label,
                        value = metric.optNullableDouble("value"),
                        unit = unit,
                        status = status,
                        direction = direction,
                        note = metric.optNullableString("note")
                    )
                }
            }
        }
    }

    private fun mapFinancialOmissions(rows: JSONArray?): List<FinancialOmissionView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { omission ->
                val code = omission.optString("code", "").trim()
                val label = omission.optString("label", "").trim()
                val reason = omission.optString("reason", "").trim()
                if (code.isBlank() || label.isBlank() || reason.isBlank()) {
                    null
                } else {
                    FinancialOmissionView(
                        code = code,
                        label = label,
                        reason = reason,
                        impacts = mapStringArray(omission.optJSONArray("impacts"))
                    )
                }
            }
        }
    }

    /** A `value_discipline` object in the report payload's shape (the offline summary cache reuses it). */
    fun valueDisciplineFrom(row: JSONObject?): ValueDisciplineView? = mapValueDiscipline(row)

    private fun mapValueDiscipline(row: JSONObject?): ValueDisciplineView? {
        if (row == null) {
            return null
        }
        val completeness = row.optString("completeness", "").trim()
        val contextLabel = row.optString("context_label", "").trim()
        val interpretation = row.optString("interpretation", "").trim()
        val doesNotProve = row.optString("does_not_prove", "").trim()
        val valueTrapWarning = mapValueTrapWarning(row.optJSONObject("value_trap_warning")) ?: return null
        if (completeness.isBlank() || contextLabel.isBlank() || interpretation.isBlank() || doesNotProve.isBlank()) {
            return null
        }
        return ValueDisciplineView(
            score = row.optInt("score"),
            maxScore = row.optInt("max_score"),
            availableSignals = row.optInt("available_signals"),
            completeness = completeness,
            contextLabel = contextLabel,
            interpretation = interpretation,
            missingSignals = mapStringArray(row.optJSONArray("missing_signals")),
            doesNotProve = doesNotProve,
            signals = mapValueDisciplineSignals(row.optJSONArray("signals")),
            valueTrapWarning = valueTrapWarning
        )
    }

    private fun mapValueDisciplineSignals(rows: JSONArray?): List<ValueDisciplineSignalView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { signal ->
                val key = signal.optString("key", "").trim()
                val label = signal.optString("label", "").trim()
                val family = signal.optString("family", "").trim()
                val status = signal.optString("status", "").trim()
                val reason = signal.optString("reason", "").trim()
                if (key.isBlank() || label.isBlank() || family.isBlank() || status.isBlank() || reason.isBlank()) {
                    null
                } else {
                    ValueDisciplineSignalView(
                        key = key,
                        label = label,
                        family = family,
                        status = status,
                        reason = reason,
                        value = signal.optNullableDouble("value")
                    )
                }
            }
        }
    }

    private fun mapValueTrapWarning(row: JSONObject?): ValueTrapWarningView? {
        if (row == null) {
            return null
        }
        val summary = row.optString("summary", "").trim()
        if (summary.isBlank()) {
            return null
        }
        return ValueTrapWarningView(
            triggered = row.optBoolean("triggered", false),
            summary = summary,
            reasonCodes = mapStringArray(row.optJSONArray("reason_codes"))
        )
    }

    private fun mapKillSwitchConditions(rows: JSONArray?): List<KillSwitchConditionView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { condition ->
                val conditionText = condition.optString("condition_text", "").trim()
                val signalType = condition.optString("signal_type", "").trim()
                if (conditionText.isBlank() || signalType.isBlank()) {
                    null
                } else {
                    KillSwitchConditionView(
                        conditionText = conditionText,
                        signalType = signalType,
                        direction = condition.optString("direction", "any"),
                        thresholdDescription = buildThresholdDescription(condition)
                    )
                }
            }
        }
    }

    private fun buildThresholdDescription(row: JSONObject): String? {
        val thresholdValue = row.optNullableDouble("threshold_value")
        val thresholdUnit = row.optNullableString("threshold_unit")
        return when {
            thresholdValue != null && thresholdUnit != null -> "$thresholdValue $thresholdUnit"
            thresholdValue != null -> thresholdValue.toString()
            else -> row.optNullableString("rationale")
        }
    }

    fun mapReportNote(payload: JSONObject): ReportNoteView? {
        val data = payload.optJSONObject("data") ?: payload
        val content = data.optString("content", "")
        val updatedAt = data.optNullableString("updated_at") ?: return null
        return ReportNoteView(content = content, updatedAt = updatedAt)
    }

    fun mapScenarioResult(payload: JSONObject): ScenarioResultView? {
        val reportId = payload.optString("report_id").ifBlank { return null }
        val base = mapValuation(payload.optJSONObject("base")) ?: return null
        val scenario = mapValuation(payload.optJSONObject("scenario")) ?: return null
        return ScenarioResultView(
            reportId = reportId,
            base = base,
            scenario = scenario,
            deterministicModel = payload.optNullableString("deterministic_model"),
            omissions = mapScenarioOmissions(payload.optJSONArray("omissions"))
        )
    }

    private fun mapSection(row: JSONObject): SectionView {
        return SectionView(
            sectionId = row.optNullableString("section_id"),
            title = row.optString("title", "Untitled"),
            body = row.optString("body", ""),
            status = row.optNullableString("status"),
            evidence = mapEvidence(row.optJSONArray("evidence"))
        )
    }

    private fun mapEvidence(rows: JSONArray?): List<EvidenceView> {
        if (rows == null) {
            return emptyList()
        }
        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { row ->
                EvidenceView(
                    sourceName = row.optString("source_name", "Unknown source"),
                    excerpt = row.optString("excerpt", ""),
                    url = row.optNullableString("url")
                )
            }
        }
    }

    private fun mapConfidence(row: JSONObject?): ConfidenceDisplayView? {
        if (row == null) {
            return null
        }
        return ConfidenceDisplayView(
            score = row.optNullableDouble("score"),
            label = row.optNullableString("label"),
            limitingFactors = mapStringArray(row.optJSONArray("limiting_factors"))
        )
    }

    private fun mapValuation(row: JSONObject?): ValuationDisplayView? {
        if (row == null) {
            return null
        }
        return ValuationDisplayView(
            fairValueMid = row.optNullableDouble("fair_value_mid"),
            fairValueLow = row.optNullableDouble("fair_value_low"),
            fairValueHigh = row.optNullableDouble("fair_value_high"),
            spotPrice = row.optNullableDouble("spot_price"),
            impliedUpsidePct = row.optNullableDouble("implied_upside_pct"),
            assumptions = mapValuationAssumptions(row.optJSONObject("assumptions")),
            degradedReason = row.optNullableString("degraded_reason")
        )
    }

    private fun mapValuationAssumptions(row: JSONObject?): ValuationAssumptionsView? {
        if (row == null) {
            return null
        }
        return ValuationAssumptionsView(
            methodology = row.optNullableString("methodology"),
            projectionYears = row.optNullableInt("projection_years"),
            terminalGrowthRate = row.optNullableDouble("terminal_growth_rate"),
            wacc = row.optNullableDouble("wacc")
        )
    }

    private fun mapHistorical(row: JSONObject?): HistoricalDisplayView? {
        if (row == null) {
            return null
        }
        return HistoricalDisplayView(
            latestPeriod = row.optNullableString("latest_period"),
            priorQuarterPeriod = row.optNullableString("prior_quarter_period"),
            yearAgoPeriod = row.optNullableString("year_ago_period"),
            financialSnapshotCount = row.optInt("financial_snapshot_count", 0),
            transcriptCount = row.optInt("transcript_count", 0)
        )
    }

    private fun mapTrustMetadata(row: JSONObject?): TrustMetadataView? {
        if (row == null) {
            return null
        }
        return TrustMetadataView(
            generatedAt = row.optNullableString("generated_at"),
            freshnessState = row.optNullableString("freshness_state"),
            evidenceCount = row.optNullableInt("evidence_count"),
            contradictionState = row.optNullableString("contradiction_state"),
            contradictions = mapTrustContradictions(row.optJSONArray("contradictions")),
            valuationState = row.optNullableString("valuation_state"),
            missingDataNotes = mapStringArray(row.optJSONArray("missing_data_notes")),
            quoteProvenance = mapQuoteProvenance(row.optJSONArray("quote_provenance")),
            thesisDrift = mapThesisDrift(row.optJSONObject("thesis_drift"))
        )
    }

    private fun mapTrustContradictions(row: JSONArray?): List<TrustContradictionView> {
        if (row == null) {
            return emptyList()
        }
        return (0 until row.length()).mapNotNull { index ->
            row.optJSONObject(index)?.let { entry ->
                val description = entry.optString("description", "").trim()
                if (description.isBlank()) {
                    null
                } else {
                    TrustContradictionView(
                        id = entry.optString("id", "contradiction-$index"),
                        description = description,
                        severity = entry.optString("severity", "medium")
                    )
                }
            }
        }
    }

    private fun mapQuoteProvenance(row: JSONArray?): List<TrustQuoteProvenanceView> {
        if (row == null) {
            return emptyList()
        }
        return (0 until row.length()).mapNotNull { index ->
            row.optJSONObject(index)?.let { entry ->
                val quote = entry.optString("quote", "").trim()
                if (quote.isBlank()) {
                    null
                } else {
                    TrustQuoteProvenanceView(
                        quote = quote,
                        sourceName = entry.optString("source_name", "Unknown source"),
                        sourceType = entry.optString("source_type", "article"),
                        sourcePeriod = entry.optNullableString("source_period"),
                        transcriptId = entry.optNullableString("transcript_id"),
                        retrievedAt = entry.optNullableString("retrieved_at")
                    )
                }
            }
        }
    }

    private fun mapThesisDrift(row: JSONObject?): TrustThesisDriftView? {
        if (row == null) {
            return null
        }
        val summary = row.optString("summary", "").trim()
        if (summary.isBlank()) {
            return null
        }
        return TrustThesisDriftView(
            status = row.optString("status", "unavailable"),
            summary = summary,
            reasons = mapStringArray(row.optJSONArray("reasons")),
            comparableReportId = row.optNullableString("comparable_report_id"),
            comparableGeneratedAt = row.optNullableString("comparable_generated_at"),
            comparableSchemaVersion = row.optNullableString("comparable_schema_version")
        )
    }

    private fun mapStringArray(row: JSONArray?): List<String> {
        if (row == null) {
            return emptyList()
        }
        return (0 until row.length()).mapNotNull { index ->
            row.optString(index).takeIf { it.isNotBlank() }
        }
    }

    private fun mapScenarioOmissions(row: JSONArray?): List<ScenarioInputOmissionView> {
        if (row == null) {
            return emptyList()
        }
        return (0 until row.length()).mapNotNull { index ->
            row.optJSONObject(index)?.let { omission ->
                val code = omission.optString("omission_code").trim()
                val text = omission.optString("omission_text").trim()
                if (code.isBlank() || text.isBlank()) {
                    null
                } else {
                    ScenarioInputOmissionView(
                        omissionCode = code,
                        omissionText = text,
                        affectsFields = mapStringArray(omission.optJSONArray("affects_fields"))
                    )
                }
            }
        }
    }
}

private fun JSONObject.optNullableString(key: String): String? {
    val value = optString(key, "")
    return if (value.isBlank()) null else value
}

private fun JSONObject.optNullableDouble(key: String): Double? {
    if (!has(key) || isNull(key)) {
        return null
    }
    val value = optDouble(key, Double.NaN)
    return if (value.isNaN()) null else value
}

private fun JSONObject.optNullableInt(key: String): Int? {
    if (!has(key) || isNull(key)) {
        return null
    }
    return optInt(key)
}

