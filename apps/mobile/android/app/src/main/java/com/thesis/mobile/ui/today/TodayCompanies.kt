package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodayNextQuarterView
import com.thesis.mobile.model.TodayNextResults
import com.thesis.mobile.model.TodayQuarterView
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.copy.TodayCardCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.format.Fmt
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import kotlin.math.abs

/*
 * The company cards of Today: one unfinished line each ("Sales, Oct to Dec: ____"), filled in when the report with
 * those sales arrives. Pure, so every state can be tested; the screens only draw it.
 */

/** The seal of a company: a ring for each of its last eight quarters. The faster sales grew, the deeper its waves. */
data class SealSpec(
    /** Growth in percent, oldest first; null is a ring left out. Empty: no seal. */
    val growth: List<Double?>,
    /** Waves around a ring: each company has its own number. */
    val petals: Int,
)

enum class CardState {
    /** Its filings are still being read. */
    Reading,
    /** The line waits for the sales of the coming quarter. */
    Waiting,
    /** Its results are out; the full report with the sales is still to come. */
    Awaiting,
    /** The sales have just arrived: the line is filled in. */
    Arrived,
    /** It gave the SEC no sales by quarter (a foreign company, some banks): no line, no guess. */
    NoSales,
}

/** The line at the top of a card. [value] is null while it is empty. */
data class SalesLine(val label: String, val value: String?)

data class SalesBar(val label: String, val value: Double, val shown: String)

/** The question on a card. [picked] is null until you answer. */
data class GuessCard(val question: String, val more: String, val less: String, val picked: Boolean?, val how: String, val quarterEnd: LocalDate, val baseline: Double)

/** A short text with a heading: how a guess turned out, what a card waits for, or your note. */
data class CardText(val title: String, val text: String)

data class CompanyCard(
    val ticker: String,
    val name: String,
    /** Its colour, by its place in your list: it keeps it when the order of the cards changes. */
    val hue: Int,
    val seal: SealSpec,
    val state: CardState,
    /** Something was published this week. */
    val hasNews: Boolean,
    /** In the middle of the seal: "22" and "days", or a word ("Out", "Feb") and what it is about. Null: nothing. */
    val count: String?,
    val countCaption: String?,
    val countIsWord: Boolean,
    val line: SalesLine?,
    /** Under the line: "A year earlier $45.8B", "News yesterday". */
    val under: String,
    // ---- Opened
    val lead: String,
    /** What the bars are, when [lead] is about something else. */
    val barsTitle: String?,
    val bars: List<SalesBar>,
    val guess: GuessCard?,
    /** How the guess turned out, or what the card is waiting for. */
    val outcome: CardText?,
    val note: CardText?,
    /** When it shows its next results, in a sentence. */
    val next: String,
    /** The results announcement or the newest filing, at the SEC. */
    val link: String?,
    /** What the card tells is in [link], so reading it matters more than a reminder. */
    val linkFirst: Boolean,
    /** The reminder this card offers; null when there is no date after today. */
    val reminder: TodayReminder?,
    // ----
    /** The end of the quarter to engrave once, when its sales are new to you; null when there is nothing to play. */
    val engrave: LocalDate?,
    /** The closed card in one sentence, for a screen reader. */
    val spoken: String,
)

internal class TodayCompanies(
    private val companies: List<TodayCompanyView>,
    private val today: LocalDate,
    private val zone: ZoneId,
    private val fmt: Fmt,
    private val memory: TodayMemory,
    private val reminderOf: (TodayCompanyView) -> TodayReminder?,
) {
    /** What just happened first, then by the date of the next results. */
    val ordered: List<TodayCompanyView> = companies.sortedWith(
        compareByDescending<TodayCompanyView> { stateOf(it) == CardState.Arrived }
            .thenByDescending { it.news.firstOrNull()?.takeIf(::recent)?.at ?: Instant.MIN }
            .thenBy { it.nextResults?.date?.takeIf { d -> d >= today } ?: LocalDate.MAX }
            .thenBy { it.name }
    )

    fun cards(): List<CompanyCard> = ordered.map(::card)

    /** News of today or yesterday. */
    private fun recent(news: TodayNewsView): Boolean = daysAgo(news.at) <= 1L

    fun stateOf(c: TodayCompanyView): CardState {
        val sales = c.sales
        val arrived = memory.salesSince(c, today)
        return when {
            c.pending -> CardState.Reading
            sales?.last == null -> CardState.NoSales
            sales.awaiting -> CardState.Awaiting
            // The SEC's day can be ahead of the reader's: then it is negative, and still just arrived.
            arrived != null && ChronoUnit.DAYS.between(arrived, today) <= ARRIVED_DAYS -> CardState.Arrived
            else -> CardState.Waiting
        }
    }

    private fun card(c: TodayCompanyView): CompanyCard {
        val state = stateOf(c)
        val currency = c.sales?.currency ?: "USD"
        val last = c.sales?.last
        val next = c.sales?.next
        val due = c.nextResults?.takeIf { it.date >= today }
        val days = due?.let { ChronoUnit.DAYS.between(today, it.date) }
        val newest = c.news.firstOrNull()
        val out = c.lastResults?.atZone(zone)?.toLocalDate()
        fun money(v: Double) = Fmt.money(v, currency)

        val line = when (state) {
            CardState.Arrived -> SalesLine(TodayCardCopy.sales(months(last!!.start, last.end)), money(last.sales))
            CardState.Waiting, CardState.Awaiting -> next?.let { SalesLine(TodayCardCopy.sales(months(it.start, it.end)), null) }
            CardState.Reading, CardState.NoSales -> null
        }
        val yearAgo = when (state) {
            CardState.Arrived -> last?.yearAgo
            CardState.Waiting, CardState.Awaiting -> next?.yearAgo
            CardState.Reading, CardState.NoSales -> null
        }?.takeIf { it > 0 }
        val under = when {
            state == CardState.Reading -> TodayPageCopy.CARD_READING
            state == CardState.Arrived && yearAgo != null -> TodayCardCopy.yearEarlier(money(yearAgo))
            state == CardState.Awaiting -> out?.let { TodayCardCopy.outOn(TodayPageCopy.dayMonth(it)) } ?: TodayCardCopy.RESULTS_OUT
            newest != null && daysAgo(newest.at) <= 0 -> TodayPageCopy.NEWS_TODAY
            newest != null && daysAgo(newest.at) == 1L -> TodayPageCopy.NEWS_YESTERDAY
            state == CardState.Waiting && yearAgo != null -> TodayCardCopy.yearEarlier(money(yearAgo))
            newest != null -> TodayPageCopy.newsOn(fmt.shortDate(newest.at.atZone(zone).toLocalDate()))
            c.stale -> TodayCardCopy.NOT_CHECKED
            else -> TodayPageCopy.NOTHING_NEW
        }
        val justOut = state == CardState.Arrived || state == CardState.Awaiting
        val growth = c.sales?.growth?.takeIf { g -> g.any { it != null } }.orEmpty()
        val count = when {
            justOut && out == today -> TodayCardCopy.OUT
            days == 0L -> TodayPageCopy.TODAY
            days == null -> TodayCardCopy.NO_DATE.takeIf { growth.isNotEmpty() }
            justOut || days > COUNT_DAYS -> TodayPageCopy.month(due.date)
            else -> days.toString()
        }
        val caption = when {
            justOut && out == today -> TodayCardCopy.OUT_TODAY
            days == null -> TodayCardCopy.NO_DATE_YET.takeIf { growth.isNotEmpty() }
            days == 0L -> TodayPageCopy.RESULTS_DUE
            justOut -> TodayCardCopy.NEXT
            days > COUNT_DAYS -> TodayPageCopy.RESULTS_DUE
            else -> TodayCardCopy.days(days)
        }
        return CompanyCard(
            ticker = c.ticker,
            name = c.name,
            hue = companies.indexOf(c),
            seal = SealSpec(growth, petals(c.ticker)),
            state = state,
            hasNews = newest != null,
            count = count,
            countCaption = caption,
            countIsWord = count != null && count.any { !it.isDigit() },
            line = line,
            under = under,
            lead = lead(c, state),
            barsTitle = TodayCardCopy.BARS.takeIf { last == null || leadNews(c, state) != null },
            bars = last?.let { q -> bars(q, ::money) } ?: yearBars(c),
            guess = if (state == CardState.Waiting && days != 0L) guess(c, due) else null,
            outcome = outcome(c, state, out, days),
            note = memory.notes[c.ticker]?.takeIf { it.text.isNotBlank() }?.let { CardText(TodayCardCopy.note(it.changedOn?.let(TodayPageCopy::dayMonth)), it.text.trim()) },
            next = when {
                due == null -> TodayPageCopy.NEXT_UNKNOWN
                days == 0L -> TodayCardCopy.dueToday(due.confirmed)
                else -> TodayPageCopy.next(TodayPageCopy.longDay(due.date), due.confirmed)
            },
            link = if (justOut) c.resultsUrl ?: newest?.url else newest?.url,
            linkFirst = justOut || leadNews(c, state) != null,
            reminder = reminderOf(c)?.takeIf { it.day > today },
            engrave = last?.end?.takeIf { state == CardState.Arrived && memory.salesAreNew(c) },
            spoken = spoken(c, state, due, line, under, yearAgo?.let(::money)),
        )
    }

    /** The news an opened card starts with: fresh and not the results, or anything when it has no sales to tell. */
    private fun leadNews(c: TodayCompanyView, state: CardState): TodayNewsView? = c.news.firstOrNull()?.takeIf {
        state != CardState.Reading && state != CardState.Arrived &&
            (c.sales?.last == null || (!it.isResults && daysAgo(it.at) <= NEWS_LEAD_DAYS))
    }

    /** The first sentence of an opened card: what happened, or how its sales went. */
    private fun lead(c: TodayCompanyView, state: CardState): String {
        val news = leadNews(c, state)
        val last = c.sales?.last
        return when {
            state == CardState.Reading -> TodayCardCopy.STILL_READING
            news != null -> TodayCardCopy.itDid(whenAt(news.at), news.did)
            last?.growth != null && state == CardState.Awaiting -> TodayCardCopy.before(months(last.start, last.end), last.growth)
            last?.growth != null -> TodayCardCopy.grew(last.growth)
            last != null -> TodayCardCopy.sold(Fmt.money(last.sales, c.sales.currency), months(last.start, last.end))
            c.stale -> TodayCardCopy.COULD_NOT_READ
            c.lastResults != null -> TodayPageCopy.nothingSince(TodayPageCopy.dayMonth(c.lastResults.atZone(zone).toLocalDate()))
            else -> TodayPageCopy.NOTHING_THIS_WEEK
        }
    }

    private fun bars(q: TodayQuarterView, money: (Double) -> String): List<SalesBar> {
        val before = q.yearAgo?.takeIf { it > 0 && q.yearAgoStart != null && q.yearAgoEnd != null }
        return listOfNotNull(
            before?.let { SalesBar(monthsOfYear(q.yearAgoStart!!, q.yearAgoEnd!!), it, money(it)) },
            q.sales.takeIf { it > 0 }?.let { SalesBar(monthsOfYear(q.start, q.end), it, money(it)) },
        )
    }

    /** A company without quarters still has its years. */
    private fun yearBars(c: TodayCompanyView): List<SalesBar> {
        val numbers = c.keyNumbers ?: return emptyList()
        return numbers.years.takeLast(2).mapNotNull { y ->
            y.revenue?.takeIf { it > 0 }?.let { SalesBar(y.fiscalYear.toString(), it, Fmt.money(it, numbers.currency)) }
        }
    }

    private fun guess(c: TodayCompanyView, due: TodayNextResults?): GuessCard? {
        val next = c.sales?.next?.takeIf { (it.yearAgo ?: 0.0) > 0 } ?: return null
        val saved = memory.guess(c.ticker, next.end)
        // A guess that nobody can check is not offered.
        if (saved == null && !isComparable(next)) return null
        val baseline = saved?.baseline ?: c.sales.last?.growth ?: return null
        return GuessCard(
            question = TodayCardCopy.question(baseline),
            more = TodayCardCopy.more(baseline),
            less = TodayCardCopy.less(baseline),
            picked = saved?.more,
            how = when {
                saved != null -> TodayCardCopy.saved(due?.let { TodayPageCopy.dayMonth(it.date) }, due?.confirmed == true)
                due != null -> TodayCardCopy.whenResults(TodayPageCopy.longDay(due.date), due.confirmed)
                else -> TodayCardCopy.WHEN_UNKNOWN
            },
            quarterEnd = next.end,
            baseline = baseline,
        )
    }

    /** As many days as the same months a year earlier, give or take a leap day. A 14th week makes sales look bigger. */
    private fun isComparable(next: TodayNextQuarterView): Boolean {
        val start = next.yearAgoStart ?: return true
        val end = next.yearAgoEnd ?: return true
        return abs(ChronoUnit.DAYS.between(next.start, next.end) - ChronoUnit.DAYS.between(start, end)) <= SAME_LENGTH_DAYS
    }

    private fun outcome(c: TodayCompanyView, state: CardState, out: LocalDate?, days: Long?): CardText? {
        val last = c.sales?.last
        val next = c.sales?.next
        missed(c, state)?.let { return it }
        return when (state) {
            CardState.Awaiting -> {
                val guess = next?.let { memory.guess(c.ticker, it.end) }
                CardText(
                    TodayCardCopy.resultsCameOut(out?.let(TodayPageCopy::dayMonth)),
                    if (guess == null) TodayCardCopy.WAITING_FOR_REPORT else TodayCardCopy.waitingWithGuess(guess.more, guess.baseline),
                )
            }
            CardState.Arrived -> {
                val guess = memory.guess(c.ticker, last!!.end)
                if (guess == null) {
                    last.growth?.let { CardText(TodayCardCopy.NO_GUESS, TodayCardCopy.noGuess(growthBefore(c), it)) }
                } else {
                    CardText(
                        TodayCardCopy.expected(guess.more, guess.baseline, last.growth),
                        TodayCardCopy.verdict(TodayGuesses.settle(guess, last.growth)),
                    )
                }
            }
            // Everything a guess needs is there, only the weeks do not match: say why this card has none.
            CardState.Waiting -> CardText(TodayCardCopy.NO_GUESS_POSSIBLE, TodayCardCopy.NO_GUESS_POSSIBLE_HOW).takeIf {
                days != 0L && last?.growth != null && next != null && (next.yearAgo ?: 0.0) > 0 && !isComparable(next) &&
                    memory.guess(c.ticker, next.end) == null
            }
            CardState.Reading, CardState.NoSales -> null
        }
    }

    /** How a guess turned out whose results came and went while you were away: newer sales are out by now. */
    private fun missed(c: TodayCompanyView, state: CardState): CardText? {
        val sales = c.sales ?: return null
        val last = sales.last ?: return null
        val toldNow = when (state) {
            CardState.Arrived -> memory.guess(c.ticker, last.end) == null
            // Told once with the newest sales already, unless those are not seen yet either.
            CardState.Waiting -> memory.salesAreNew(c)
            else -> false
        }
        val guess = memory.missedGuess(c.ticker, last.end)?.takeIf { toldNow } ?: return null
        val growth = TodayGuesses.growthAt(sales, guess.quarterEnd)
        return CardText(
            TodayCardCopy.expected(guess.more, guess.baseline, growth, months(guess.quarterEnd.minusDays(QUARTER_DAYS), guess.quarterEnd)),
            if (growth == null) TodayCardCopy.CANNOT_CHECK else TodayCardCopy.verdict(TodayGuesses.settle(guess, growth)),
        )
    }

    /** The growth of the quarter before the newest one. */
    private fun growthBefore(c: TodayCompanyView): Double? = c.sales?.growth?.let { it.getOrNull(it.size - 2) }

    private fun spoken(c: TodayCompanyView, state: CardState, due: TodayNextResults?, line: SalesLine?, under: String, yearAgo: String?): String {
        val next = c.sales?.next
        val last = c.sales?.last
        val isOut = state == CardState.Arrived || state == CardState.Awaiting
        return listOfNotNull(
            c.name,
            due?.takeIf { !isOut }?.let { TodayCardCopy.spokenDays(ChronoUnit.DAYS.between(today, it.date), it.date, it.confirmed) },
            when (state) {
                CardState.Arrived -> TodayCardCopy.spokenSales(first(last!!.start), final(last.end), line!!.value!!)
                CardState.Waiting -> next?.let { TodayCardCopy.spokenEmpty(first(it.start), final(it.end)) }
                else -> null
            },
            under.takeIf { yearAgo == null || it != TodayCardCopy.yearEarlier(yearAgo) },
            TodayCardCopy.SPOKEN_AWAITING.takeIf { state == CardState.Awaiting },
            yearAgo?.let(TodayCardCopy::spokenYearEarlier),
            due?.takeIf { isOut }?.let { TodayCardCopy.spokenNext(it.date) },
        ).joinToString(". ") + "."
    }

    private fun daysAgo(at: Instant): Long = ChronoUnit.DAYS.between(at.atZone(zone).toLocalDate(), today)

    /** "today at 23:20", "yesterday at 23:20", "on Thursday 17 December". */
    fun whenAt(at: Instant): String = when (daysAgo(at)) {
        in Long.MIN_VALUE..0L -> TodayPageCopy.todayAt(fmt.time(at))
        1L -> TodayPageCopy.yesterdayAt(fmt.time(at))
        else -> "on ${TodayPageCopy.longDay(at.atZone(zone).toLocalDate())}"
    }

    companion object {
        /** Further away than this, a card shows the month instead of the days. */
        private const val COUNT_DAYS = 45L
        /** Sales stay "just arrived" this long. */
        private const val ARRIVED_DAYS = 7L
        private const val NEWS_LEAD_DAYS = 2L
        /** Company quarters end up to two weeks away from a month's end ("27 December"). */
        private const val EDGE_DAYS = 14L
        private const val QUARTER_DAYS = 90L
        /** Quarters this many days apart in length still compare (90 days against 92). */
        private const val SAME_LENGTH_DAYS = 3L

        /** A day in the first and in the last month that a quarter is about. */
        private fun first(start: LocalDate): LocalDate = start.plusDays(EDGE_DAYS)
        private fun final(end: LocalDate): LocalDate = end.minusDays(EDGE_DAYS)

        /** "Oct to Dec" for 28 September to 27 December. */
        fun months(start: LocalDate, end: LocalDate): String = "${TodayPageCopy.month(first(start))} to ${TodayPageCopy.month(final(end))}"

        private fun monthsOfYear(start: LocalDate, end: LocalDate) = "${months(start, end)} ${final(end).year}"

        /** 7 to 16 waves, always the same for a ticker. */
        fun petals(ticker: String): Int = 7 + ticker.fold(0) { sum, ch -> (sum * 31 + ch.code) and 0xFFFF } % 10
    }
}
