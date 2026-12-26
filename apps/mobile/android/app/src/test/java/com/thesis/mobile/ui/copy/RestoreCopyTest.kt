package com.thesis.mobile.ui.copy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RestoreCopyTest {

    @Test
    fun `every way a restore fails has its own words`() {
        val said = listOf(
            DeepDiveOfferCopy.restoreFailed(null, null),
            DeepDiveOfferCopy.restoreFailed(404, "purchase_not_found"),
            DeepDiveOfferCopy.restoreFailed(409, "purchase_moved_too_often"),
            DeepDiveOfferCopy.restoreFailed(409, "deep_dive_running"),
            DeepDiveOfferCopy.restoreFailed(422, "validation_failed"),
            DeepDiveOfferCopy.restoreFailed(429, "too_many_requests"),
            DeepDiveOfferCopy.restoreFailed(503, "sales_closed"),
            DeepDiveOfferCopy.restoreFailed(500, null),
        )
        assertEquals(said.size, said.toSet().size)
        assertEquals(AppMessages.NO_CONNECTION, said.first())
    }

    @Test
    fun `no sentence says that Thesis reads what a person wrote`() {
        assertTrue(Words.THESIS_WRITE.contains("does not check this text"))
        assertTrue(Words.THESIS_EXPLAINED.contains("numbers"))
        assertTrue("price lines never worked", AccountCopy.notificationFamilyHow("kill_switch")?.contains("price") == false)
    }
}
