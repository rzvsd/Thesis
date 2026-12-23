package com.thesis.mobile.ui.theme

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * On Android a measured text keeps the style it was last drawn with. After an outline (a halo), a `drawText` that does
 * not say `drawStyle = Fill` draws the outline again, in its own colour: on the phone the names over the hills were
 * blobs (2026-12-23). The pictures made on a computer do not show it, so the source is checked instead.
 */
class TextDrawStyleTest {

    @Test
    fun aFileThatOutlinesTextSaysTheStyleOfEveryText() {
        val ui = generateSequence(File("").absoluteFile) { it.parentFile }
            .map { File(it, "app/src/main/java/com/thesis/mobile/ui") }.first { it.isDirectory }
        val outlining = ui.walkTopDown().filter { it.extension == "kt" }
            .associate { it.name to textCalls(it.readText()) }
            .filterValues { calls -> calls.any { "drawStyle = " in it && "drawStyle = Fill" !in it } }
        assertTrue("Nothing outlines text any more: this test can go", outlining.isNotEmpty())
        assertEquals(emptyMap<String, List<String>>(), outlining.mapValues { (_, calls) -> calls.filter { "drawStyle = " !in it } }.filterValues { it.isNotEmpty() })
    }

    /** Every `drawText(...)` with its arguments. */
    private fun textCalls(source: String): List<String> = Regex("""\bdrawText\(""").findAll(source).map { call ->
        var open = 0
        val end = (call.range.last until source.length).first { i ->
            if (source[i] == '(') open++ else if (source[i] == ')') open--
            open == 0
        }
        source.substring(call.range.first, end + 1)
    }.toList()
}
