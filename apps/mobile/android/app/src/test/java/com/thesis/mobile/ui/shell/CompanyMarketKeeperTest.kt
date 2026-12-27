package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.BeforeYouBuyView
import com.thesis.mobile.model.CompanyInsidersView
import com.thesis.mobile.model.CompanyPricesView
import com.thesis.mobile.model.MonthPriceView
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class CompanyMarketKeeperTest {
    private var clock = 1_000_000L
    private val answers = ArrayDeque<() -> CompanyInsidersView>()
    private var priceAnswer: () -> CompanyPricesView? = { null }
    private var beforeBuyAnswer: () -> BeforeYouBuyView? = { null }
    private val shown = mutableListOf<Pair<Int, Boolean>?>()
    private var calls = 0

    private fun insiders(sold: Int, reading: Boolean = false) =
        CompanyInsidersView("ZED", true, 0, sold, emptyList(), secUnavailable = false, reading = reading)

    private lateinit var keeper: CompanyMarketKeeper

    private fun run(vararg given: () -> CompanyInsidersView) = runBlocking { loadIn(this, *given) }

    private fun loadIn(scope: CoroutineScope, vararg given: () -> CompanyInsidersView) {
        answers += given
        keeper = CompanyMarketKeeper(
            scope,
            readPrices = { priceAnswer() },
            readBeforeBuy = { beforeBuyAnswer() },
            readInsiders = { calls++; answers.removeFirst()() },
            onChange = { s -> shown += keeper.insiders(s)?.let { it.soldTimes to it.reading } },
            now = { clock },
        )
        keeper.load("ZED")
        keeper.load("ZED")
    }

    @Test fun asksAgainWhileTheServerReads() {
        run({ insiders(4, reading = true) }, { insiders(9) })
        assertEquals(2, calls)
        assertEquals(9 to false, shown.last())
    }

    @Test fun aPartOfTheCountGoesAwayWhenTheRestFails() {
        priceAnswer = { CompanyPricesView("ZED", listOf(MonthPriceView(LocalDate.of(2026, 11, 27), 2.0))) }
        run({ insiders(4, reading = true) }, { throw IOException() })
        assertNull(keeper.insiders("ZED"))
        assertNotNull(keeper.prices("ZED"))
    }

    @Test fun pricesThatFailLeaveTheTradesAlone() {
        priceAnswer = { throw IOException() }
        run({ insiders(1) })
        assertNull(keeper.prices("ZED"))
        assertEquals(1, keeper.insiders("ZED")?.soldTimes)
    }

    @Test fun beforeYouBuyThatFailsIsAskedAgainAtTheNextOpening() = runBlocking {
        beforeBuyAnswer = { throw IOException() }
        loadIn(this, { insiders(1) }, { insiders(1) })
        coroutineContext[kotlinx.coroutines.Job]!!.children.forEach { it.join() }
        assertNull(keeper.beforeBuy("ZED"))
        beforeBuyAnswer = { BeforeYouBuyView("ZED", "Zed", 2026, null, 1, 0, null, null, emptyList()) }
        keeper.load("ZED")
        coroutineContext[kotlinx.coroutines.Job]!!.children.forEach { it.join() }
        assertEquals(1, keeper.beforeBuy("ZED")?.failed)
        assertEquals(1, keeper.insiders("ZED")?.soldTimes)
    }

    @Test fun readsAgainOnlyAfterFiveMinutesAndKeepsTheOldCountMeanwhile() = runBlocking {
        loadIn(this, { insiders(1) }, { insiders(0, reading = true) }, { insiders(2) })
        coroutineContext[kotlinx.coroutines.Job]!!.children.forEach { it.join() }
        keeper.load("ZED")
        assertEquals(1, calls)
        clock += 6 * 60_000
        shown.clear()
        keeper.load("ZED")
        coroutineContext[kotlinx.coroutines.Job]!!.children.forEach { it.join() }
        assertEquals(3, calls)
        assertEquals(listOf<Pair<Int, Boolean>?>(2 to false), shown.distinct().filter { it != 1 to false })
    }
}
