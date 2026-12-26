package com.thesis.mobile.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.Missing
import com.thesis.mobile.ui.theme.Kit
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType
import kotlin.math.max
import kotlin.math.min

/*
 * How wide the columns of a [CompareTable] are: what its text needs, and the densities it tries.
 */

/**
 * What the table's text needs, in px and without cell padding: the label column's longest line ([labelWide]) and
 * longest word ([labelWord]), each row label's line ([labelLines], row order, the label header not included); per
 * value column (the delta column last) its widest figure ([valueWide]) and its header's longest line
 * ([headerLine]), the narrowest it wraps to in a fitting table ([headerWrap]: a period never
 * breaks, "FY Sep-25" is one unit, though a status in its place, "No report yet", may; the filing line and the delta
 * header break between words; each onto at most two lines)
 * and its longest word ([headerWord], the last resort of a table that scrolls anyway, so its first column stays whole
 * in view at 2.0x on 360 dp). From [rememberCompareTableNeeds] (or [compareTableNeeds] with any measure, in tests).
 */
@Immutable
class CompareTableNeeds(
    val labelWide: Int,
    val labelWord: Int,
    val valueWide: List<Int>,
    val headerLine: List<Int>,
    val headerWrap: List<Int>,
    val headerWord: List<Int>,
    val labelLines: List<Int> = emptyList(),
    /** [valueWide] with the words for a missing value on a line each ("Not", "available", "yet"): the last try before scrolling. */
    val valueWord: List<Int> = valueWide,
) {
    /** The needs once missing words take a line each; null when that makes no column narrower. */
    internal fun stacked(): CompareTableNeeds? {
        if (valueWord == valueWide) return null
        val wrap = headerWrap.mapIndexed { c, w -> if (valueWord[c] < valueWide[c]) headerWord[c] else w }
        return CompareTableNeeds(labelWide, labelWord, valueWord, headerLine, wrap, headerWord, labelLines)
    }
}

/**
 * The needs of [model] with [sortedColumn] marked, measured by [measure] (a text's width on one line per explicit
 * line break, in px, in a style). The styles are the ones the table draws with.
 */
fun compareTableNeeds(
    model: CompareTableModel,
    sortedColumn: Int?,
    measure: (String, TextStyle) -> Int,
): CompareTableNeeds {
    fun words(text: String, style: TextStyle) =
        text.split(' ', '\n').filter { it.isNotEmpty() }.maxOfOrNull { measure(it, style) } ?: 0
    // The narrowest width that holds each explicit line of [text] on at most two lines, broken between words. With
    // [periods], a line holding a figure ("FY Sep-25", "Q3 2025") is a period and stays whole; a status in its place
    // ("No report yet") may break.
    fun twoLines(text: String, style: TextStyle, periods: Boolean = false) = text.split('\n').maxOf { line ->
        val w = line.split(' ').filter { it.isNotEmpty() }
        if (w.size < 2 || (periods && line.any { it.isDigit() })) {
            if (line.isBlank()) 0 else measure(line.trim(), style)
        } else {
            // A filing line ("10-K · 31 Oct 2025") breaks at its separator, which then goes ("10-K" over "31 Oct 2025"),
            // so the date stays whole.
            val seps = (1 until w.size).filter { w[it - 1] == "·" }
            if (seps.isNotEmpty()) {
                seps.minOf { i ->
                    max(measure(w.subList(0, i - 1).joinToString(" "), style), measure(w.subList(i, w.size).joinToString(" "), style))
                }
            } else {
                (1 until w.size).minOf { i ->
                    max(measure(w.subList(0, i).joinToString(" "), style), measure(w.subList(i, w.size).joinToString(" "), style))
                }
            }
        }
    }
    val rowLabels = model.rows.map { model.labelShown(it) to labelStyleOf(it) }
    val labels = listOf(model.labelHeader to ThesisType.tableHead) + rowLabels
    val n = model.valueColumnCount
    // Each header text with whether it may wrap (filing lines and the delta header do; a period line only when it
    // holds no figure).
    val headers = List(n) { c ->
        if (c < model.columns.size) {
            val col = model.columns[c]
            listOfNotNull(
                Triple(headerText(col.period, sortedColumn == c), ThesisType.tableHead, false),
                col.filing?.let { Triple(it, ThesisType.tick, true) },
                col.action?.let { Triple(it, ThesisType.tableHead, true) },
            )
        } else {
            listOf(Triple(model.deltaHeader.orEmpty(), ThesisType.tableHead, true))
        }
    }
    return CompareTableNeeds(
        labelWide = labels.maxOf { (t, s) -> if (t.isEmpty()) 0 else measure(t, s) },
        labelWord = labels.maxOf { (t, s) -> words(t, s) },
        valueWide = List(n) { c ->
            // A word for a missing value takes two lines ("Not" over "reported"), so it never widens a column of figures.
            model.rows.maxOfOrNull { r ->
                val text = cellText(model, r, c)
                if (text in MissingWords) twoLines(text, ThesisType.tableNum) else measure(text, ThesisType.tableNum)
            } ?: 0
        },
        headerLine = headers.map { h -> h.maxOf { (t, s, _) -> if (t.isEmpty()) 0 else measure(t, s) } },
        headerWrap = headers.map { h ->
            h.maxOf { (t, s, wraps) -> if (t.isEmpty()) 0 else if (wraps) twoLines(t, s) else twoLines(t, s, periods = true) }
        },
        headerWord = headers.map { h -> h.maxOf { (t, s, _) -> words(t, s) } },
        labelLines = rowLabels.map { (t, s) -> if (t.isEmpty()) 0 else measure(t, s) },
        valueWord = List(n) { c ->
            model.rows.maxOfOrNull { r ->
                val text = cellText(model, r, c)
                if (text in MissingWords) words(text, ThesisType.tableNum) else measure(text, ThesisType.tableNum)
            } ?: 0
        },
    )
}

/** [compareTableNeeds] measured with this composition's text measurer (density, font scale, fonts). */
@Composable
fun rememberCompareTableNeeds(model: CompareTableModel, sortedColumn: Int? = null): CompareTableNeeds {
    val measurer = rememberTextMeasurer()
    return remember(model, sortedColumn, measurer) {
        compareTableNeeds(model, sortedColumn) { text, style ->
            measurer.measure(AnnotatedString(text), style, softWrap = false).size.width
        }
    }
}

/** One density the table tries: cell [padding] per side, value column [columnMin], headers may [wrapHeaders]. */
@Immutable
data class CompareTableDensity(val padding: Int, val columnMin: Int, val wrapHeaders: Boolean)

/**
 * The widths the table takes (px): [padding] per cell side, the pinned [labelWidth], one width per value column
 * ([columnWidths], delta last). [scrolls] when even the compact density does not fit; [hidden] are the value columns
 * whose figures end past the panel's edge until the table is swiped.
 */
@Immutable
class CompareTableFit(
    val padding: Int,
    val labelWidth: Int,
    val columnWidths: List<Int>,
    val scrolls: Boolean,
    val hidden: List<Int>,
) {
    val width: Int get() = labelWidth + columnWidths.sum()
}

/**
 * Fits [needs] into [maxWidth] px (null: unbounded, natural widths). [densities] go from comfortable to compact. The
 * first density that keeps every column in view with nothing wrapped wins (only densities with one-line headers are
 * tried for that); else the first that keeps every column in view with labels wrapping between words (down to their
 * longest word) and headers too where the density allows: of one-line headers and wrapped ones, the shape with fewer
 * taller rows (each wrapped label is one, the header row one more when its headers wrap), one-line headers on a tie.
 * Then a column with no figures at all may narrow to its header's longest word (two header lines more), at any
 * density that wraps headers, when that grows strictly fewer taller rows than the shape found.
 * The spare width is spread over the value columns.
 * [columnFloor] keeps every value column at least that wide (48 dp when its header is a sort button). When none
 * fits, the [scrollDensity] is used with the label column capped at [labelMaxFraction] of the width (never under its
 * longest word, always leaving the first value column in view).
 */
fun fitCompareTable(
    needs: CompareTableNeeds,
    maxWidth: Int?,
    densities: List<CompareTableDensity>,
    scrollDensity: CompareTableDensity,
    columnFloor: Int = 0,
    labelMaxFraction: Float = LABEL_MAX_FRACTION,
): CompareTableFit {
    fun columns(d: CompareTableDensity, room: Int?): List<Int> = needs.valueWide.indices.map { c ->
        val pad = d.padding * 2
        val line = needs.headerLine[c] + pad
        val header = when {
            !d.wrapHeaders -> line
            // Wrapping between words, never narrower than the figures under it.
            room == null -> max(needs.headerWrap[c], needs.valueWide[c]) + pad
            line <= room -> line
            else -> max(room, max(needs.headerWord[c], needs.valueWide[c]) + pad)
        }
        maxOf(d.columnMin, columnFloor, needs.valueWide[c] + pad, header)
    }
    if (maxWidth == null) {
        val d = densities.first()
        return CompareTableFit(d.padding, needs.labelWide + d.padding * 2, columns(d, null), scrolls = false, hidden = emptyList())
    }
    // First a density at which nothing wraps (comfortable padding, one-line labels and headers), then the first at
    // which labels wrap between words and headers may wrap: a wrapped label costs a taller row, so it comes second.
    for (d in densities.filter { !it.wrapHeaders }) {
        val pad = d.padding * 2
        val cols = columns(d, null)
        val room = maxWidth - cols.sum()
        if (room >= needs.labelWide + pad) return spread(d.padding, needs.labelWide + pad, cols, room)
    }
    // Taller rows of a shape: each label that wraps beside [cols], plus [headerCost] header lines.
    fun tallerRows(d: CompareTableDensity, cols: List<Int>, headerCost: Int): Int {
        val pad = d.padding * 2
        val label = min(needs.labelWide + pad, maxWidth - cols.sum())
        return headerCost + needs.labelLines.count { it + pad > label }
    }
    fun fits(d: CompareTableDensity, cols: List<Int>) = maxWidth - cols.sum() >= needs.labelWord + d.padding * 2
    var chosen: Triple<CompareTableDensity, List<Int>, Int>? = null
    for (d in densities) {
        // Headers on one line, or wrapped (when the density allows): whichever grows fewer rows. A header that wraps
        // gives its width to the labels, so fewer of them wrap ("No report yet" over a column with no figures).
        val oneLine = columns(d.copy(wrapHeaders = false), null)
        val shapes = listOfNotNull(oneLine to 0, if (d.wrapHeaders) columns(d, null).takeIf { it != oneLine }?.let { it to 1 } else null)
        val best = shapes
            .filter { (cols, _) -> fits(d, cols) }
            .map { (cols, headerCost) -> Triple(d, cols, tallerRows(d, cols, headerCost)) }
            .minByOrNull { it.third } ?: continue
        chosen = best
        break
    }
    // Then a column with no figures at all ("No report yet" over blank cells) may go down to its header's longest
    // word, never under the column floor: its header grows a line ("No" over "report" over "yet"), two in all over
    // one-line headers, and the labels take the width it gives up. Taken only when that grows strictly fewer rows
    // than the shape above (the most comfortable density on a tie), so it never trades a looser padding for more
    // wrapped labels.
    val bare = densities.filter { it.wrapHeaders }.mapNotNull { d ->
        val wrapped = columns(d, null)
        val cols = wrapped.mapIndexed { c, w ->
            if (needs.valueWide[c] == 0) maxOf(d.columnMin, columnFloor, needs.headerWord[c] + d.padding * 2).coerceAtMost(w) else w
        }
        if (cols == wrapped || !fits(d, cols)) null else Triple(d, cols, tallerRows(d, cols, 2))
    }.minByOrNull { it.third }
    val pick = if (bare != null && (chosen == null || bare.third < chosen.third)) bare else chosen
    if (pick != null) {
        val (d, cols, _) = pick
        val room = maxWidth - cols.sum()
        return spread(d.padding, min(needs.labelWide + d.padding * 2, room), cols, room)
    }
    needs.stacked()?.let { fitCompareTable(it, maxWidth, densities, scrollDensity, columnFloor, labelMaxFraction) }
        ?.takeIf { !it.scrolls }?.let { return it }
    val d = scrollDensity
    val pad = d.padding * 2
    // The first value column's figures always stay in view beside the labels.
    val firstColumn = max(columnFloor, (needs.valueWide.firstOrNull() ?: 0) + pad)
    val labelW = (needs.labelWide + pad)
        .coerceAtMost((maxWidth * labelMaxFraction).toInt())
        .coerceAtLeast(needs.labelWord + pad)
        .coerceAtMost((maxWidth - firstColumn).coerceAtLeast(0))
    val cols = columns(d, maxWidth - labelW)
    val hidden = mutableListOf<Int>()
    var x = labelW
    cols.forEachIndexed { c, w ->
        x += w
        // Figures are end-aligned: a column is in view while its text is, even if its end padding is not.
        if (x - d.padding > maxWidth) hidden += c
    }
    return CompareTableFit(d.padding, labelW, cols, scrolls = labelW + cols.sum() > maxWidth, hidden = hidden)
}

/** A fit with the [room] beside the value columns: [label] to the labels, the rest spread over the value columns. */
private fun spread(padding: Int, label: Int, cols: List<Int>, room: Int): CompareTableFit {
    val spare = room - label
    val n = cols.size
    val widths = cols.mapIndexed { i, w -> w + spare / n + if (i == n - 1) spare % n else 0 }
    return CompareTableFit(padding, label, widths, scrolls = false, hidden = emptyList())
}

/** The kit's densities in px: comfortable, content-sized, compact (8 dp) and tight (6 dp). */
fun Density.compareTableDensities(): List<CompareTableDensity> {
    val comfortable = Kit.tableCellPaddingH.roundToPx()
    return listOf(
        CompareTableDensity(comfortable, Kit.tableColumnMin.roundToPx(), wrapHeaders = false),
        CompareTableDensity(comfortable, 0, wrapHeaders = false),
        CompareTableDensity(Kit.tableCellPaddingCompactH.roundToPx(), 0, wrapHeaders = true),
        CompareTableDensity(Kit.tableCellPaddingTightH.roundToPx(), 0, wrapHeaders = true),
    )
}

/** The density a table that cannot fit scrolls at: compact (8 dp), so more columns show before the swipe. */
fun Density.compareTableScrollDensity(): CompareTableDensity =
    CompareTableDensity(Kit.tableCellPaddingCompactH.roundToPx(), 0, wrapHeaders = true)

/** [fitCompareTable] with the kit's densities; [sortable] headers keep every column at 48 dp. */
fun Density.fitCompareTable(needs: CompareTableNeeds, maxWidth: Int?, sortable: Boolean = false): CompareTableFit =
    fitCompareTable(
        needs = needs,
        maxWidth = maxWidth,
        densities = compareTableDensities(),
        scrollDensity = compareTableScrollDensity(),
        columnFloor = if (sortable) ThesisSpace.touchMin.roundToPx() else 0,
    )

private const val LABEL_MAX_FRACTION = 0.42f

internal fun labelStyleOf(row: CompareRow): TextStyle = if (row.median) ThesisType.label else ThesisType.bodySmall

internal fun headerText(period: String, sorted: Boolean): String = if (sorted) "$period ↓" else period

internal fun cellText(model: CompareTableModel, row: CompareRow, c: Int): String =
    if (c < model.columns.size) row.values[c] else row.delta ?: model.missingDelta

/** The words for a missing value: the only cell texts that may wrap. */
internal val MissingWords = Missing.entries.map(Fmt::missing).toSet()
