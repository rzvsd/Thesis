package com.thesis.mobile.ui.shell

import com.thesis.mobile.ui.MessageAction
import com.thesis.mobile.ui.UiState
import com.thesis.mobile.ui.copy.OfflineCopy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** `UiState.activeMessageAction`: a snackbar action rides only on the message it was published with. */
class MessageActionTest {

    private val open = MessageAction.OpenReport("Deep Dive ready.", reportId = "rep_1", ticker = "AAPL")

    @Test
    fun actionShowsWithItsOwnMessage() {
        val state = UiState(message = "Deep Dive ready.", messageAction = open)
        assertEquals(open, state.activeMessageAction)
        assertEquals("Open", state.activeMessageAction?.label)
    }

    @Test
    fun laterMessageDoesNotInheritTheAction() {
        val state = UiState(message = "Watchlist updated.", messageAction = open)
        assertNull(state.activeMessageAction)
        assertNull(UiState(message = null, messageAction = open).activeMessageAction)
    }

    /** R-7: the offer of the earlier code stands for a while, and a company may be added meanwhile. */
    @Test
    fun theEarlierCodeIsUsedAtOnceOnlyWhileThePhoneIsEmpty() {
        val offer = MessageAction.UseEarlierCode()
        val empty = UiState(watchlistLoaded = true, reportHistoryLoaded = true)
        assertNull(offer.warningFor(empty))
        listOf(empty.copy(watchlist = listOf("AAPL")), empty.copy(unsentNotes = mapOf("r1" to "Why")), empty.copy(watchlistLoaded = false)).forEach {
            val warning = offer.warningFor(it)!!
            assertEquals(OfflineCopy.EARLIER_CODE_NOT_EMPTY, warning.message)
            assertNull("the person was told", warning.warningFor(it))
        }
    }
}
