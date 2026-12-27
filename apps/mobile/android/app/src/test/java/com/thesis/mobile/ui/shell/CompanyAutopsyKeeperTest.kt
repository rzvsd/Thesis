package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.AutopsyPage
import com.thesis.mobile.model.AutopsyStory
import com.thesis.mobile.model.CompanyAutopsyView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.model.SharePurchase
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CompanyAutopsyKeeperTest {
    private val day = LocalDate.of(2025, 1, 2)
    private val told = AutopsyStory("A headline.", "A text.", "A question?")
    private val draft = PurchaseDraft(day, null, "", null)
    private val later = LocalDate.of(2025, 6, 2)
    private fun view(ticker: String = "NKE", story: AutopsyStory? = null, waiting: Boolean = false, on: LocalDate = day, days: List<LocalDate> = listOf(on)) =
        CompanyAutopsyView(ticker, ticker, SharePurchase(on), autopsy = null, story = story, storyWaiting = waiting, days = days)

    private var reads: suspend (String) -> CompanyAutopsyView = { view(it) }
    private var writes: suspend () -> CompanyAutopsyView = { view() }
    private var stories: suspend () -> Pair<AutopsyStory?, Boolean> = { told to false }
    private var asked = 0
    private val readOn = mutableListOf<LocalDate?>()
    private val replaced = mutableListOf<LocalDate?>()
    private val deleted = mutableListOf<LocalDate>()
    private val shown = mutableListOf<AutopsyPage?>()

    private fun keeper(scope: CoroutineScope) = CompanyAutopsyKeeper(
        scope,
        read = { symbol, on -> readOn += on; reads(symbol) },
        write = { _, _, replaces -> replaced += replaces; writes() },
        delete = { _, on -> deleted += on },
        askStory = { _, _ -> asked++; stories() },
        words = { "words" },
        onChange = { shown += it },
    )

    @Test fun thePageStandsBeforeItsText() = runTest {
        reads = { view(waiting = true) }
        val keeper = keeper(this)
        keeper.load("NKE")
        advanceUntilIdle()
        assertEquals(listOf(false, true, false), shown.map { it!!.isWriting })
        assertEquals(told, keeper.page?.view?.story)
        assertEquals(1, asked)
    }

    @Test fun aSlowTextIsLookedForAgainAndThenLeftOut() = runTest {
        var looked = 0
        reads = { looked++; view(waiting = true) }
        stories = { null to true }
        val keeper = keeper(this)
        keeper.load("NKE")
        advanceUntilIdle()
        assertEquals(5, looked)
        assertEquals(1, asked)
        assertNull(keeper.page?.view?.story)
        assertEquals(false, keeper.page?.isWriting)
        assertTrue(currentTime < 60_000)
    }

    @Test fun aLostAnswerIsFoundOnTheNextLook() = runTest {
        reads = { if (asked == 0) view(waiting = true) else view(story = told) }
        stories = { throw IOException() }
        val keeper = keeper(this)
        keeper.load("NKE")
        advanceUntilIdle()
        assertEquals(told, keeper.page?.view?.story)
    }

    @Test fun aTextOfAnotherPurchaseBringsItsOwnPage() = runTest {
        // Deleted on another phone while the text was written: the server answers with the newest purchase that is left.
        reads = { if (asked == 0) view(waiting = true, days = listOf(day, later)) else view(story = told, on = later) }
        stories = { null to true }
        val keeper = keeper(this)
        keeper.load("NKE", day)
        advanceUntilIdle()
        assertEquals(later to later, keeper.page?.day to keeper.page?.view?.purchase?.boughtOn)
        assertEquals(told, keeper.page?.view?.story)
        assertTrue(shown.none { it?.day == day && it?.view?.story != null })
    }

    @Test fun aFailedLoadKeepsWhatWasThere() = runTest {
        val keeper = keeper(this)
        keeper.load("NKE")
        advanceUntilIdle()
        reads = { throw IOException() }
        keeper.load("NKE")
        advanceUntilIdle()
        assertNotNull(keeper.page?.view)
        assertEquals(CompanyLoad.Failed to "words", keeper.page?.load to keeper.page?.error)
        keeper.load("AAPL")
        advanceUntilIdle()
        assertNull(keeper.page?.view)
    }

    @Test fun anAnswerForTheCompanyBeforeLandsNowhere() = runTest {
        reads = { symbol -> if (symbol == "NKE") delay(5_000); view(symbol) }
        val keeper = keeper(this)
        keeper.load("NKE")
        keeper.load("AAPL")
        advanceUntilIdle()
        assertEquals("AAPL", keeper.page?.view?.ticker)
        assertTrue(shown.none { it?.view?.ticker == "NKE" })
        keeper.load("NKE")
        keeper.clear()
        advanceUntilIdle()
        assertNull(keeper.page)
    }

    @Test fun savingAndDeleting() = runTest {
        val keeper = keeper(this)
        keeper.load("NKE")
        advanceUntilIdle()
        assertNull(keeper.save("NKE", draft, day))
        assertEquals(day, keeper.page?.view?.purchase?.boughtOn)
        writes = { throw IOException() }
        assertEquals("words", keeper.save("NKE", draft, day))
        assertNotNull(keeper.page?.view?.purchase)
        assertNull(keeper.remove("NKE", day))
        assertNull(keeper.page?.view?.purchase)
    }

    @Test fun eachDayIsReadOnItsOwn() = runTest {
        val both = listOf(day, later)
        reads = { view(on = readOn.last() ?: later, days = both) }
        val keeper = keeper(this)
        keeper.load("NKE")
        advanceUntilIdle()
        assertEquals(later, keeper.page?.day)
        keeper.load("NKE", day)
        // Until the other day is there, the page knows that it still holds this one.
        assertEquals(true to later, keeper.page?.isOtherDay to keeper.page?.view?.purchase?.boughtOn)
        advanceUntilIdle()
        assertEquals(false to day, keeper.page?.isOtherDay to keeper.page?.view?.purchase?.boughtOn)
        // Opened again: the day that was open.
        keeper.load("NKE")
        advanceUntilIdle()
        assertEquals(listOf(null, day, day), readOn)

        writes = { view(on = later, days = both) }
        assertNull(keeper.save("NKE", draft, null))
        assertEquals(listOf<LocalDate?>(null), replaced)
        // One is left: its page is read. After the last one the form stands there without asking the server.
        reads = { view(on = day) }
        assertNull(keeper.remove("NKE", later))
        assertEquals(null to day, readOn.last() to keeper.page?.day)
        val before = readOn.size
        assertNull(keeper.remove("NKE", day))
        assertEquals(listOf(later, day) to before, deleted.toList() to readOn.size)
        assertEquals(emptyList<LocalDate>(), keeper.page?.view?.days)
        assertNull(keeper.page?.view?.purchase)
    }

    @Test fun anotherDayThatDoesNotComeSaysSo() = runTest {
        reads = { view(on = later, days = listOf(day, later)) }
        val keeper = keeper(this)
        keeper.load("NKE")
        advanceUntilIdle()
        reads = { throw IOException() }
        keeper.load("NKE", day)
        advanceUntilIdle()
        assertEquals(CompanyLoad.Failed to day, keeper.page?.load to keeper.page?.day)
        assertTrue(keeper.page!!.isOtherDay)
    }
}
