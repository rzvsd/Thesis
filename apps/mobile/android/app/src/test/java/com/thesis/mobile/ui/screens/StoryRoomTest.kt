package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Test

class StoryRoomTest {
    private fun room(top: Int) =
        StoryRoom.of(400.dp, 800.dp, PaddingValues(top = top.dp, bottom = 20.dp), LayoutDirection.Ltr, 1f)

    @Test
    fun `the cross stays below the clock when the shell gives no top padding`() {
        val clear = room(top = 0).clearOf(44.dp)
        assertEquals(44.dp, clear.top)
        assertEquals(20.dp, clear.bottom)
    }

    @Test
    fun `padding that already clears the clock is kept as it is`() {
        assertEquals(60.dp, room(top = 60).clearOf(44.dp).top)
    }
}
