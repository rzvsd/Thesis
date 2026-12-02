package com.thesis.mobile.ui

import org.junit.Assert.assertEquals
import org.junit.Test

/** Phone test D-02: the report bookmark shows the wanted state at once, from the list it is given. */
class FollowToggleTest {
    @Test
    fun followAddsAtTheEndOnce() {
        assertEquals(listOf("MSFT", "AAPL"), withFollow(listOf("MSFT"), "AAPL", on = true))
        assertEquals(listOf("MSFT", "aapl"), withFollow(listOf("MSFT", "aapl"), "AAPL", on = true))
    }

    @Test
    fun unfollowRemovesAnyCaseAndKeepsOrder() {
        assertEquals(listOf("MSFT", "KO"), withFollow(listOf("MSFT", "aapl", "KO"), "AAPL", on = false))
        assertEquals(listOf("MSFT"), withFollow(listOf("MSFT"), "AAPL", on = false))
    }

    @Test
    fun fourFastTapsEndWhereTheyStarted() {
        var list = listOf("AAPL")
        var following = true
        repeat(4) {
            following = !following
            list = withFollow(list, "AAPL", following)
        }
        assertEquals(true, following)
        assertEquals(listOf("AAPL"), list)
    }
}
