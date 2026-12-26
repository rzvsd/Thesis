package com.thesis.mobile.model

import org.junit.Assert.assertEquals
import org.junit.Test

class NoteLinksTest {
    private fun note(id: String, ticker: String?, text: String) = NoteTrailEntry(id, ticker, text, "2026-12-01T00:00:00Z", null, null)

    @Test
    fun `a dollar sign and a ticker name a company`() {
        assertEquals(listOf("TSLA", "BRK.B"), linkedCompanies("Cheaper than \$TSLA, safer than \$BRK.B. \$TSLA again.", "AAPL"))
        assertEquals("its own company is not another one", emptyList<String>(), linkedCompanies("I like \$BRK-B", "BRK.B"))
        assertEquals(emptyList<String>(), linkedCompanies("Pays \$5bn, US\$USD, \$tsla, \$TOOLONGX, \$TSLAx, a \$ sign", "AAPL"))
        assertEquals("spelled as the server does", listOf("BRK.B"), linkedCompanies("See \$BRK-B", "AAPL"))
        assertEquals("money, not Macy's", emptyList<String>(), linkedCompanies("Sales in \$M, \$EPS up", "AAPL"))
        assertEquals("added by the person", listOf("M"), linkedCompanies(withCompany("Shops", "M"), "AAPL"))
        assertEquals("the end of a sentence", listOf("TSLA"), linkedCompanies("Compare with \$TSLA.", "AAPL"))
    }

    @Test
    fun `added companies share the last line`() {
        val one = withCompany("Strong brand.\n", "tsla")
        assertEquals("Strong brand.\n\n\$TSLA", one)
        assertEquals("Strong brand.\n\n\$TSLA \$BRK.B", withCompany(one, "BRK.B"))
        assertEquals("named once", one, withCompany(one, "TSLA"))
        assertEquals("Beats \$TSLA", withCompany("Beats \$TSLA", "TSLA"))
    }

    @Test
    fun `taking a company out keeps the words`() {
        val two = "Strong brand.\n\n\$TSLA \$BRK.B"
        assertEquals("Strong brand.\n\n\$BRK.B", withoutCompany(two, "TSLA"))
        assertEquals("Strong brand.", withoutCompany(withoutCompany(two, "TSLA"), "BRK-B"))
        assertEquals("Beats TSLA on margin", withoutCompany("Beats \$TSLA on margin", "TSLA"))
        assertEquals(two, withoutCompany(two, "KO"))
    }

    @Test
    fun `the words are shown without the line of companies`() {
        assertEquals("Strong brand.", noteWords("Strong brand.\n\n\$TSLA \$KO"))
        assertEquals("Beats \$TSLA on margin", noteWords("Beats \$TSLA on margin"))
        assertEquals("nothing else to show", "\$TSLA", noteWords("\$TSLA"))
    }

    @Test
    fun `a note stands on every company it names`() {
        val notes = listOf(note("company:AAPL", "AAPL", "Both \$TSLA"), note("r1", "TSLA", "Own \$TSLA"), note("r2", null, "\$TSLA"), note("r3", "KO", " "))
        assertEquals(listOf("company:AAPL"), notesNaming(notes, "tsla").map { it.reportId })
        assertEquals(emptyList<NoteTrailEntry>(), notesNaming(notes, "AAPL"))
        assertEquals(setOf("AAPL", "TSLA"), notedCompanies(notes))
    }
}
