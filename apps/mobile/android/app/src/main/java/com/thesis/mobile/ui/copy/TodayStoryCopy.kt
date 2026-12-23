package com.thesis.mobile.ui.copy

import com.thesis.mobile.ui.copy.TodayPageCopy.countWord

/** The words of "Today in one minute". Everyday words, short sentences. */
object TodayStoryCopy {
    fun card(i: Int, of: Int, title: String) = "Card $i of $of, $title"

    // ---- Above the headlines
    const val COMPANY = "Your company"
    const val DATE = "The date to remember"
    const val AHEAD = "Further ahead"
    const val DONE = "Done"

    // ---- The buttons: the question the next page answers
    const val TO_COMPANIES = "What about my companies?"
    const val TO_COMPANY = "What about my company?"
    const val TO_DATE = "What date should I remember?"
    const val TO_AHEAD = "And further ahead?"
    const val TO_DONE = "Finish"
    const val BACK_TO_TODAY = "Back to Today"
    const val BACK = "Back"

    // ---- Today
    fun sold(money: String, months: String) = "It sold $money from $months."
    /** [change] in whole percent against the year before. */
    fun sold(money: String, months: String, before: String, change: Int) =
        "It sold $money from $months, against $before a year earlier. " + when {
            change > 0 -> "That is $change% more."
            change < 0 -> "That is ${-change}% less."
            else -> "That is about the same."
        }
    const val SALES_COME_LATER = "The sales come with its full report."

    // ---- Your companies
    fun next(names: List<String>, confirmed: Boolean): String = when {
        names.size == 1 -> "${names.single()} ${if (confirmed) "is" else "should be"} next."
        else -> "${subject(names)} ${if (confirmed) "are" else "should be"} next."
    }
    fun today(names: List<String>, confirmed: Boolean): String =
        if (names.size == 1) TodayPageCopy.resultsToday(names.single(), confirmed)
        else "${subject(names)} ${if (confirmed) "show" else "may show"} their results today."
    private fun subject(names: List<String>) =
        if (names.size == 2) "${names[0]} and ${names[1]}" else "${countWord(names.size, capital = true)} of your companies"

    fun onlyOne(name: String) = "${TodayPageCopy.possessive(name)} next results."
    fun onlyOneWhen(day: String, days: Long, confirmed: Boolean) = when {
        days == 0L -> if (confirmed) "They come today." else "We expect them today. The company has not confirmed the date."
        confirmed -> "They come on $day, ${inDays(days, true)}."
        else -> "We expect them around $day, ${inDays(days, false)}. The company has not confirmed the date yet."
    }
    fun nearest(n: Int) = "These are the nearest ${countWord(n)}."
    const val ORBIT_DAYS = "The number is days until results."
    const val ORBIT_CLOSER = "The closer to the middle, the sooner."
    const val ORBIT_SOME_EXPECTED = "A dashed ring means expected, not confirmed."
    const val ORBIT_ALL_EXPECTED = "The dates are expected, not confirmed."
    /** "JPMorgan in 22 days": the orbit, read aloud. */
    fun spokenNext(name: String, days: Long, day: String, confirmed: Boolean, counted: Boolean) =
        if (counted) "$name ${inDays(days, confirmed)}" else "$name ${if (confirmed) "on" else "around"} $day"

    private fun inDays(days: Long, confirmed: Boolean) = when {
        days == 0L -> "today"
        days == 1L -> "tomorrow"
        confirmed -> "in $days days"
        else -> "in about $days days"
    }

    // ---- Further ahead
    fun inARow(names: String, days: Int) = "$names, on ${countWord(days)} days in a row."
    fun moreNames(n: Int) = "+$n"
    /** A date's short name above its column. */
    fun columnName(tag: String) = if (tag == "Fed") "The Fed" else tag

    // ---- Done
    const val UP_TO_DATE = "You are up to date."
    /** Something is missing: a company is still being read, or could not be. */
    const val ALL_FOR_NOW = "That is all we have for now."
    fun stillReading(name: String?) = if (name == null) "We are still reading what some of your companies published." else "We are still reading what $name published."
    fun reminders(n: Int) = if (n == 1) "We will remind you of 1 date." else "We will remind you of $n dates."
}
