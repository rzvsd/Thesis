// design-lint self-test fixture: every string literal in ui/copy is user-facing copy.
package com.thesis.mobile.ui.copy

object FixtureCopy {
    const val ok = "2 of your companies need a review"
    const val rating = "Rated a buy by the model" // LINT: copy-banned-word
    const val dash = "Margins — held" // LINT: copy-em-dash
    const val bang = "Saved!" // LINT: copy-exclamation
    const val oldTab = "Your names" // LINT: copy-old-word
    const val oldScore = "Monitor score 40, Kill switch on" // LINT: copy-old-word copy-old-word
    const val oldLevel = "Contained" // LINT: copy-old-word
    const val newWords = "The name of the company, contained in its yearly report"
    const val neq = "a != b is code, not copy"
    val template = "Hi $name, ${if (!seen) "new" else "seen"} items"
    const val raw = """Bullish""" // LINT: copy-banned-word
    const val allowed = "This one hold is allowlisted"
}
