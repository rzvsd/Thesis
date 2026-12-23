package com.thesis.mobile.preview

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.thesis.mobile.preview.fixtures.TodayPageFixtures
import com.thesis.mobile.preview.fixtures.TodayPageLocals
import com.thesis.mobile.preview.fixtures.todayPage
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.screens.CompanyCards
import com.thesis.mobile.ui.theme.TodayCardTokens
import com.thesis.mobile.ui.today.CompanyCard
import com.thesis.mobile.ui.today.SalesLine
import com.thesis.mobile.ui.today.TodayGuess
import com.thesis.mobile.ui.today.TodayMemory
import java.time.LocalDate
import kotlinx.coroutines.delay
import org.junit.Test

/** The company cards of Today in every state, at every size, and in the middle of their movements. Run: -Pscreens.only='^cards-' */
class TodayCardRenders {

    private val narrow = PhoneSpec.NARROW_WIDTH_DP
    private val dark = listOf(PreviewTheme.DARK)
    private val quiet = cards(TodayPageFixtures.quiet)
    private val results = cards(TodayPageFixtures.results, TodayPageFixtures.resultsMemory, onResultsDay = true)
    private val arrived = cards(TodayPageFixtures.results, TodayPageFixtures.resultsMemory.salesSeen("MSFT", LocalDate.of(2026, 12, 31), LocalDate.of(2027, 1, 27)), onResultsDay = true)
    private val gaps = cards(TodayPageFixtures.gaps)

    // ---- At rest

    @Test fun closed() { still("closed", quiet) }
    @Test fun resultsDay() { still("results", arrived) }
    @Test fun gaps() { still("gaps", gaps) }
    @Test fun one() { still("one", quiet.take(1), themes = dark) }
    @Test fun six() { still("six", cards(TodayPageFixtures.many).take(6)) }
    @Test fun reducedMotion() { still("reduced", results, open = "MSFT", reduced = true, themes = dark) }

    @Test fun openWaiting() { still("open-waiting", quiet, open = "MSFT") }
    @Test fun openPicked() {
        val memory = TodayPageFixtures.memory.with(TodayGuess("MSFT", LocalDate.of(2026, 12, 31), more = true, baseline = 18.8))
        still("open-picked", cards(TodayPageFixtures.quiet, memory), open = "MSFT", reminders = setOf("results:MSFT"), themes = dark)
    }
    @Test fun openNote() { still("open-note", quiet, open = "JPM", themes = dark) }
    @Test fun openNews() { still("open-news", cards(TodayPageFixtures.view), open = "NVDA", themes = dark) }
    @Test fun openLast() { still("open-last", quiet, open = "NVDA", themes = dark) }
    @Test fun openArrived() { still("open-arrived", arrived, open = "MSFT") }
    @Test fun openAwaiting() { still("open-awaiting", arrived, open = "JPM", themes = dark) }
    @Test fun openNoSales() { still("open-no-sales", gaps, open = "JPM", themes = dark) }
    @Test fun openNotRead() { still("open-not-read", gaps, open = "SAP", themes = dark) }
    @Test fun openReading() { still("open-reading", gaps, open = "PM", themes = dark) }

    // ---- Narrow phone, large text, awkward words

    @Test fun narrow() { sizes("closed", quiet) }
    @Test fun narrowResults() { sizes("results", arrived) }
    @Test fun narrowOpen() { sizes("open", quiet, "JPM") }
    @Test fun narrowArrived() { sizes("open-arrived", arrived, "MSFT") }
    @Test fun narrowGaps() { sizes("gaps", gaps, "PM") }
    @Test fun awkward() {
        val msft = quiet.first { it.ticker == "MSFT" }
        val out = arrived.first { it.ticker == "MSFT" }
        val cards = listOf(
            msft.copy(ticker = "A", name = "Philip Morris International", hue = 0),
            out.copy(ticker = "B", name = "V", hue = 1, line = SalesLine("Sales, Oct to Dec", "CHF 9.87B"), under = "A year earlier CHF 10.2B"),
            out.copy(ticker = "C", name = "Taiwan Semiconductor", hue = 2, line = SalesLine("Sales, Oct to Dec", "$1.23T"), under = "A year earlier $1.02T"),
            msft.copy(ticker = "D", name = "Berkshire Hathaway", hue = 3, count = "Today", countCaption = "results", countIsWord = true),
            msft.copy(ticker = "E", name = "Alibaba Group Holding", hue = 4, under = "News yesterday", count = "1", countCaption = "day"),
            msft.copy(ticker = "F", name = "Thermo Fisher Scientific", hue = 5, count = null, countCaption = null),
        )
        still("awkward", cards, themes = dark)
        sizes("awkward", cards)
    }

    /** Sales that rose steeply, fell, and stayed the same. */
    @Test fun growth() {
        for ((name, last) in listOf("steep" to 412.0, "fell" to -3.0, "same" to 0.0)) {
            val view = TodayPageFixtures.quiet.let { v ->
                v.copy(companies = v.companies.map { c ->
                    val q = c.sales?.last ?: return@map c
                    c.copy(sales = c.sales!!.copy(last = q.copy(growth = last, sales = q.yearAgo!! * (1 + last / 100)), growth = c.sales!!.growth.dropLast(1) + last))
                })
            }
            render("growth-$name-360", cards(view).take(2), "MSFT", widthDp = narrow, themes = dark)
        }
    }

    // ---- In movement

    @Test fun opening() { for (ms in listOf(80L, 160L, 240L)) moving("opening-$ms", quiet, ms) { "MSFT" } }
    @Test fun switching() { moving("switching-120", quiet, 120, from = "JPM") { "AAPL" } }
    @Test fun closing() { moving("closing-120", quiet, 120, from = "MSFT") { null } }
    @Test fun engraving() {
        for (ms in listOf(0L, 300L, 600L, 820L)) render("engrave-$ms", results, null, settleMs = 48 + TodayCardTokens.BEAD_IN_MS + ms, frameMs = 12, themes = dark, onPage = true)
    }

    // ---- Helpers

    private fun cards(view: TodayView, memory: TodayMemory = TodayPageFixtures.memory, onResultsDay: Boolean = false): List<CompanyCard> =
        todayPage(view, memory, if (onResultsDay) TodayPageFixtures.resultsClock else TodayPageFixtures.clock).cards()

    private fun still(name: String, cards: List<CompanyCard>, open: String? = null, reminders: Set<String> = emptySet(), reduced: Boolean = false, themes: List<PreviewTheme> = PreviewTheme.entries) =
        render(name, cards, open, reminders, reduced = reduced, themes = themes)

    private fun sizes(name: String, cards: List<CompanyCard>, open: String? = null) {
        listOf(1f to "1x", 1.3f to "1_3x", 2f to "2x").forEach { (scale, label) ->
            render("$name-360-$label", cards, open, widthDp = narrow, fontScale = scale, themes = dark)
        }
    }

    /** [ms] after a tap that opens or closes a card. */
    private fun moving(name: String, cards: List<CompanyCard>, ms: Long, from: String? = null, to: () -> String?) =
        render(name, cards, from, settleMs = TAP_MS + ms, frameMs = 16, themes = dark, tapTo = to)

    private fun render(
        name: String, cards: List<CompanyCard>, open: String?, reminders: Set<String> = emptySet(), widthDp: Int = PhoneSpec.WIDTH_DP, fontScale: Float = 1f,
        reduced: Boolean = false, settleMs: Long = 1_500, frameMs: Long = 100, themes: List<PreviewTheme> = PreviewTheme.entries, tapTo: (() -> String?)? = null,
        onPage: Boolean = false,
    ) {
        // A number is only engraved well inside a window, so that one needs a phone's height instead of a tall sheet.
        val height = if (onPage) PhoneSpec.HEIGHT_DP else TALL
        renderScreen("cards-$name", widthDp, height, themes = themes, settleMs = settleMs, frameMs = frameMs, fontScale = fontScale, reducedMotion = reduced, fitHeight = !onPage) {
            Box(Modifier.padding(top = if (onPage) 160.dp else 0.dp)) { Stack(cards, open, reminders, tapTo) }
        }
    }

    @Composable
    private fun Stack(cards: List<CompanyCard>, at: String?, reminders: Set<String>, tapTo: (() -> String?)?) = TodayPageLocals {
        var open by remember { mutableStateOf(at) }
        LaunchedEffect(Unit) {
            if (tapTo == null) return@LaunchedEffect
            delay(TAP_MS)
            open = tapTo()
        }
        Box(Modifier.padding(horizontal = 12.dp, vertical = 24.dp)) {
            CompanyCards(cards, open, reminders, { open = it }, {}, { _, _ -> }, {}, { _, _ -> })
        }
    }

    private companion object {
        const val TALL = 2_300
        const val TAP_MS = 320L
    }
}
