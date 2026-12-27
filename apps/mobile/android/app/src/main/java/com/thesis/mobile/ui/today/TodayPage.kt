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
 * What the Today page says, from `GET /v1/today` by fixed rules: the letter, the company cards and the days (the
 * one-minute story is in TodayStory.kt). Pure, so every sentence can be tested. The screens only draw it.
 */

/** A piece of the letter; tapping one with a link opens it. */
data class LetterPart(val text: String, val eventId: String? = null, val ticker: String? = null)

enum class LetterMood { News, Results, Date, Quiet }

/** [news] is what happened since you last looked, [dates] is what comes next. */
data class TodayLetter(val headline: String, val news: List<LetterPart>, val dates: List<LetterPart>, val mood: LetterMood) {
    val body: List<LetterPart> get() = news + dates
}

/** One weekday and what is on it. */
data class DayTile(val day: LocalDate, val events: List<TodayEventView>) {
    val lead: TodayEventView? get() = events.firstOrNull()
}

/** An event in the full calendar: its lane (0 companies, 1 economy, 2 world) and its rows (0 to 9). */
data class CalendarBox(val event: TodayEventView, val lane: Int, val row: Int, val span: Int)

data class CalendarRange(val days: List<LocalDate>, val boxes: List<CalendarBox>) {
    val label: String get() = "${short(days.first())} to ${short(days.last())}"
    /** Only its first day, where [label] has no room. */
    val shortLabel: String get() = short(days.first())
    private fun short(day: LocalDate) = "${day.dayOfMonth} ${TodayPageCopy.month(day)}"
}

class TodayPage(
    val view: TodayView,
    val now: Instant,
    val zone: ZoneId,
    private val fmt: Fmt,
    private val memory: TodayMemory = TodayMemory(),
) {
    val today: LocalDate = now.atZone(zone).toLocalDate()
    private val companies = TodayCompanies(view.companies, today, zone, fmt, memory, ::resultsReminder)

    fun event(id: String?): TodayEventView? = view.events.firstOrNull { it.id == id }

    // ---- Dates

    /** Everything on [day], the most telling first. */
    fun on(day: LocalDate): List<TodayEventView> =
        view.events.filter { day >= it.firstDay(zone) && day <= it.lastDay(zone) }
            .sortedWith(compareBy({ rank(it.kind) }, { it.at ?: Instant.MAX }, { it.title }))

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

    /** The last day of our economy and world dates in words, when that is before [day]: from then on we know of none. */
    fun lastKnownBefore(day: LocalDate): String? = view.calendarUntil?.takeIf { it < day }
        ?.let { if (it.year == today.year) TodayPageCopy.dayMonth(it) else "${TodayPageCopy.dayMonth(it)} ${it.year}" }

    /** "We have no economy or world dates after 30 June.", once that day is over. */
    internal val datesEnded: String? = lastKnownBefore(today)?.let(TodayPageCopy::noDatesAfter)

    /** The next date worth knowing: not a closed market, and not over. */
    fun nextEvent(): TodayEventView? = view.events
        .filter { it.kind != TodayEventKind.Market && isAhead(it) }
        .minWithOrNull(compareBy({ it.firstDay(zone) }, { rank(it.kind) }, { it.at ?: Instant.MAX }))

    internal fun isAhead(event: TodayEventView): Boolean =
        if (event.at != null) event.at > now else event.firstDay(zone) >= today

    /** How many saved reminders still lie ahead. */
    fun remindersAhead(ids: Set<String>): Int = reminders(view, zone).values.count { it.id in ids && it.day > today }

    // ---- Companies

    private fun age(news: TodayNewsView): Long = ChronoUnit.DAYS.between(news.at.atZone(zone).toLocalDate(), today)

    /** Leads the page: of today or yesterday, or published since you last looked. */
    private fun isFresh(c: TodayCompanyView, news: TodayNewsView) = age(news) <= FRESH_DAYS || memory.isUnseen(c, news)

    private val byImportance: List<TodayCompanyView> = companies.ordered
    private val fresh: List<TodayCompanyView> = view.companies.filter { c -> c.news.any { isFresh(c, it) } }
        .sortedByDescending { it.news.first().at }
    /** Not read today. What the phone holds of them may be old, so the letter never calls them quiet. */
    private val unchecked: List<TodayCompanyView> = view.companies.filter { it.stale }

    fun cards(): List<CompanyCard> = companies.cards()

    /** The five busiest weekdays ahead; null when nothing is planned. */
    fun busyWeek(): BusyWeek? = BusyWeek.of(view.events, today, zone)

    // ---- The letter

    fun letter(): TodayLetter {
        val dueToday = on(today).filter(::isAhead)
        val results = dueToday.firstOrNull { it.kind == TodayEventKind.Company }
        val economy = dueToday.filter { it.kind == TodayEventKind.Economy }.maxByOrNull(::weightOf)
        val resultsOut = fresh.firstOrNull { c -> c.news.any { it.isResults && isFresh(c, it) } }
        val weekend = today.dayOfWeek == DayOfWeek.SATURDAY || today.dayOfWeek == DayOfWeek.SUNDAY
        val (headline, mood) = when {
            view.companies.isEmpty() && datesEnded != null && nextEvent() == null -> TodayPageCopy.NO_DATES_HEADLINE to LetterMood.Quiet
            view.companies.isEmpty() -> TodayPageCopy.NO_COMPANIES_HEADLINE to LetterMood.Date
            resultsOut != null -> TodayPageCopy.resultsOut(resultsOut.name) to LetterMood.Results
            fresh.size == 1 -> TodayPageCopy.hasNews(fresh.single().name) to LetterMood.News
            fresh.size > 1 -> TodayPageCopy.manyHaveNews(fresh.size) to LetterMood.News
            results != null -> TodayPageCopy.resultsToday(nameOf(results), results.confirmed) to LetterMood.Date
            economy != null && weightOf(economy) >= BIG_DAY -> TodayPageCopy.eventToday(economy.title) to LetterMood.Date
            // While one is still to be read, nobody can say that the day is quiet.
            view.companies.any { it.pending } -> TodayPageCopy.READING to LetterMood.Quiet
            unchecked.isNotEmpty() -> TodayPageCopy.couldNotCheck(unchecked.singleOrNull()?.name) to LetterMood.Quiet
            weekend -> TodayPageCopy.QUIET_WEEKEND to LetterMood.Quiet
            else -> TodayPageCopy.QUIET_DAY to LetterMood.Quiet
        }
        return TodayLetter(headline, newsParts(resultsOut, headline), dateParts().let { it + endParts(afterADate = it.isNotEmpty()) }, mood)
    }

    private fun nameOf(event: TodayEventView): String = view.companies.firstOrNull { it.ticker == event.ticker }?.name ?: event.short

    private fun newsParts(resultsOut: TodayCompanyView?, headline: String): List<LetterPart> {
        if (view.companies.isEmpty()) return listOf(LetterPart(TodayPageCopy.NO_COMPANIES_BODY + " "))
        val parts = mutableListOf<LetterPart>()
        val told = (listOfNotNull(resultsOut) + fresh).distinct().take(LETTER_NEWS)
        told.forEach { c ->
            val news = c.news.firstOrNull { c === resultsOut && it.isResults } ?: c.news.first()
            parts += LetterPart(c.name, ticker = c.ticker)
            parts += LetterPart(" ${news.did}, ${companies.whenAt(news.at)}. ")
        }
        if (fresh.size > told.size) parts += LetterPart(TodayPageCopy.moreNews(fresh.size - told.size) + " ")
        val seenAll = view.companies.none { c -> c.news.any { memory.isUnseen(c, it) } }
        when {
            view.companies.any { it.pending } -> if (fresh.isNotEmpty()) parts += LetterPart(TodayPageCopy.STILL_READING + " ")
            unchecked.isNotEmpty() -> Unit
            // Only while the server's seven days of news reach back to that visit.
            seenAll && memory.lookedAt != null && ChronoUnit.DAYS.between(memory.lookedAt, now) < NEWS_DAYS ->
                parts += LetterPart(TodayPageCopy.nothingSinceYouLooked(companies.whenAt(memory.lookedAt)) + " ")
            view.companies.none { it.news.isNotEmpty() } -> parts += LetterPart(TodayPageCopy.noNews(view.companies.size) + " ")
            told.isNotEmpty() && view.companies.size > fresh.size -> parts += LetterPart(TodayPageCopy.othersQuiet(view.companies.size - fresh.size) + " ")
        }
        val said = TodayPageCopy.couldNotCheck(unchecked.singleOrNull()?.name)
        if (unchecked.isNotEmpty()) parts += LetterPart((if (said == headline) TodayPageCopy.TRY_AGAIN_LATER else said) + " ")
        return parts
    }

    /** What comes next: the next results of a followed company, else the next date. */
    private fun dateParts(): List<LetterPart> {
        val results = byImportance.filter { it.nextResults != null && it.nextResults.date > today }.minByOrNull { it.nextResults!!.date }
        if (results != null) {
            val next = results.nextResults!!
            val days = ChronoUnit.DAYS.between(today, next.date)
            return listOf(
                LetterPart(if (view.companies.size == 1) TodayPageCopy.itsNext(next.confirmed) else TodayPageCopy.nextToShow(next.confirmed)),
                LetterPart(results.name, ticker = results.ticker),
                LetterPart(if (days <= COUNT_DAYS) TodayPageCopy.inDays(days, next.confirmed) else TodayPageCopy.around(TodayPageCopy.dayMonth(next.date))),
            )
        }
        val next = nextEvent() ?: return emptyList()
        val day = maxOf(next.firstDay(zone), today)
        return listOf(
            LetterPart(
                if (day == today) TodayPageCopy.laterToday(next.at?.let(fmt::time)) else TodayPageCopy.nextDate(TodayPageCopy.dayFrom(today, day))
            ),
            LetterPart(next.title, eventId = next.id),
            LetterPart("."),
        )
    }

    /** The news before it ends with a space, a date does not. */
    private fun endParts(afterADate: Boolean): List<LetterPart> = listOfNotNull(datesEnded?.let { LetterPart(if (afterADate) " $it" else it) })

    /** The page's last line: what is still to come today, or that this was it. */
    fun ending(): String {
        val later = on(today).filter { it.at != null && it.at > now }.minByOrNull { it.at!! }
        return when {
            later != null -> TodayPageCopy.stillToday(later.title, fmt.time(later.at!!))
            datesEnded != null -> TodayPageCopy.ALL_WE_KNOW
            else -> TodayPageCopy.THAT_IS_ALL
        }
    }

    /** "US market opens at 16:30", in the reader's own time. */
    fun market(): String {
        val day = now.atZone(MarketCalendar.NewYork).toLocalDate()
        val hours = MarketCalendar.hours(day) ?: return TodayPageCopy.MARKET_CLOSED
        return when {
            now < hours.start -> TodayPageCopy.marketOpens(fmt.time(hours.start))
            now < hours.endInclusive -> TodayPageCopy.marketOpenUntil(fmt.time(hours.endInclusive))
            else -> TodayPageCopy.MARKET_CLOSED_TODAY
        }
    }

    companion object {
        private const val RANGES = 3
        private const val WEEKDAYS = 10
        /** News this many days old still leads the page. */
        private const val FRESH_DAYS = 1L
        /** The server sends the news of this many days. */
        private const val NEWS_DAYS = 7L
        /** Further away than this, the letter names the day instead of counting to it. */
        private const val COUNT_DAYS = 45L
        private const val LETTER_NEWS = 2
        /** An economy date this heavy leads the page on its day; a smaller one is only in the landscape. */
        private const val BIG_DAY = 0.65f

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
