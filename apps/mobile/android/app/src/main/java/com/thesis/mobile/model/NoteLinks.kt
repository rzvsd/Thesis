package com.thesis.mobile.model

/*
 * One note about several companies: a note names the others in its own text, as "$TSLA", so the link travels with the
 * note to the server, another phone and the export. Nothing else is stored.
 */

/** "$TSLA" or "$BRK.B", in capitals; not an amount ("$5bn") and not part of a longer word. */
private val CompanyTag = Regex("""(?<![\w$])\$([A-Z]{1,5}(?:[.-][A-Z]{1,2})?)(?![\w$])""")

/** Money words that are also spelled like tickers: in a sentence ("sales in $M") they name no company. */
private val MoneyWords = setOf("K", "M", "B", "T", "MM", "BN", "EPS", "USD", "EUR")

/**
 * The companies [text] names, in the order it names them, without [own], the company the note is written on. Spelled as
 * the server spells them (BRK.B), so a link opens the company's own page and note.
 */
fun linkedCompanies(text: String, own: String?): List<String> {
    val ownKey = own?.let(::tickerKey)
    return text.lineSequence().flatMap { line ->
        val added = isTagLine(line)
        CompanyTag.findAll(line).map { it.groupValues[1] }.filter { added || it !in MoneyWords }
    }.map(::tickerKey).distinct().filter { it != ownKey }.toList()
}

/** Whether [line] holds company tags and nothing else: the line [withCompany] writes. */
private fun isTagLine(line: String): Boolean =
    line.isNotBlank() && line.contains('$') && CompanyTag.replace(line, "").isBlank()

/** [text] with [ticker] linked, on a last line of its own that all added companies share. */
fun withCompany(text: String, ticker: String): String {
    val symbol = tickerKey(ticker)
    if (linkedCompanies(text, null).any { it == symbol }) return text
    val kept = text.trimEnd()
    return when {
        kept.isEmpty() -> "$$symbol"
        isTagLine(kept.substringAfterLast('\n')) -> "$kept $$symbol"
        else -> "$kept\n\n$$symbol"
    }
}

/** [text] without the link to [ticker]: gone from the line of tags; in a sentence the word stays, without its "$". */
fun withoutCompany(text: String, ticker: String): String {
    val key = tickerKey(ticker)
    return text.split('\n').mapNotNull { line ->
        val tagLine = isTagLine(line)
        val changed = CompanyTag.replace(line) { tag ->
            when {
                tickerKey(tag.groupValues[1]) != key -> tag.value
                tagLine -> ""
                else -> tag.groupValues[1]
            }
        }
        when {
            changed == line -> line
            tagLine -> changed.trim().replace(Regex(" {2,}"), " ").ifEmpty { null }
            else -> changed
        }
    }.joinToString("\n").trimEnd()
}

/** The words of a note without its last line of tags, for places that show those companies beside it. */
fun noteWords(text: String): String {
    val kept = text.trim()
    if (!isTagLine(kept.substringAfterLast('\n'))) return kept
    return kept.substringBeforeLast('\n', "").trimEnd().ifEmpty { kept }
}

/** The notes written on other companies that name [ticker], in the order of [notes]. */
fun notesNaming(notes: List<NoteTrailEntry>, ticker: String): List<NoteTrailEntry> {
    val key = tickerKey(ticker)
    return notes.filter { note ->
        !note.ticker.isNullOrBlank() && tickerKey(note.ticker) != key &&
            linkedCompanies(note.text, note.ticker).any { it == key }
    }
}

/** Every company with a note: the ones written on, and the ones those notes name. */
fun notedCompanies(notes: List<NoteTrailEntry>): Set<String> = notes.filter { it.text.isNotBlank() }
    .flatMap { listOfNotNull(it.ticker?.trim()?.uppercase()?.ifBlank { null }) + linkedCompanies(it.text, it.ticker) }
    .toSet()
