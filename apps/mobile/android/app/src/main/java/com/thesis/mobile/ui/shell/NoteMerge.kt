package com.thesis.mobile.ui.shell

import com.thesis.mobile.ui.copy.OfflineCopy

/*
 * Two phones changed one note. With the text both started from, only what is new comes together; without it, or when
 * the two changes touch the same words, the two texts stand one below the other. Every word either side wrote stays.
 */

/** What stands between the two texts of [joinNotes]. */
private const val NOTE_JOIN = "\n\n${OfflineCopy.NOTE_FROM_OTHER_PHONE}\n"

/** The person's [own] text with the one of their other phone below it. */
fun joinNotes(own: String, other: String): String = own.trimEnd() + NOTE_JOIN + other.trim()

/** [own] and [theirs] in one text; [base] is the text both were written over, null when that is not known. */
fun combineNotes(base: String?, own: String, theirs: String): String = when {
    theirs.trim() in own -> own
    own.isBlank() -> theirs
    else -> mergeNotes(base, own, theirs) ?: joinNotes(own, theirs)
}

/**
 * What an editor holding [draft] shows when its note, last seen as [stored], now reads [incoming]; null to leave it
 * alone. A draft nobody changed follows. One that is being typed in keeps every word, and gets the words it does not have
 * yet. [sent] are the texts this editor gave to be saved: one that comes back is no news.
 */
fun noteDraftAfter(draft: String, stored: String, incoming: String, sent: Collection<String> = emptyList()): String? {
    if (draft.trim() == incoming.trim()) return null // The server trims; the space just typed stays.
    val own = (sent + stored).map { it.trim() }
    if (incoming.trim() in own) return null
    if (draft.trim() == stored.trim()) return incoming
    if (incoming.isBlank()) return null
    // An own text that is still whole in what comes in is the one the other phone's words were put to.
    val base = own.filter { it.isNotEmpty() && it in incoming }.maxByOrNull { it.length } ?: stored
    return combineNotes(base, draft, incoming).takeIf { it.trim() != draft.trim() }
}

/**
 * Where a cursor that stood at [at] in [old] stands in [new]: after the same words, and never inside a word it was not
 * in before.
 */
fun cursorAfter(old: String, new: String, at: Int): Int {
    if (at <= old.commonPrefixWith(new).length) return at
    val behind = old.length - at
    if (behind <= old.commonSuffixWith(new).length) return new.length - behind
    val whole = new.indexOf(old)
    if (whole >= 0) return whole + at
    // Both sides of it changed: after the longest words in front of it that are still there.
    val before = old.substring(0, at)
    for (length in minOf(at, CURSOR_WORDS) downTo CURSOR_LETTERS) {
        val found = new.indexOf(before.takeLast(length))
        if (found >= 0) return found + length
    }
    return new.length
}

private const val CURSOR_WORDS = 60
private const val CURSOR_LETTERS = 4

/** The two changes to [base] put together; null when that is in doubt. */
private fun mergeNotes(base: String?, own: String, theirs: String): String? {
    val from = base?.trim().orEmpty()
    if (from.isEmpty()) return null
    return Added.to(from, theirs)?.over(own) ?: Added.to(from, own)?.over(theirs) ?: mergeLines(from, own, theirs)
}

/** A change that left [base] whole and only wrote [before] and [after] it. */
private class Added(private val base: String, private val before: String, private val after: String) {
    /** [text], the other change to [base], with these words added too; null when it is not clear that they still fit. */
    fun over(text: String): String? {
        val start = before.takeUnless { isIn(it, text) }.orEmpty()
        val end = after.takeUnless { isIn(it, text) }.orEmpty()
        val whole = base in text
        // Words on the line of the base only fit when that end of it is still there. Typing on or back in it is fine.
        val lastWord = base.takeLastWhile { !it.isWhitespace() }
        val upToLast = base.dropLast(lastWord.length)
        if (end.isNotEmpty() && !end.startsNewLine() && !whole && !base.startsWith(text.trim()) &&
            !(upToLast.isNotBlank() && text.startsWith(upToLast)) && !text.trimEnd().endsWith(lastWord)
        ) return null
        val firstWord = base.takeWhile { !it.isWhitespace() }
        val fromSecond = base.drop(firstWord.length)
        if (start.isNotEmpty() && !start.endsLine() && !whole && !base.endsWith(text.trim()) &&
            !(fromSecond.isNotBlank() && text.endsWith(fromSecond)) && !text.trimStart().startsWith(firstWord)
        ) return null
        val body = text.let { if (start.isEmpty()) it else it.trimStart() }.let { if (end.isEmpty()) it else it.trimEnd() }
        return spaced(spaced(start, body), end)
    }

    /** Both sides wrote [added]: it stays once. */
    private fun isIn(added: String, text: String): Boolean =
        added.isNotBlank() && count(text, added.trim()) > count(base, added.trim())

    private fun String.startsNewLine() = takeWhile { it.isWhitespace() }.contains('\n')
    private fun String.endsLine() = takeLastWhile { it.isWhitespace() }.contains('\n')

    companion object {
        /** Null when [text] is more than [base] with words before or after it, or went on inside one of its words. */
        fun to(base: String, text: String): Added? {
            val whole = text.trim()
            val at = when {
                whole.startsWith(base) -> 0
                whole.endsWith(base) -> whole.length - base.length
                else -> whole.indexOf(base).takeIf { it >= 0 && it == whole.lastIndexOf(base) } ?: return null
            }
            val before = whole.substring(0, at)
            val after = whole.substring(at + base.length)
            return if (cuts(before, base) || cuts(base, after)) null else Added(base, before, after)
        }
    }
}

/** Whether a word goes on from [left] into [right]. */
private fun cuts(left: String, right: String): Boolean =
    left.lastOrNull()?.isLetterOrDigit() == true && right.firstOrNull()?.isLetterOrDigit() == true

private fun spaced(left: String, right: String): String {
    val touch = left.isNotEmpty() && right.isNotEmpty() && !left.last().isWhitespace() && right.first().isLetterOrDigit()
    return if (touch) "$left $right" else left + right
}

/** How often [phrase] stands in [text] as whole words. */
private fun count(text: String, phrase: String): Int {
    var found = 0
    var at = text.indexOf(phrase)
    while (at >= 0) {
        val end = at + phrase.length
        if (!cuts(text.substring(0, at), phrase) && !cuts(phrase, text.substring(end))) found++
        at = text.indexOf(phrase, at + 1)
    }
    return found
}

/** The lines [from] until [to] of the base read [lines] now. */
private data class LineChange(val from: Int, val to: Int, val lines: List<String>)

/** Both changes when they are on separate lines, else null. */
private fun mergeLines(base: String, own: String, theirs: String): String? {
    val lines = base.lines().map { it.trimEnd() }
    val mine = changes(lines, own) ?: return null
    val others = changes(lines, theirs)?.filterNot { change ->
        val written = change.lines.filter { it.isNotBlank() }
        change in mine || (written.isNotEmpty() && written.all { count(own, it.trim()) > count(base, it.trim()) })
    } ?: return null
    if (mine.any { a -> others.any { b -> a.from < b.to && b.from < a.to } }) return null
    val merged = mutableListOf<String>()
    var next = 0
    // The sort is stable: at the same place the own lines come first.
    for (change in (mine + others).sortedWith(compareBy({ it.from }, { it.to }))) {
        merged += lines.subList(next, change.from)
        merged += change.lines
        next = change.to
    }
    merged += lines.subList(next, lines.size)
    return merged.joinToString("\n")
}

/** What [text] changed in the lines of [base], by their longest common part; null when it is too much to compare. */
private fun changes(base: List<String>, text: String): List<LineChange>? {
    val new = text.trim().lines().map { it.trimEnd() }
    if (base.size.toLong() * new.size > MAX_COMPARED) return null
    val common = Array(base.size + 1) { IntArray(new.size + 1) }
    for (i in base.indices.reversed()) for (j in new.indices.reversed()) {
        common[i][j] = if (base[i] == new[j]) common[i + 1][j + 1] + 1 else maxOf(common[i + 1][j], common[i][j + 1])
    }
    val found = mutableListOf<LineChange>()
    var i = 0
    var j = 0
    while (i < base.size || j < new.size) {
        val fromBase = i
        val fromNew = j
        while (i < base.size || j < new.size) {
            if (i < base.size && j < new.size && base[i] == new[j]) break
            if (j == new.size || (i < base.size && common[i + 1][j] >= common[i][j + 1])) i++ else j++
        }
        if (i > fromBase || j > fromNew) found += LineChange(fromBase, i, new.subList(fromNew, j))
        while (i < base.size && j < new.size && base[i] == new[j]) {
            i++
            j++
        }
    }
    return found
}

private const val MAX_COMPARED = 1_000_000L
