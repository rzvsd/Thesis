package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.ChangeTone
import com.thesis.mobile.model.WhatChangedView

/** Words of "What changed" on the company page and on Today (DECISIONS D33). What changed itself comes from the server. */
object WhatChangedCopy {
    fun headline(changes: Int?): String = when (changes) {
        null -> "A newer report is out since your last Deep Dive."
        0 -> "Nothing big changed since your last Deep Dive."
        1 -> "One thing changed since your last Deep Dive."
        else -> "${DeepDiveOfferCopy.count(changes)} things changed since your last Deep Dive."
    }

    /** With both Deep Dives in hand. */
    fun between(view: WhatChangedView): String {
        val from = "from ${PeriodCopy.name(view.before)} to ${PeriodCopy.name(view.after)}"
        return when (val n = view.changes?.size) {
            null -> "You have ${PeriodCopy.name(view.before)} and ${PeriodCopy.name(view.after)}."
            0 -> "Nothing big changed $from."
            1 -> "One thing changed $from."
            else -> "${DeepDiveOfferCopy.count(n)} things changed $from."
        }
    }

    const val NOTHING_HOW = "Sales, cash, profit, debt and shares are about where they were, and no new warning sign appeared."

    /** The word for a sign, for who does not see its colour. */
    fun tone(tone: ChangeTone): String = when (tone) {
        ChangeTone.Better -> "Better"
        ChangeTone.Worse -> "Worse"
        ChangeTone.Warning -> "New warning"
    }

    const val BEFORE = "Your previous Deep Dive"
    const val AFTER = "New report"
    fun got(day: String, paid: Boolean): String = if (paid) "Bought $day" else "From $day"
    fun published(day: String): String = "Published $day"

    const val UPDATE = "Update my analysis"
    fun update(price: String?): String = if (price == null) UPDATE else "$UPDATE · $price"
    fun open(period: String): String = "Open ${PeriodCopy.name(period)}"
    const val COMPARE = "Compare the two"

    // ---- Today
    fun isOut(company: String, period: String): String = "$company ${PeriodCopy.name(period)} is out"
}
