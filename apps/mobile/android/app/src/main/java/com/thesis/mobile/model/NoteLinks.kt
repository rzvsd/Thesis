package com.thesis.mobile.model

/*
 * One note about several companies: a note names the others in its own text, as "$TSLA", so the link travels with the
 * note to the server, another phone and the export. Nothing else is stored.
 */

/** "$TSLA" or "$BRK.B", in capitals; not an amount ("$5bn") and not part of a longer word. */
private val CompanyTag = Regex("""(?<![\w$])\$([A-Z]{1,5}(?:[.-][A-Z]{1,2})?)(?![\w$])""")

/** The companies [text] names, in the order it names them, without [own], the company the note is written on. */
fun linkedCompanies(text: String, own: String?): List<String> {
    val ownKey = own?.let(::tickerKey)
    return CompanyTag.findAll(text)
        .map { it.groupValues[1] }
        .distinctBy(::tickerKey)
        .filter { tickerKey(it) != ownKey }
        .toList()
}

/** Whether [line] holds company tags and nothing else: the line [withCompany] writes. */
private fun isTagLine(line: String): Boolean =
    line.isNotBlank() && line.contains('$') && CompanyTag.replace(line, "").isBlank()

/** [text] with [ticker] linked, on a last line of its own that all added companies share. */
fun withCompany(text: String, ticker: String): String {
    val symbol = ticker.trim().uppercase()
    if (linkedCompanies(text, null).any { tickerKey(it) == tickerKey(symbol) }) return text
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
            linkedCompanies(note.text, note.ticker).any { tickerKey(it) == key }
    }
}

/** Every company with a note: the ones written on, and the ones those notes name. */
fun notedCompanies(notes: List<NoteTrailEntry>): Set<String> = notes.filter { it.text.isNotBlank() }
    .flatMap { listOfNotNull(it.ticker?.trim()?.uppercase()?.ifBlank { null }) + linkedCompanies(it.text, it.ticker) }
    .toSet()
