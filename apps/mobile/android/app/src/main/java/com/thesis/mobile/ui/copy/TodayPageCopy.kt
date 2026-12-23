package com.thesis.mobile.ui.copy

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The words of the Today page, its calendar and its one-minute story. Everyday words, short sentences. */
object TodayPageCopy {
    // ---- Headlines
    const val NO_COMPANIES_HEADLINE = "The next dates that move markets."
    const val NO_COMPANIES_BODY = "Add a company you care about, and this page tells you when something happens to it."
    const val QUIET_DAY = "A quiet day for your companies."
    const val QUIET_WEEKEND = "A quiet weekend for your companies."
    const val READING = "Reading what your companies published."
    fun resultsOut(name: String) = "${possessive(name)} results are out."
    fun hasNews(name: String) = "$name has news."
    fun manyHaveNews(n: Int) = "${countWord(n, capital = true)} of your companies have news."
    fun resultsToday(name: String, confirmed: Boolean) =
        if (confirmed) "$name shows its results today." else "$name may show its results today."
    fun eventToday(title: String) = "Today: $title."

    // ---- Letter
    fun noNews(companies: Int) =
        if (companies == 1) "Your company has not published anything new this week."
        else "None of your ${countWord(companies)} companies has published anything new this week."
    fun moreNews(n: Int) = if (n == 1) "One more company has news too." else "${countWord(n, capital = true)} more companies have news too."
    fun nextDate(whenText: String) = "The next date to know is $whenText: "
    fun laterToday(time: String?) = if (time == null) "Today also brings: " else "Later today, at $time: "
    const val STILL_READING = "We are still reading the others."
    fun othersQuiet(n: Int) = if (n == 1) "Your other company is quiet." else "Your other ${countWord(n)} companies are quiet."
    fun nothingSinceYouLooked(whenText: String) = "Nothing new since you last looked, $whenText."
    fun couldNotCheck(name: String?) = if (name == null) "We could not check some of your companies just now." else "We could not check $name just now."
    fun nextToShow(confirmed: Boolean) = if (confirmed) "The next to show its results is " else "The next to show its results should be "
    fun itsNext(confirmed: Boolean) = if (confirmed) "The next results are those of " else "The next results should be those of "
    fun inDays(days: Long, confirmed: Boolean) = when {
        days == 1L -> ", tomorrow."
        confirmed -> ", in $days days."
        else -> ", in about $days days."
    }
    fun around(day: String) = ", around $day."
    fun todayAt(time: String) = "today at $time"
    fun yesterdayAt(time: String) = "yesterday at $time"
    fun stillToday(title: String, time: String) = "Later today: $title, $time."
    const val THAT_IS_ALL = "That is all for today."

    // ---- The US market
    fun marketOpens(time: String) = "US market opens at $time"
    fun marketOpenUntil(time: String) = "US market open until $time"
    const val MARKET_CLOSED_TODAY = "US market closed for today"
    const val MARKET_CLOSED = "US market closed"

    // ---- Company cards
    const val COMPANIES = "Your companies"
    const val NEWS_TODAY = "News today"
    const val NEWS_YESTERDAY = "News yesterday"
    fun newsOn(day: String) = "News on $day"
    const val NOTHING_NEW = "Nothing new"
    const val CARD_READING = "Reading its filings"
    const val NEXT_RESULTS = "next results"
    fun daysToResults(days: Long) = if (days == 1L) "day to results" else "days to results"
    const val TODAY = "Today"
    const val RESULTS_DUE = "results"
    fun nothingSince(day: String) = "Nothing new since its last results on $day."
    const val NOTHING_THIS_WEEK = "It has not published anything new this week."
    fun kept(money: String) = "It kept $money of its latest sales as profit."
    fun lost(money: String) = "It lost $money in its latest report."
    const val SALES_QUARTER = "Sales in one quarter"
    const val SALES_YEAR = "Sales in one year"
    const val YEAR_AGO = "A year ago"
    const val LATEST = "Latest"
    fun next(day: String, confirmed: Boolean) =
        if (confirmed) "Next results: $day. The company has confirmed it."
        else "Next results: around $day. The company has not confirmed it yet."
    const val NEXT_UNKNOWN = "Next results: no date yet."
    fun open(name: String) = "Open $name"
    const val ADD_COMPANY = "Add a company"
    fun seeAll(n: Int) = "See all $n in Names"

    // ---- Dates
    const val NEXT_TWO_WEEKS = "Next two weeks"
    const val OPEN_CALENDAR = "Open the full calendar"
    const val CALENDAR = "Calendar"
    const val LANE_COMPANIES = "Companies"
    const val LANE_ECONOMY = "Economy"
    const val LANE_WORLD = "World"
    const val WEEKEND = "Weekend"
    const val EXPECTED = "Expected"
    const val RESULTS_PUBLISHED = "Published"
    const val ALSO = "Also on this day"
    fun nothingOn(day: String) = "$day, nothing planned"
    fun dayWith(day: String, titles: List<String>) = "$day: ${titles.joinToString(", ")}"
    fun calendarNote(until: String?) =
        "Times are in your phone’s time. A dashed box is a day we expect, but the company has not confirmed it." +
            if (until == null) "" else " We know the economy and world dates until $until."
    fun busiestWeek(yours: Boolean, monday: String) = "${if (yours) "Your" else "The"} busiest week starts $monday."
    fun busiestDays(yours: Boolean, days: String) = "${if (yours) "Your" else "The"} busiest days are $days."
    fun busiestDay(yours: Boolean, day: String) = "${if (yours) "Your" else "The"} busiest day is $day."
    const val REMIND = "Remind me"
    const val REMINDED = "Reminder set"
    fun reminderHow(day: String) = "You get a message on $day, around 08:00."
    const val CLOSE = "Close"

    // ---- States
    const val LOADING = "Loading"
    const val LOAD_FAILED = "Today could not load."
    const val LOAD_FAILED_HOW = "Check your connection and try again."
    fun older(stamp: String) = "Could not refresh. This is from $stamp."
    const val READ_PULSE = "Read the morning Pulse"

    // ---- Story
    const val STORY = "Today in one minute"
    const val STORY_FOR_YOU = "What it means for you"
    const val STORY_COMING = "What is coming"
    const val STORY_DATES = "All the dates"
    const val STORY_DONE = "Done for today"
    fun storyTouches(n: Int, of: Int) = when {
        n == 0 && of == 1 -> "Your company was quiet this week."
        n == 0 -> "All ${countWord(of)} of your companies were quiet this week."
        of == 1 -> "Your company has news."
        n == of -> "All ${countWord(of)} of your companies have news."
        n == 1 -> "One of your ${countWord(of)} companies has news."
        else -> "${countWord(n, capital = true)} of your ${countWord(of)} companies have news."
    }
    fun storyRemember(day: String) = "The date to remember is $day."
    const val STORY_REMEMBER_TOMORROW = "The date to remember is tomorrow."
    const val STORY_REMEMBER_TODAY = "The date to remember is today."
    const val STORY_TAP_A_DAY = "Your next two weeks. Tap a day."
    const val STORY_UP_TO_DATE = "You are up to date."
    const val TAG_NEWS = "News"
    const val TAG_QUIET = "Quiet"
    const val TO_COMPANIES = "What about my companies?"
    const val TO_COMING = "What is coming next?"
    const val TO_DATES = "Show me all the dates"
    const val TO_DONE = "Finish"
    const val BACK_TO_TODAY = "Back to Today"
    const val BACK = "Back"
    fun storyCard(i: Int, of: Int, title: String) = "Card $i of $of, $title"
    fun doneText(reminders: Int) = when (reminders) {
        0 -> "Nothing else needs you today."
        1 -> "We will remind you of 1 date."
        else -> "We will remind you of $reminders dates."
    } + " The story changes when your companies publish something or a new date comes near."

    // ---- Reminders
    const val REMINDER_CHANNEL = "Date reminders"
    const val NOTIFICATIONS_OFF = "Reminder saved, but notifications are off for Thesis. Turn them on in You."
    fun reminderTitle(title: String) = "Today: $title"
    const val REMINDER_TODAY = "This is today."
    const val REMINDER_EXPECTED = "We expect this today. The company has not confirmed the date."

    // ---- Words
    private val LongDay = DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.ENGLISH)
    private val DayMonth = DateTimeFormatter.ofPattern("d MMMM", Locale.ENGLISH)
    private val Month = DateTimeFormatter.ofPattern("MMM", Locale.ENGLISH)
    private val Weekday = DateTimeFormatter.ofPattern("EEE", Locale.ENGLISH)

    fun longDay(day: LocalDate): String = day.format(LongDay)
    fun dayMonth(day: LocalDate): String = day.format(DayMonth)
    fun month(day: LocalDate): String = day.format(Month)
    fun weekday(day: LocalDate): String = day.format(Weekday)

    /** "tomorrow, Wednesday 23 December" or the day alone. */
    fun dayFrom(today: LocalDate, day: LocalDate): String = when (day) {
        today -> "today"
        today.plusDays(1) -> "tomorrow, ${longDay(day)}"
        else -> longDay(day)
    }

    fun possessive(name: String) = if (name.endsWith("s")) "$name’" else "$name’s"

    fun countWord(n: Int, capital: Boolean = false): String {
        val word = listOf("no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten").getOrNull(n) ?: n.toString()
        return if (capital) word.replaceFirstChar { it.uppercase() } else word
    }
}
