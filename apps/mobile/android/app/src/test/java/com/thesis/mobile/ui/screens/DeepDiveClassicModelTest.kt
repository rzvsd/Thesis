package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.FilingMetricDeltaView
import com.thesis.mobile.model.TrustMetadataView
import com.thesis.mobile.ui.copy.DeepDiveCopy
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.theme.Tone
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.ZoneId
import java.time.ZonedDateTime

/** The classic Deep Dive's data layer (WP-D): periods, figures, the five-year series, hero KPIs, chapters, quotes. */
class DeepDiveClassicModelTest {

    private val structured = DeepDiveFixtures.structured
    private val sample = DeepDiveFixtures.sample

    @Test
    fun periodsReadEveryForm() {
        assertEquals("Q4 FY25", ClassicFormat.periodLabel("2025-Q4"))
        assertEquals("FY2025", ClassicFormat.periodLabel("2025-FY"))
        assertEquals("FY2025", ClassicFormat.periodLabel("FY2025"))
        assertEquals(ParsedPeriod(2025, 3), ClassicFormat.parsePeriod("Q3 FY25"))
        assertEquals("fiscal 2025", ClassicFormat.periodWords("2025-FY"))
        assertEquals("10-K FY2025", ClassicFormat.filingLabel("10-K", "2025-FY"))
        assertEquals("TTM", ClassicFormat.periodLabel("TTM"))
        assertNull(ClassicFormat.periodLabel(" "))
    }

    @Test
    fun figuresGoThroughFmt() {
        assertEquals("$416B", ClassicFormat.value(416.2e9, "currency"))
        assertEquals("46.9%", ClassicFormat.value(46.9, "pct"))
        assertEquals("33.1×", ClassicFormat.value(33.1, "multiple"))
        assertEquals("${Fmt.MINUS}3.10M", ClassicFormat.count(-3.1e6))
        assertEquals(Fmt.NOT_DISCLOSED, ClassicFormat.value(null, "currency"))
        // No raw doubles: the old classic view printed 391035000000.00.
        assertFalse(ClassicFormat.plain(391_035_000_000.0).contains("000000"))
    }

    @Test
    fun marginChangesArePointsAndOtherChangesSignedPercents() {
        val margin = FilingMetricDeltaView("Gross margin", "2025-FY", "2024-FY", "pct", 46.9, 46.2, 0.7, "improved", "")
        val revenue = FilingMetricDeltaView("Revenue", "2025-FY", "2024-FY", "currency", 1.0, 1.0, -9.2, "weakened", "")
        assertEquals("+0.7 points", ClassicFormat.change(margin))
        assertEquals("${Fmt.MINUS}9.2%", ClassicFormat.change(revenue))
        assertEquals(Tone.Favourable, ClassicFormat.tone("improved"))
        assertEquals(Tone.Unfavourable, ClassicFormat.tone("weakened"))
        assertEquals(DeltaBasis.Fiscal, ClassicFormat.basis(margin))
    }

    @Test
    fun splitLeadTakesTheFirstSentence() {
        assertEquals("One." to "", ClassicFormat.splitLead("One. "))
        val (lead, rest) = ClassicFormat.splitLead("Fiscal 2025 was a margin year. Revenue rose 6.4%.")
        assertEquals("Fiscal 2025 was a margin year.", lead)
        assertEquals("Revenue rose 6.4%.", rest)
    }

    @Test
    fun fiveYearFromHistoryReadsMarginFractionsAsPercents() {
        val five = FiveYearSeries.fromHistory(structured.financialAnalysis!!.annualHistory)!!
        assertEquals((2020..2025).toList(), five.years)
        assertEquals(46.9, five.grossMargin.last()!!, 1e-9)
        assertEquals("FY2020", five.labels.first())
        val (from, pct) = five.growthPct(five.revenue)!!
        assertEquals(2020, from)
        assertEquals(51.6, pct, 0.1)
    }

    @Test
    fun sampleFiveYearComesFromTheIndicatorTrends() {
        val five = DeepDiveFixtures.sampleFiveYear
        assertNotNull(five)
        five!!
        // current, one, three and five years ago: the years in between are not in the payload, so they are left
        // out instead of drawn as empty slots under a year label.
        assertEquals(listOf(2020, 2022, 2024, 2025), five.years)
        assertFalse(five.consecutive)
        assertEquals(265e9, five.revenue.last()!!, 1.0)
        assertTrue(five.revenue.all { it != null })
        assertEquals(DeepDiveCopy.filingSource, five.source)
        assertNull(FiveYearSeries.fromIndicatorsJson(JSONObject("{}")))
    }

    @Test
    fun heroKpisPreferFiscalYearLinesWithPeriodAndReference() {
        val kpis = heroKpis(structured, null)
        assertEquals(4, kpis.size)
        assertEquals("Sales, FY2025", kpis[0].label)
        assertEquals("$416B", kpis[0].value)
        assertEquals("+6.4%", kpis[0].delta)
        assertEquals("vs FY2024", kpis[0].reference)
        assertEquals("Operating margin, FY2025", kpis[1].label)
        assertEquals("+0.5 points", kpis[1].delta)
        assertEquals(Tone.Unfavourable, kpis[2].deltaTone)
    }

    @Test
    fun sampleHeroUsesTheFiscalYearLines() {
        val kpis = heroKpis(sample, DeepDiveFixtures.sampleFiveYear)
        assertTrue(kpis.isNotEmpty())
        assertEquals(0, kpis.size % 2)
        assertEquals("Sales, FY2025", kpis.first().label)
        assertEquals("vs FY2024", kpis.first().reference)
    }

    @Test
    fun heroKpisFallBackToTheAnnualHistory() {
        val kpis = heroKpis(structured.copy(filingRead = null), null)
        assertEquals("Sales, FY2025", kpis.first().label)
        assertEquals("32.0%", kpis[1].value)
        assertEquals("+0.5 points", kpis[1].delta)
    }

    @Test
    fun deltaTablesGroupByBasisAndHeadlineIsGenerated() {
        val tables = deltaTables(structured.filingRead!!.metricDeltas)
        assertEquals(listOf(DeltaBasis.Fiscal, DeltaBasis.Year), tables.map { it.basis })
        assertEquals("FY2024", tables[0].referencePeriod)
        assertEquals("Sales up 6.4% in fiscal 2025", filingHeadline(structured.filingRead!!.metricDeltas))
        assertEquals(DeepDiveCopy.filingTitle, filingHeadline(emptyList()))
        // A move that shows as 0.0 is no move.
        assertEquals(DeepDiveCopy.filingTitle, filingHeadline(structured.filingRead!!.metricDeltas.map { it.copy(deltaPct = 0.04) }))
        val model = deltaTableModel(tables[0], "10-K")
        assertEquals(2, model.columns.size)
        assertTrue(model.columns[1].subject)
        assertEquals(listOf("$391B", "$416B"), model.rows.first().values)
        assertEquals("", model.labelHeader)
        // The narrow shape: now and the change, the reference period in the change header.
        val compact = deltaTableModel(tables[0], "10-K", compact = true)
        assertEquals(listOf("FY2025"), compact.columns.map { it.period })
        assertEquals("vs FY2024", compact.deltaHeader)
        assertEquals(listOf("$416B"), compact.rows.first().values)
        assertEquals("+6.4%", compact.rows.first().delta)
    }

    @Test
    fun chaptersFollowTheContent() {
        assertEquals(
            listOf(
                ClassicChapter.Summary, ClassicChapter.Filing, ClassicChapter.Financials, ClassicChapter.Value,
                ClassicChapter.Risks, ClassicChapter.Evidence, ClassicChapter.Desk,
            ),
            classicPlan(structured, null, withDesk = true).chapters,
        )
        val samplePlan = classicPlan(sample, DeepDiveFixtures.sampleFiveYear, withDesk = false)
        assertTrue(ClassicChapter.Financials in samplePlan.chapters)
        assertTrue(ClassicChapter.Filing in samplePlan.chapters)
        assertFalse(ClassicChapter.Desk in samplePlan.chapters)
        assertNotNull(samplePlan.fiveYear)
        assertEquals(
            listOf(ClassicChapter.Findings, ClassicChapter.Evidence),
            classicPlan(DeepDiveFixtures.legacy, null, withDesk = false).chapters,
        )
    }

    @Test
    fun chapterTitlesAreGeneratedAndNeverAdvise() {
        val plan = classicPlan(structured, null, withDesk = true)
        val titles = plan.chapters.map { chapterHead(structured, plan, it).title }
        assertTrue(titles.toString(), "Sales up 52% since FY2020" in titles)
        assertTrue(titles.toString(), "One share could be worth $186 to $262" in titles)
        assertTrue(titles.toString(), "2 warning lines to watch" in titles)
        val banned = Regex("""\b(buy|sell|hold|upside|target|cheap|attractive)\b""", RegexOption.IGNORE_CASE)
        titles.forEach { assertFalse(it, banned.containsMatchIn(it)) }
        assertEquals(structured.storyHeader!!.readerTakeaway, chapterUpshot(structured, ClassicChapter.Summary))
        assertNull(chapterUpshot(structured, ClassicChapter.Risks))
    }

    @Test
    fun heroEyebrowAndBadges() {
        assertEquals("Deep Dive · from the yearly report (10-K) for fiscal 2025", heroEyebrow(structured))
        assertEquals("Deep Dive · from the yearly report (10-K) for fiscal 2025", heroEyebrow(sample))
        val badges = heroBadges(structured, sample = false).map { it.text }
        assertEquals(listOf("How recent: new", "15 sources", "How sure: medium"), badges)
        assertEquals(DeepDiveCopy.sampleBadge, heroBadges(sample, sample = true).first().text)
    }

    @Test
    fun openSourcesKeepOnlyWebAddresses() {
        val sources = openSources(structured)
        assertTrue(sources.isNotEmpty())
        assertTrue(sources.all { it.url.startsWith("https://") })
        assertEquals(sources.size, sources.distinctBy { it.url }.size)
    }

    @Test
    fun quotesCarryTheirChapterAndFiling() {
        val quote = NoteQuotes.format("Gross margin  reached\n46.9%.", QuoteSource(4, "Financials", "aapl", "10-K FY2025"))
        assertEquals("> \"Gross margin reached 46.9%.\" (Ch. 04 Financials, AAPL 10-K FY2025)", quote)
        assertEquals(quote, NoteQuotes.append("  ", quote))
        assertEquals("Mine\n\n$quote", NoteQuotes.append("Mine\n", quote))
    }

    @Test
    fun scenarioInputsAreCheckedAsTyped() {
        assertEquals(10, ScenarioInput.years("10"))
        assertNull(ScenarioInput.years("0"))
        assertNull(ScenarioInput.years("31"))
        assertEquals(2.5, ScenarioInput.percent("2.5%")!!, 1e-9)
        assertEquals(-1.0, ScenarioInput.percent("${Fmt.MINUS}1")!!, 1e-9)
        assertEquals("2.5", ScenarioInput.fieldText(0.025))
        assertEquals(Triple(null, null, null), ScenarioInput.errors("", "", ""))
        assertEquals(DeepDiveCopy.errYears, ScenarioInput.errors("abc", "2", "8").first)
        assertEquals(DeepDiveCopy.errPercent, ScenarioInput.errors("10", "x", "8").second)
        assertEquals(DeepDiveCopy.errWaccAboveGrowth, ScenarioInput.errors("10", "3", "2").third)
    }

    @Test
    fun copyHasNoBannedWords() {
        val banned = Regex("""\b(buy|sell|hold|upside|downside|target|cheap|expensive|attractive|entry|exit|stop)\b""", RegexOption.IGNORE_CASE)
        val strings = listOf(
            DeepDiveCopy.modelRangeCaption, DeepDiveCopy.priceInReport, DeepDiveCopy.yourValueGap("+3.9%"),
            DeepDiveCopy.sampleNote, DeepDiveCopy.disclaimer,
            DeepDiveCopy.valueClassOther,
        ) + DeepDiveCopy.feedbackOptions.map { it.second }
        strings.forEach { assertFalse(it, banned.containsMatchIn(it)) }
    }

    @Test
    fun valueLensLabelsAreProductWords() {
        // The closed ValueClassification set (packages/contracts/src/financial-indicators.ts).
        val keys = listOf(
            "classic_value", "quality_value", "quality_growth", "expensive_growth",
            "turnaround", "distressed", "value_trap_risk", "insufficient_data",
        )
        keys.forEach { key ->
            assertNotNull(key, DeepDiveCopy.valueClass(key))
            val label = ClassicFormat.classificationLabel(key)
            assertFalse(label, ClassicFormat.SPEC_BANNED.containsMatchIn(label))
            assertFalse(label, label.contains('_'))
        }
        assertEquals("Growing, at a high price", ClassicFormat.classificationLabel("expensive_growth"))
        assertEquals("Not enough data", ClassicFormat.classificationLabel("insufficient_data"))
        assertEquals("Growing, at a high price · how sure: medium",
            DeepDiveCopy.classification(ClassicFormat.classificationLabel("expensive_growth"), "Medium"))
        // An unknown key is humanized, unless its words are banned.
        assertEquals("Deep value", ClassicFormat.classificationLabel("deep_value"))
        assertEquals(DeepDiveCopy.valueClassOther, ClassicFormat.classificationLabel("cheap_cyclical"))
        assertEquals(DeepDiveCopy.valueClassOther, ClassicFormat.classificationLabel("overvalued"))
    }

    @Test
    fun generatedTitleWordsComeFromTheCopy() {
        assertEquals("up 8.2%", ClassicFormat.moved(true, "+8.2%"))
        assertEquals("down 300 bps", ClassicFormat.moved(false, "${Fmt.MINUS}300 bps"))
        assertEquals("fiscal 2025", ClassicFormat.periodWords("FY2025"))
        assertEquals(DeepDiveCopy.basisOnYear, DeepDiveCopy.basisLabel("yoy"))
        assertEquals(DeepDiveCopy.basisOnQuarter, DeepDiveCopy.basisLabel("QOQ"))
    }

    @Test
    fun axisAndHeadlineMoneyIsWhole() {
        assertEquals("$0", ClassicFormat.wholeMoney(0.0))
        assertEquals("$186", ClassicFormat.wholeMoney(185.6))
        assertEquals("$1.2K", ClassicFormat.wholeMoney(1204.0))
        assertEquals("$300B", ClassicFormat.wholeMoney(300e9))
        assertEquals("$50B", ClassicFormat.wholeMoney(50e9))
        assertEquals("$2.5B", ClassicFormat.wholeMoney(2.5e9))
        assertEquals("${Fmt.MINUS}$20", ClassicFormat.wholeMoney(-20.0))
        assertEquals("50%", ClassicFormat.wholePct(50.0))
        assertEquals("$180", ClassicFormat.rangeMoney(180.0))
        assertEquals("$241.50", ClassicFormat.rangeMoney(241.5))
    }

    private fun entries(report: com.thesis.mobile.model.DeepDiveReportView, plan: ClassicPlan): ClassicItems =
        ClassicItems().apply { addChapters(report, plan, ClassicContext(report.ticker, null, null, {})) }

    @Test
    fun chartCardsAreNumberedAcrossChapters() {
        // Five-year revenue (1), margins (2), the model range (3), sources per section (4): the next is 5.
        val items = entries(structured, classicPlan(structured, null, withDesk = false))
        assertEquals(5, items.nextFigure())
        assertTrue(items.entries.any { it.key.startsWith("ev-bars") })
    }

    @Test
    fun sampleHasNoModelRangeToDraw() {
        // The bundled asset has no valuation block, so the Value chapter keeps its static title and draws no range
        // bar; the range bar is pinned by the structured fixture (HANDOFF-D: waiver asked of the spec owner).
        assertNull(sample.valuation)
        val plan = classicPlan(sample, DeepDiveFixtures.sampleFiveYear, withDesk = false)
        assertTrue(ClassicChapter.Value in plan.chapters)
        assertEquals(DeepDiveCopy.valueTitle, chapterHead(sample, plan, ClassicChapter.Value).title)
        val keys = entries(sample, plan).entries.map { it.key }
        assertTrue(keys.toString(), keys.any { it.startsWith("fin-five") })
        assertFalse(keys.toString(), keys.any { it.startsWith("value-range") || it.startsWith("value-band") })
    }

    @Test
    fun filingPointsSkipWhatTheChapterAlreadySays() {
        val points = filingPoints(sample)
        val lede = chapterHead(sample, classicPlan(sample, null, withDesk = false), ClassicChapter.Filing).lede!!
        val said = "${lede.first} ${lede.second} ${sample.filingRead!!.whatChanged}".lowercase()
        assertTrue(points.isNotEmpty())
        points.forEach { assertFalse(it, said.contains(it.lowercase())) }
        assertTrue(sample.filingRead!!.topChanges.size > points.size)
    }

    @Test
    fun sampleHeroNamesTheCompany() {
        val shown = sampleWithIssuer(sample)
        assertEquals(DeepDiveCopy.sampleIssuer, shown.issuer?.name)
        assertEquals(structured, sampleWithIssuer(structured))
    }

    @Test
    fun modelKeysAreWordsOrHidden() {
        assertEquals("Discounted cash flow (DCF) model", DeepDiveCopy.modelName("dcf_v2"))
        assertEquals("Reverse discounted cash flow (DCF) model", DeepDiveCopy.modelName("reverse_dcf"))
        assertNull(DeepDiveCopy.modelName("xgb_2025"))
    }

    @Test
    fun journalMetaDoesNotRepeatTheTitle() {
        assertNull(journalEventLabel("The other side written", "opposite_case_generated"))
        assertEquals("Warning line crossed", journalEventLabel("Gross margin line crossed", "kill_switch_alert_fired"))
    }

    @Test
    fun onlyTheLinesThesisLooksAtAreNotLeftToTheReader() {
        assertTrue(listOf("thesis_state", "thesis_drift").all(::isWatchedByThesis))
        // Prices only once there is a licence for them.
        assertFalse(listOf("price_move_pct", "price_move").any(::isWatchedByThesis))
        assertFalse(listOf("gross_margin", "services_growth", "filing", "").any(::isWatchedByThesis))
    }

    @Test
    fun killSwitchSubLineDoesNotRepeatTheSignal() {
        assertEquals("The line: Gross margin under 44%", killSwitchSub("gross_margin", "Gross margin under 44%"))
        assertEquals("Services growth · The line: under 5%", killSwitchSub("services_growth", "under 5%"))
        assertNull(killSwitchSub("", null))
    }

    @Test
    fun metricDeltasAreOneTablePerBasis() {
        val panel = com.thesis.mobile.model.MetricDeltaPanelView(
            title = "What moved",
            metrics = listOf(
                com.thesis.mobile.model.MetricDeltaItemView("Revenue", 70.0, 65.0, 7.7, "qoq", "improved"),
                com.thesis.mobile.model.MetricDeltaItemView("Revenue", 70.0, 60.0, 16.7, "yoy", "improved"),
                com.thesis.mobile.model.MetricDeltaItemView("Gross margin", 70.0, 68.0, 2.9, "qoq", "improved"),
            ),
        )
        val tables = metricDeltaTables(panel)
        assertEquals(listOf(DeepDiveCopy.basisQuarter, DeepDiveCopy.basisYear), tables.map { it.label })
        assertEquals(listOf("Sales", "Gross margin"), tables[0].full.rows.map { it.label })
        assertEquals("in a quarter", tables[0].full.columns.last().filing)
        assertEquals(1, tables[0].compact.columns.size)
    }

    private val zone: ZoneId = ZoneId.of("Europe/Bucharest")
    private val fmt = Fmt(Clock.fixed(ZonedDateTime.of(2026, 11, 24, 7, 2, 0, 0, zone).toInstant(), zone), zone, is24h = true)

    @Test
    fun coherencePeriodReadsIsoDatesAndNeverShowsThemRaw() {
        assertEquals("October 2025", coherencePeriod("2025-10-01", "2025-10-31", fmt))
        assertEquals("February 2024", coherencePeriod("2024-02-01", "2024-02-29", fmt))
        assertEquals("1 to 15 Nov", coherencePeriod("2026-11-01", "2026-11-15", fmt))
        assertEquals("27 Oct 2025 to 2 Nov 2025", coherencePeriod("2025-10-27", "2025-11-02", fmt))
        // A timestamp that starts with a date reads the same.
        assertEquals("October 2026", coherencePeriod("2026-10-01T00:00:00Z", "2026-10-31T23:59:59Z", fmt))
        // What does not parse is shown as sent; nothing to show is null.
        assertEquals("Q3 to Q4", coherencePeriod("Q3", "Q4", fmt))
        assertNull(coherencePeriod("", " ", fmt))
        val iso = Regex("""\d{4}-\d{2}-\d{2}""")
        assertFalse(iso.containsMatchIn(coherencePeriod("2025-10-01", "2025-10-31", fmt)!!))
    }

    @Test
    fun rangeChartTitleSaysWhereThePriceSits() {
        assertEquals("The price was 6% above the model’s middle guess", modelRangeTitle(205.0, 251.0, 228.0, 241.5))
        assertEquals("The price was 10% below the model’s middle guess", modelRangeTitle(180.0, 260.0, 220.0, 198.0))
        assertEquals(DeepDiveCopy.rangeTitleAtBase, modelRangeTitle(205.0, 251.0, 228.0, 228.5))
        assertEquals(DeepDiveCopy.rangeTitleBelowBear, modelRangeTitle(205.0, 251.0, 228.0, 190.0))
        assertEquals(DeepDiveCopy.rangeTitleAboveBull, modelRangeTitle(205.0, 251.0, 228.0, 270.0))
        assertEquals(DeepDiveCopy.rangeTitleInside, modelRangeTitle(205.0, 251.0, null, 230.0))
        assertEquals("The model’s middle guess is $228", modelRangeTitle(205.0, 251.0, 228.0, null))
        assertEquals(DeepDiveCopy.modelRangeCaption, modelRangeTitle(205.0, 251.0, null, null))
        val banned = Regex("""\b(upside|downside|target|cheap|expensive|attractive)\b""", RegexOption.IGNORE_CASE)
        listOf(
            modelRangeTitle(205.0, 251.0, 228.0, 241.5), DeepDiveCopy.rangeTitleAtBase, DeepDiveCopy.rangeTitleBelowBear,
            DeepDiveCopy.rangeTitleAboveBull, DeepDiveCopy.rangeTitleInside,
        ).forEach { assertFalse(it, banned.containsMatchIn(it)) }
    }

    @Test
    fun indicatorGroupSaysASharedPeriodOnce() {
        fun ind(period: String) = com.thesis.mobile.model.IndicatorView("profitability", "ROIC", 30.0, "pct", period, "")
        assertEquals("Profitability, FY2025" to false, indicatorGroupHead("Profitability", listOf(ind("2025-FY"), ind("FY2025"))))
        assertEquals("Growth" to true, indicatorGroupHead("Growth", listOf(ind("2025-FY"), ind("2025-Q4"))))
        assertEquals("Growth" to false, indicatorGroupHead("Growth", listOf(ind(""), ind(" "))))
    }

    @Test
    fun trustScorecardsAndRangeBandsAreDrawn() {
        val trust = com.thesis.mobile.model.TrustScorecardPanelView(
            title = "How far to trust it", freshnessState = "degraded", contradictionState = "none_found", evidenceCount = 14,
        )
        val empty = com.thesis.mobile.model.TrustScorecardPanelView(title = "Nothing stated")
        val report = structured.copy(visualPanels = structured.visualPanels + trust + empty)
        assertEquals(listOf(trust), trustScorecards(report))
        assertEquals(
            listOf("How recent" to "Getting old", "Conflicts between sources" to "None found", "Sources" to "14 sources"),
            trustScorecardRows(trust).map { it.label to it.value },
        )
        assertTrue(ClassicChapter.Evidence in classicPlan(report, null, withDesk = false).chapters)
        val same = com.thesis.mobile.model.RangeBandPanelView(title = "Range", lowValue = 205.0, highValue = 251.0)
        val other = com.thesis.mobile.model.RangeBandPanelView(title = "Peers", lowValue = 150.0, highValue = 300.0)
        val open = com.thesis.mobile.model.RangeBandPanelView(title = "Open", lowValue = 150.0)
        assertEquals(listOf(other), rangeBands(listOf(same, other, open), 205.0 to 251.0))
        assertEquals(listOf(same, other), rangeBands(listOf(same, other, open), null))
    }

    @Test
    fun explainersAloneAreReadingNotesNotEvidence() {
        // The sample has education boxes and no sources: its last chapter is reading notes.
        val onlyExplainers = classicPlan(sample, DeepDiveFixtures.sampleFiveYear, withDesk = false)
        assertEquals(ClassicChapter.Reading, onlyExplainers.chapters.last())
        assertFalse(ClassicChapter.Evidence in onlyExplainers.chapters)
        assertEquals(DeepDiveCopy.readingTitle, chapterHead(sample, onlyExplainers, ClassicChapter.Reading).title)
        val bare = structured.copy(
            sections = emptyList(), investmentMemo = null, coverageTruth = null, trustMetadata = null, visualPanels = emptyList(),
        )
        val plan = classicPlan(bare, null, withDesk = false)
        assertTrue(plan.chapters.toString(), ClassicChapter.Reading in plan.chapters)
        assertFalse(ClassicChapter.Evidence in plan.chapters)
        assertEquals("How to read the numbers", chapterHead(bare, plan, ClassicChapter.Reading).title)
    }

    /** Every string in [node] with its JSON path. */
    private fun strings(node: Any?, path: String = "$"): List<Pair<String, String>> = when (node) {
        is JSONObject -> node.keySet().flatMap { strings(node.opt(it), "$path.$it") }
        is JSONArray -> (0 until node.length()).flatMap { strings(node.opt(it), "$path[$it]") }
        is String -> listOf(path to node)
        else -> emptyList()
    }

    @Test
    fun sampleAssetSpeaksTheProductVocabulary() {
        // The first-run sample shows the asset's prose as written (5.16), so the asset itself is held to C1: no
        // SPEC 4 word (nor "cheaper" / "cheapness"), no em dash or "!", no "QOQ"/"YOY" shorthand, and no fourth
        // quarter filed on a 10-Q.
        val all = strings(DeepDiveFixtures.sampleJson)
        assertTrue(all.size > 100)
        val cheapFamily = Regex("""\bcheap""", RegexOption.IGNORE_CASE)
        val shorthand = Regex("""\b(QOQ|YOY)\b""")
        all.forEach { (path, text) ->
            assertFalse("$path: $text", ClassicFormat.SPEC_BANNED.containsMatchIn(text))
            assertFalse("$path: $text", cheapFamily.containsMatchIn(text))
            assertFalse("$path: $text", shorthand.containsMatchIn(text))
            assertFalse("$path: $text", text.contains('\u2014') || text.contains('!'))
        }
        val latest = DeepDiveFixtures.sampleJson.getJSONObject("filing_intelligence").getJSONObject("latest_filing")
        assertFalse(latest.toString(), latest.optString("form") == "10-Q" && latest.optInt("fiscal_quarter") == 4)
        assertEquals("Deep Dive · from the yearly report (10-K) for fiscal 2025", heroEyebrow(sample))
    }

    @Test
    fun evidenceHeadlineCountsWhatItsBarsShow() {
        // The trust count can differ from the sections' own lists; the chapter's headline sits over bars of the
        // per-section counts, so it says their total, and the hero badge says the same (phone test D-10).
        val report = structured.copy(trustMetadata = TrustMetadataView(freshnessState = "fresh", evidenceCount = 14))
        val plan = classicPlan(report, null, withDesk = true)
        assertEquals(15, report.sections.sumOf { it.evidence.size })
        assertEquals("15 sources in 4 parts", chapterHead(report, plan, ClassicChapter.Evidence).title)
        // No section lists its sources: the trust count, worded without claiming sections.
        val bare = report.copy(sections = report.sections.map { it.copy(evidence = emptyList()) })
        assertEquals("14 sources back this Deep Dive", chapterHead(bare, classicPlan(bare, null, withDesk = true), ClassicChapter.Evidence).title)
    }

    @Test
    fun fiveYearCardsNameTheirOwnSourceAndPeriod() {
        val five = FiveYearSeries.fromHistory(structured.financialAnalysis!!.annualHistory)!!
        assertEquals(DeepDiveCopy.incomeAndCashFlow, five.source)
        assertEquals(DeepDiveCopy.incomeStatement, five.marginsSource)
        assertEquals("Operating margin up 7.9 points since FY2020", classicMarginsTitle(five))
        val sampleFive = DeepDiveFixtures.sampleFiveYear!!
        assertEquals(DeepDiveCopy.filingSource, sampleFive.marginsSource)
        assertTrue(classicMarginsTitle(sampleFive), classicMarginsTitle(sampleFive).endsWith("since FY2020"))
    }

    @Test
    fun historyKpisToneTheirChangeBySign() {
        // No native memo: the hero's lines come from the annual history, with no worker judgement; up reads
        // favourable, down unfavourable, as the filing path's improved / weakened.
        val kpis = heroKpis(structured.copy(filingRead = null), null)
        assertEquals(listOf("Sales, FY2025", "Operating margin, FY2025", "Free cash flow, FY2025", "Profit, FY2025"), kpis.map { it.label })
        assertEquals(listOf(Tone.Favourable, Tone.Favourable, Tone.Unfavourable, Tone.Favourable), kpis.map { it.deltaTone })
        assertEquals("${Fmt.MINUS}9.2%", kpis[2].delta)
        val flat = structured.financialAnalysis!!.annualHistory.map { it.copy(operatingMargin = 0.32) }
        val flatKpis = heroKpis(structured.copy(filingRead = null, financialAnalysis = structured.financialAnalysis!!.copy(annualHistory = flat)), null)
        assertEquals(Tone.Neutral, flatKpis[1].deltaTone)
    }

    @Test
    fun fiveYearMarginsUseOneScalePerReport() {
        // Percent margins with a thin year: 0.8 is 0.8%, never 80% beside years drawn as percents.
        fun row(year: Int, op: Double) = com.thesis.mobile.model.FinancialHistoryRowView(
            period = "FY$year", periodType = "annual", fiscalYear = year, revenue = 100.0, operatingMargin = op, netIncome = op,
        )
        val series = FiveYearSeries.fromHistory(listOf(row(2023, 12.0), row(2024, 0.8), row(2025, -1.2)))!!
        assertEquals(listOf(12.0, 0.8, -1.2), series.operatingMargin)
        // A legacy report in fractions is scaled as a whole.
        val legacy = FiveYearSeries.fromHistory(listOf(row(2024, 0.12).copy(netIncome = 12.0), row(2025, 0.10).copy(netIncome = 10.0)))!!
        assertEquals(12.0, legacy.operatingMargin[0]!!, 1e-9)
        assertEquals(10.0, legacy.operatingMargin[1]!!, 1e-9)
    }

    @Test
    fun everyScoreSaysWhatItIsAndWhichWayIsGood() {
        assertEquals(
            listOf(
                "How recent: how new the company’s data was when this was written. Newer is better.",
                "How sure: how well the data backs this Deep Dive. High is best.",
            ),
            heroBadgeLines(structured),
        )
        // No badge, no line about it.
        assertEquals(emptyList<String>(), heroBadgeLines(structured.copy(trustMetadata = null, confidence = null, confidenceLabel = null)))
        val trust = com.thesis.mobile.model.TrustScorecardPanelView(
            title = "Checks", freshnessState = "fresh", contradictionState = "present", valuationState = "omitted", evidenceCount = 3,
        )
        val rows = trustScorecardRows(trust)
        assertEquals(4, rows.size)
        rows.forEach { assertTrue(it.toString(), it.means.endsWith(".") && it.value.isNotBlank()) }
        assertTrue(DeepDiveCopy.disciplineMeans(9).startsWith("Nine yes or no questions"))
    }

    @Test
    fun aCheckWithoutDataIsAMissingNumberNotAFail() {
        assertEquals("Passes", DeepDiveCopy.checkStatus("pass"))
        assertEquals("Does not pass", DeepDiveCopy.checkStatus("fail"))
        assertEquals("Not available yet", DeepDiveCopy.checkStatus("unavailable"))
        assertEquals("Too little data to be sure", DeepDiveCopy.confidenceBadge("insufficient_data"))
        assertNull(DeepDiveCopy.driftState("available"))
        assertEquals("Nothing earlier to compare with", DeepDiveCopy.driftState("unavailable"))
    }

    @Test
    fun theGrowthFieldNamesTheYearsThatWereTyped() {
        assertEquals("Growth after year ten (terminal growth)", DeepDiveCopy.terminalGrowth(10))
        assertEquals("Growth after year five (terminal growth)", DeepDiveCopy.terminalGrowth(5))
        assertEquals("Growth after year 15 (terminal growth)", DeepDiveCopy.terminalGrowth(15))
        assertEquals("Growth after those years (terminal growth)", DeepDiveCopy.terminalGrowth(null))
    }

    @Test
    fun serverLabelsReadInEverydayWords() {
        assertEquals("Sales", DeepDiveCopy.metricLabel("Revenue"))
        assertEquals("Profit", DeepDiveCopy.metricLabel("Net income"))
        assertEquals("Sales growth in a year", DeepDiveCopy.metricLabel("Revenue YoY"))
        assertEquals("Profit margin", DeepDiveCopy.metricLabel("Net margin"))
        assertEquals("Free cash flow margin", DeepDiveCopy.metricLabel("FCF margin"))
        assertEquals("ROIC", DeepDiveCopy.metricLabel("ROIC"))
        assertEquals(
            listOf("Stronger", "Weaker", "Weaker", "About the same", null),
            listOf("improving", "weakened", "deteriorating", "stable", "mixed").map(DeepDiveCopy::directionWord),
        )
    }
}
