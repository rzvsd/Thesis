package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayEventKind
import com.thesis.mobile.model.TodayEventView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.format.Fmt
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.time.temporal.TemporalAdjusters

/*
 * What the Today page says, from `GET /v1/today` by fixed rules: the letter, the company cards, the days and the
 * one-minute story. Pure, so every sentence can be tested. The screens only draw it.
 */

/** A piece of the letter; tapping one with a link opens it. */
data class LetterPart(val text: String, val eventId: String? = null, val ticker: String? = null)

enum class LetterMood { News, Results, Date, Quiet }

/** [news] is what happened, [dates] is what comes next. */
data class TodayLetter(val headline: String, val news: List<LetterPart>, val dates: List<LetterPart>, val mood: LetterMood) {
    val body: List<LetterPart> get() = news + dates
}

data class SalesBar(val label: String, val value: Double, val shown: String)

data class CompanyCard(
    val ticker: String,
    val name: String,
    val status: String,
    val hasNews: Boolean,
    /** The figure on the right ("23") and its caption ("days to results"); null when no date is known. */
    val count: String?,
    val countCaption: String?,
    val text: String,
    val salesTitle: String?,
    val sales: List<SalesBar>,
    val next: String,
    /** The reminder this card offers; null when there is no date after today. */
    val reminder: TodayReminder?,
)

/** One weekday of the page's tiles. */
data class DayTile(val day: LocalDate, val events: List<TodayEventView>) {
    val lead: TodayEventView? get() = events.firstOrNull()
}

/** An event in the full calendar: its lane (0 companies, 1 economy, 2 world) and its rows (0 to 9). */
data class CalendarBox(val event: TodayEventView, val lane: Int, val row: Int, val span: Int)

data class CalendarRange(val days: List<LocalDate>, val boxes: List<CalendarBox>) {
    val label: String get() = "${short(days.first())} to ${short(days.last())}"
    private fun short(day: LocalDate) = "${day.dayOfMonth} ${TodayPageCopy.month(day)}"
}

enum class StoryStep { News, Companies, Coming, Dates, Done }

class TodayPage(private val view: TodayView, private val now: Instant, private val zone: ZoneId, private val fmt: Fmt) {
    val today: LocalDate = now.atZone(zone).toLocalDate()

    fun event(id: String?): TodayEventView? = view.events.firstOrNull { it.id == id }

    // ---- Dates

    /** Everything on [day], the most telling first. */
    fun on(day: LocalDate): List<TodayEventView> =
        view.events.filter { day >= it.firstDay(zone) && day <= it.lastDay(zone) }
            .sortedWith(compareBy({ rank(it.kind) }, { it.at ?: Instant.MAX }, { it.title }))

    /** The next ten weekdays, today first (on a weekend: from Monday). */
    fun tiles(): List<DayTile> = weekdaysFrom(today).map { DayTile(it, on(it)) }

    /** Three times two whole weeks, from this week's Monday (on a weekend: from the next one). */
    fun ranges(): List<CalendarRange> {
        val weekend = today.dayOfWeek == DayOfWeek.SATURDAY || today.dayOfWeek == DayOfWeek.SUNDAY
        val monday = today.with(
            if (weekend) TemporalAdjusters.next(DayOfWeek.MONDAY) else TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)
        )
        return List(RANGES) { i ->
            val days = weekdaysFrom(monday.plusWeeks(2L * i))
            CalendarRange(days, boxes(days))
        }
    }

    private fun boxes(days: List<LocalDate>): List<CalendarBox> {
        val placed = view.events.mapNotNull { event ->
            val rows = days.indices.filter { days[it] >= event.firstDay(zone) && days[it] <= event.lastDay(zone) }
            if (rows.isEmpty()) null else CalendarBox(event, lane(event.kind), rows.first(), rows.size)
        }
        // A long event shares its later days with nothing else in its lane; otherwise it stays on its first day.
        return placed.map { box ->
            val crowded = box.span > 1 && placed.any { other ->
                other !== box && other.lane == box.lane && other.row < box.row + box.span && other.row + other.span > box.row
            }
            if (crowded) box.copy(span = 1) else box
        }.sortedWith(compareBy({ it.lane }, { it.row }, { it.event.at ?: Instant.MAX }, { it.event.title }))
    }

    /** "Wednesday 30 December, 21:00", "18 to 22 January", "Expected Wednesday 27 January". */
    fun whenLong(event: TodayEventView): String {
        val first = event.firstDay(zone)
        val last = event.lastDay(zone)
        if (last > first) {
            val start = if (first.month == last.month) first.dayOfMonth.toString() else TodayPageCopy.dayMonth(first)
            return "$start to ${TodayPageCopy.dayMonth(last)}"
        }
        val day = if (first == today) "Today, ${TodayPageCopy.dayMonth(first)}" else TodayPageCopy.longDay(first)
        return when {
            !event.confirmed -> "${TodayPageCopy.EXPECTED} ${TodayPageCopy.longDay(first)}"
            event.at != null -> "$day, ${fmt.time(event.at)}"
            else -> day
        }
    }

    /** The second line of a calendar box: a time, "Expected", or nothing. */
    fun whenShort(event: TodayEventView): String? = when {
        !event.confirmed -> TodayPageCopy.EXPECTED
        event.kind == TodayEventKind.Company && event.at != null -> TodayPageCopy.RESULTS_PUBLISHED
        event.at != null -> fmt.time(event.at)
        else -> null
    }

    /** The reminder for [event]; null once its day has come. */
    fun reminder(event: TodayEventView): TodayReminder? = reminderFor(event, zone).takeIf { it.day > today }

    /** The next date worth knowing: not a closed market, and not over. */
    fun nextEvent(): TodayEventView? = view.events
        .filter { it.kind != TodayEventKind.Market && isAhead(it) }
        .minWithOrNull(compareBy({ it.firstDay(zone) }, { rank(it.kind) }, { it.at ?: Instant.MAX }))

    private fun isAhead(event: TodayEventView): Boolean =
        if (event.at != null) event.at > now else event.firstDay(zone) >= today

    /** How many saved reminders still lie ahead. */
    fun remindersAhead(ids: Set<String>): Int = reminders(view, zone).values.count { it.id in ids && it.day > today }

    // ---- Companies

    private fun age(news: TodayNewsView): Long = ChronoUnit.DAYS.between(news.at.atZone(zone).toLocalDate(), today)

    private val byImportance: List<TodayCompanyView> = view.companies.sortedWith(
        compareByDescending<TodayCompanyView> { it.news.firstOrNull()?.at ?: Instant.MIN }
            .thenBy { it.nextResults?.date ?: LocalDate.MAX }
            .thenBy { it.name }
    )
    private val fresh: List<TodayCompanyView> = byImportance.filter { c -> c.news.any { age(it) <= FRESH_DAYS } }

    fun cards(): List<CompanyCard> = byImportance.map(::card)

    private fun card(c: TodayCompanyView): CompanyCard {
        val newest = c.news.firstOrNull()
        val next = c.nextResults?.takeIf { it.date >= today }
        val days = next?.let { ChronoUnit.DAYS.between(today, it.date) }
        val (salesTitle, sales) = sales(c)
        return CompanyCard(
            ticker = c.ticker,
            name = c.name,
            status = when {
                c.pending -> TodayPageCopy.CARD_READING
                newest == null -> TodayPageCopy.NOTHING_NEW
                age(newest) <= 0 -> TodayPageCopy.NEWS_TODAY
                age(newest) == 1L -> TodayPageCopy.NEWS_YESTERDAY
                else -> TodayPageCopy.newsOn(fmt.shortDate(newest.at.atZone(zone).toLocalDate()))
            },
            hasNews = newest != null,
            count = when {
                days == null -> null
                days == 0L -> TodayPageCopy.TODAY
                days <= COUNT_DAYS -> days.toString()
                else -> TodayPageCopy.month(next.date)
            },
            countCaption = when {
                days == null -> null
                days == 0L -> TodayPageCopy.RESULTS_DUE
                days <= COUNT_DAYS -> TodayPageCopy.daysToResults(days)
                else -> TodayPageCopy.NEXT_RESULTS
            },
            text = cardText(c),
            salesTitle = salesTitle,
            sales = sales,
            next = next?.let { TodayPageCopy.next(TodayPageCopy.longDay(it.date), it.confirmed) } ?: TodayPageCopy.NEXT_UNKNOWN,
            reminder = resultsReminder(c).takeIf { it != null && it.day > today },
        )
    }

    private fun cardText(c: TodayCompanyView): String {
        if (c.pending) return TodayPageCopy.CARD_READING + "."
        val lines = mutableListOf<String>()
        c.news.distinctBy { it.did }.take(CARD_NEWS).forEach { lines += "${c.name} ${it.did} ${newsDay(it)}." }
        if (lines.isEmpty()) {
            lines += c.lastResults?.let { TodayPageCopy.nothingSince(TodayPageCopy.dayMonth(it.atZone(zone).toLocalDate())) }
                ?: TodayPageCopy.NOTHING_THIS_WEEK
        }
        val quarter = c.keyNumbers?.quarter
        val profit = if (quarter != null) quarter.netIncome else c.keyNumbers?.years?.lastOrNull()?.netIncome
        val currency = c.keyNumbers?.currency ?: "USD"
        when {
            profit == null -> Unit
            profit > 0 -> lines += TodayPageCopy.kept(Fmt.money(profit, currency))
            profit < 0 -> lines += TodayPageCopy.lost(Fmt.money(-profit, currency))
        }
        return lines.joinToString(" ")
    }

    private fun newsDay(news: TodayNewsView): String = when (age(news)) {
        in Long.MIN_VALUE..0L -> "today"
        1L -> "yesterday"
        else -> "on ${TodayPageCopy.longDay(news.at.atZone(zone).toLocalDate())}"
    }

    /** The latest quarter against the same one a year before; after an annual report, the two latest years. */
    private fun sales(c: TodayCompanyView): Pair<String?, List<SalesBar>> {
        val numbers = c.keyNumbers ?: return null to emptyList()
        fun bar(label: String, value: Double) = SalesBar(label, value, Fmt.money(value, numbers.currency))
        val quarter = numbers.quarter
        if (quarter != null) {
            val before = quarter.revenueYearAgo?.takeIf { it > 0 }
            val now = quarter.revenue?.takeIf { it > 0 } ?: return null to emptyList()
            return TodayPageCopy.SALES_QUARTER to
                listOfNotNull(before?.let { bar(TodayPageCopy.YEAR_AGO, it) }, bar(TodayPageCopy.LATEST, now))
        }
        val years = numbers.years.takeLast(2).mapNotNull { y -> y.revenue?.takeIf { it > 0 }?.let { bar(y.fiscalYear.toString(), it) } }
        return if (years.isEmpty()) null to emptyList() else TodayPageCopy.SALES_YEAR to years
    }

    // ---- The letter

    fun letter(): TodayLetter {
        val dueToday = on(today).filter(::isAhead)
        val results = dueToday.firstOrNull { it.kind == TodayEventKind.Company }
        val economy = dueToday.firstOrNull { it.kind == TodayEventKind.Economy }
        val resultsOut = fresh.firstOrNull { c -> c.news.any { it.isResults && age(it) <= FRESH_DAYS } }
        val weekend = today.dayOfWeek == DayOfWeek.SATURDAY || today.dayOfWeek == DayOfWeek.SUNDAY
        val (headline, mood) = when {
            view.companies.isEmpty() -> TodayPageCopy.NO_COMPANIES_HEADLINE to LetterMood.Date
            resultsOut != null -> TodayPageCopy.resultsOut(resultsOut.name) to LetterMood.Results
            fresh.size == 1 -> TodayPageCopy.hasNews(fresh.single().name) to LetterMood.News
            fresh.size > 1 -> TodayPageCopy.manyHaveNews(fresh.size) to LetterMood.News
            results != null -> TodayPageCopy.resultsToday(nameOf(results), results.confirmed) to LetterMood.Date
            economy != null -> TodayPageCopy.eventToday(economy.title) to LetterMood.Date
            view.companies.all { it.pending } -> TodayPageCopy.READING to LetterMood.Quiet
            weekend -> TodayPageCopy.QUIET_WEEKEND to LetterMood.Quiet
            else -> TodayPageCopy.QUIET_DAY to LetterMood.Quiet
        }
        return TodayLetter(headline, newsParts(resultsOut), dateParts(), mood)
    }

    private fun nameOf(event: TodayEventView): String = view.companies.firstOrNull { it.ticker == event.ticker }?.name ?: event.short

    private fun newsParts(resultsOut: TodayCompanyView?): List<LetterPart> {
        val parts = mutableListOf<LetterPart>()
        if (view.companies.isEmpty()) {
            parts += LetterPart(TodayPageCopy.NO_COMPANIES_BODY + " ")
        } else {
            val told = (listOfNotNull(resultsOut) + fresh).distinct().take(LETTER_NEWS)
            told.forEach { c ->
                val news = c.news.firstOrNull { c === resultsOut && it.isResults } ?: c.news.first()
                parts += LetterPart(c.name, ticker = c.ticker)
                parts += LetterPart(" ${news.did} ${newsDay(news)}. ")
            }
            if (fresh.size > told.size) parts += LetterPart(TodayPageCopy.moreNews(fresh.size - told.size) + " ")
            if (view.companies.none { it.news.isNotEmpty() || it.pending }) parts += LetterPart(TodayPageCopy.noNews(view.companies.size) + " ")
        }
        return parts
    }

    private fun dateParts(): List<LetterPart> {
        val parts = mutableListOf<LetterPart>()
        val next = nextEvent()
        if (next != null) {
            val day = maxOf(next.firstDay(zone), today)
            parts += LetterPart(
                if (day == today) TodayPageCopy.laterToday(next.at?.let(fmt::time)) else TodayPageCopy.nextDate(TodayPageCopy.dayFrom(today, day))
            )
            parts += LetterPart(next.title, eventId = next.id)
            parts += LetterPart(". ")
        }
        val results = view.companies
            .filter { c -> c.nextResults != null && c.nextResults.date > today && next?.ticker != c.ticker }
            .minByOrNull { it.nextResults!!.date }
        if (results != null) {
            parts += LetterPart(TodayPageCopy.THEN)
            parts += LetterPart(results.name, ticker = results.ticker)
            parts += LetterPart(TodayPageCopy.thenResults(TodayPageCopy.longDay(results.nextResults!!.date), results.nextResults.confirmed))
        }
        return parts
    }

    // ---- The story

    fun steps(): List<StoryStep> = StoryStep.entries.filter {
        when (it) {
            StoryStep.Companies -> view.companies.isNotEmpty()
            StoryStep.Coming -> storyEvent() != null
            else -> true
        }
    }

    /** What the story says about the followed companies as a whole. */
    fun touches(): String {
        val n = view.companies.count { it.news.isNotEmpty() }
        return if (n == 0 && view.companies.any { it.pending }) TodayPageCopy.READING
        else TodayPageCopy.storyTouches(n, view.companies.size)
    }

    /** "The date to remember is 30 December." */
    fun remember(event: TodayEventView): String = when (val day = maxOf(event.firstDay(zone), today)) {
        today -> TodayPageCopy.STORY_REMEMBER_TODAY
        today.plusDays(1) -> TodayPageCopy.STORY_REMEMBER_TOMORROW
        else -> TodayPageCopy.storyRemember(TodayPageCopy.dayMonth(day))
    }

    /** The story's one date: the next one of a followed company or the Fed when it is near, else the next date. */
    fun storyEvent(): TodayEventView? {
        val ahead = view.events.filter { it.kind != TodayEventKind.Market && isAhead(it) }
        val telling = ahead.filter { it.kind == TodayEventKind.Company || it.figures != null }
            .filter { ChronoUnit.DAYS.between(today, it.firstDay(zone)) <= STORY_DAYS }
        return telling.minByOrNull { it.firstDay(zone) } ?: nextEvent()
    }

    companion object {
        private const val RANGES = 3
        private const val WEEKDAYS = 10
        /** News this many days old still leads the page. */
        private const val FRESH_DAYS = 1L
        /** Further away than this, a card shows the month instead of the days. */
        private const val COUNT_DAYS = 45L
        private const val LETTER_NEWS = 2
        private const val CARD_NEWS = 3
        private const val STORY_DAYS = 14L

        private fun weekdaysFrom(start: LocalDate): List<LocalDate> =
            generateSequence(start) { it.plusDays(1) }
                .filter { it.dayOfWeek != DayOfWeek.SATURDAY && it.dayOfWeek != DayOfWeek.SUNDAY }
                .take(WEEKDAYS).toList()

        private fun rank(kind: TodayEventKind): Int = when (kind) {
            TodayEventKind.Company -> 0
            TodayEventKind.Economy -> 1
            TodayEventKind.Market -> 2
            TodayEventKind.World -> 3
        }

        private fun lane(kind: TodayEventKind): Int = when (kind) {
            TodayEventKind.Company -> 0
            TodayEventKind.Economy, TodayEventKind.Market -> 1
            TodayEventKind.World -> 2
        }

        private fun reminderFor(event: TodayEventView, zone: ZoneId) = TodayReminder(
            id = event.id,
            day = event.firstDay(zone),
            title = event.title,
            text = if (event.confirmed) event.text else TodayPageCopy.REMINDER_EXPECTED,
        )

        /** Results further away than the calendar reaches have no event yet; the id is the one the event will have. */
        private fun resultsReminder(c: TodayCompanyView): TodayReminder? = c.nextResults?.let {
            TodayReminder(
                id = "results:${c.ticker}",
                day = it.date,
                title = "${c.name} results",
                text = if (it.confirmed) TodayPageCopy.REMINDER_TODAY else TodayPageCopy.REMINDER_EXPECTED,
            )
        }

        /** Every date of [view] that can carry a reminder, by id: a saved reminder follows its date when it moves. */
        fun reminders(view: TodayView, zone: ZoneId): Map<String, TodayReminder> =
            (view.events.map { reminderFor(it, zone) } + view.companies.mapNotNull(::resultsReminder)).associateBy { it.id }
    }
}
