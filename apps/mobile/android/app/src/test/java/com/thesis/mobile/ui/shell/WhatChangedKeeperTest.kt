package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.model.WhatChangedView
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class WhatChangedKeeperTest {
    private var clock = 1_000_000L
    private var reads = 0
    private var prices = 0
    private var googleDown = false
    private var product: DeepDiveProduct? = DeepDiveProduct.QuarterUpdate
    private lateinit var keeper: WhatChangedKeeper

    private fun view() = WhatChangedView("ZED", "Zed", "2026-Q2", "r-1", null, true, "2026-Q3", null, null, emptyList(), product, true)

    private fun keeperIn(scope: CoroutineScope) = WhatChangedKeeper(
        scope,
        read = { reads++; view() },
        readPrice = { prices++; if (googleDown) throw IOException() else "€4.99" },
        onChange = {},
        now = { clock },
    ).also { keeper = it }

    private fun load(vararg reports: String) = runBlocking {
        if (!::keeper.isInitialized) keeperIn(this)
        keeper.load("ZED", reports.toSet())
        keeper.load("ZED", reports.toSet())
    }

    @Test fun withoutADeepDiveNothingIsAsked() {
        load()
        assertEquals(0, reads)
    }

    @Test fun thePriceComesFromGoogleOnlyWhenTheUpdateIsSold() {
        load("r-1")
        assertEquals("€4.99", keeper.of("ZED")?.price)
        assertEquals(listOf(1, 1), listOf(reads, prices))
    }

    @Test fun aFreeUpdateNeverAsksGoogle() {
        product = null
        load("r-1")
        assertEquals(0, prices)
        assertNull(keeper.of("ZED")?.price)
    }

    @Test fun withoutGoogleTheRestStillShows() {
        googleDown = true
        load("r-1")
        assertEquals("2026-Q3", keeper.of("ZED")?.after)
        assertNull(keeper.of("ZED")?.price)
    }

    @Test fun aNewDeepDiveMakesTheAnswerOld() = runBlocking {
        val k = keeperIn(this)
        suspend fun ask(vararg reports: String) {
            k.load("ZED", reports.toSet())
            repeat(5) { kotlinx.coroutines.yield() }
        }
        ask("r-1")
        ask("r-1")
        assertEquals(1, reads)
        ask("r-1", "r-2")
        assertEquals(2, reads)
        clock += 6 * 60 * 1000L
        ask("r-1", "r-2")
        assertEquals(3, reads)
    }
}
