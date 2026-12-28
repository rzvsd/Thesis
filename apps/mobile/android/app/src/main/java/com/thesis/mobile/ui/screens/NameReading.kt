package com.thesis.mobile.ui.screens

import com.thesis.mobile.model.SnapshotPoint
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.ui.copy.NamesCopy
import com.thesis.mobile.ui.copy.Words
import com.thesis.mobile.ui.format.Fmt

/*
 * What the list and the company page read from the server's stored thesis reading: whether there is one, and its
 * reason in the app's words.
 */

/**
 * False for the placeholder the server stores for a followed company it could not score (no Deep Dive, or one it
 * cannot read): state "unresolved", score 0, no report behind it. It must not read as a thesis score of 0.
 */
internal fun ThesisMonitorSnapshotView.isReading(): Boolean = isReading(state, reportId, score)

/** The same for a reading kept from an earlier visit: a first real score is no jump up from 0. */
internal fun SnapshotPoint.isReading(): Boolean = isReading(state, reportId, score)

private fun isReading(state: String, reportId: String?, score: Double): Boolean =
    !state.trim().equals("unresolved", ignoreCase = true) || (!reportId.isNullOrBlank() && score > 0.0)

/**
 * The reason stored with a reading, in the app's words: the server's fixed sentences speak of "evidence" and "kill
 * switches". A sentence of its own about the company passes as it is; null for none,
 * and for a sentence that only says the check has no answer (owner, D29).
 */
internal fun plainReason(raw: String?): String? {
    val text = raw?.trim()?.ifBlank { null } ?: return null
    return when (text) {
        "New evidence still fits the thesis." -> Words.thesisStateMeans("intact")
        "New evidence weakens the thesis." -> Words.thesisStateMeans("weakened")
        "New evidence supports the thesis more strongly.", "Recent signals support the thesis." -> Words.thesisStateMeans("improved")
        "The evidence points both ways." -> NamesCopy.REASON_BOTH_WAYS
        in NamesCopy.REASONS_WITHOUT_ANSWER -> null
        else -> text.replace("A kill switch fired recently", NamesCopy.REASON_WARNING_LINE)
    }
}

/** The word for a change that cannot be worked out: no earlier value, no value now, or a start at or below zero. */
internal fun missingChange(now: Double?, before: Double?): String = when {
    before == null -> Fmt.NOT_COMPUTED
    now == null -> Fmt.NOT_DISCLOSED
    else -> Fmt.NA
}
