package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodaySalesView
import com.thesis.mobile.model.TodayView
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/*
 * What this phone remembers for the Today page: when you last looked and what was there, the sales you have seen, and
 * your guesses. It never leaves the phone. Pure, so it can be tested; TodayStore keeps it.
 */

/** A guess on the growth of one quarter's sales. [baseline] is the growth it is compared with, in percent. */
data class TodayGuess(val ticker: String, val quarterEnd: LocalDate, val more: Boolean, val baseline: Double)

/** The newest quarter whose sales you have seen for a company, and the day you first saw them. */
data class SeenSales(val end: LocalDate, val on: LocalDate)

/** The note you wrote on a company, and when you last changed it. */
data class TodayNote(val text: String, val changedOn: LocalDate?)

data class TodayMemory(
    /** When your visit before this one ended; null on the first one. Stays the same during a visit. */
    val lookedAt: Instant? = null,
    /** The news that was on the page then ([newsKey]), and a mark for each company that was on it ([readKey]). */
    val seenNews: Set<String> = emptySet(),
    val seenSales: Map<String, SeenSales> = emptyMap(),
    val guesses: List<TodayGuess> = emptyList(),
    /** Your notes on companies, by ticker. They come from your account, not from this phone. */
    val notes: Map<String, TodayNote> = emptyMap(),
) {
    /** Published since you last looked. False on the first visit: then nothing is "new to you". */
    fun isUnseen(company: TodayCompanyView, news: TodayNewsView): Boolean {
        val looked = lookedAt ?: return false
        if (newsKey(company.ticker, news) in seenNews) return false
        // News can reach the page a day late, so its time alone does not decide. But a company that was not on the page
        // then (you have just added it) brings a week of old news that is not new.
        return readKey(company.ticker) in seenNews || news.at > looked
    }

    /** The guess on the quarter that ends around [end]; the end of a coming quarter is worked out and can be days off. */
    fun guess(ticker: String, end: LocalDate): TodayGuess? =
        guesses.lastOrNull { it.ticker == ticker && abs(ChronoUnit.DAYS.between(it.quarterEnd, end)) <= SAME_QUARTER_DAYS }

    /** The guess on a quarter that is over by [end], the newest one, and that you were never told about: you were away. */
    fun missedGuess(ticker: String, end: LocalDate): TodayGuess? {
        val seen = seenSales[ticker] ?: return null
        // Those from before the sales you saw last were told with them, and are gone since you saw newer ones ([salesSeen]).
        return guesses.lastOrNull { it.ticker == ticker && isLater(end, it.quarterEnd) && (!isLater(end, seen.end) || isLater(it.quarterEnd, seen.end)) }
    }

    /** With [guess] set, in place of an earlier one on the same quarter. */
    fun with(guess: TodayGuess): TodayMemory {
        val old = guess(guess.ticker, guess.quarterEnd)
        return copy(guesses = guesses.filter { it != old } + guess)
    }

    /**
     * The sales of [company] arrived since you last saw some: the page shows it once as an event. Never for a company
     * you have just added.
     */
    fun salesAreNew(company: TodayCompanyView): Boolean {
        val end = company.sales?.last?.end ?: return false
        val seen = seenSales[company.ticker] ?: return false
        return isLater(end, seen.end)
    }

    /**
     * The day [company]'s newest sales came to you: the day you first saw them, else the day they were filed. After a
     * long absence sales that are weeks old are not an event any more, unless you made a guess on them.
     */
    fun salesSince(company: TodayCompanyView, today: LocalDate): LocalDate? {
        val last = company.sales?.last ?: return null
        val seen = seenSales[company.ticker]
        val isOld = last.filed != null && ChronoUnit.DAYS.between(last.filed, today) > OLD_SALES_DAYS
        return when {
            seen == null -> last.filed
            !isLater(last.end, seen.end) -> seen.on
            isOld && guess(company.ticker, last.end) == null -> last.filed
            else -> today
        }
    }

    /** Keeps the first day: seeing the same sales again changes nothing. Guesses that were told with the sales before go. */
    fun salesSeen(ticker: String, end: LocalDate, today: LocalDate): TodayMemory {
        val seen = seenSales[ticker]
        if (seen != null && !isLater(end, seen.end)) return this
        return copy(
            seenSales = seenSales + (ticker to SeenSales(end, today)),
            guesses = guesses.filter { seen == null || it.ticker != ticker || isLater(it.quarterEnd, seen.end) },
        )
    }

    /**
     * After [view] arrived: a company seen for the first time starts with the sales it has, and what belongs to a
     * company that is no longer followed goes. Only for a complete [view] (every part read). A full answer says nothing
     * about the companies it left out, so then nothing goes.
     */
    fun follow(view: TodayView): TodayMemory {
        val followed = view.companies.map { it.ticker }.toSet()
        val started = view.companies.filter { it.ticker !in seenSales }.mapNotNull { c ->
            c.sales?.last?.let { c.ticker to SeenSales(it.end, it.filed ?: it.end) }
        }
        val isFull = view.companies.size >= SERVER_COMPANIES
        return copy(
            seenSales = seenSales.filterKeys { isFull || it in followed } + started,
            guesses = guesses.filter { isFull || it.ticker in followed },
        )
    }

    /** The memory a visit starts with: [saved] is what the last one left behind. A short break is the same visit. */
    fun visit(saved: TodayMemory, leftAt: Instant?, now: Instant): TodayMemory =
        if (leftAt != null && Duration.between(leftAt, now).abs() < SAME_VISIT) this else copy(lookedAt = saved.lookedAt, seenNews = saved.seenNews)

    /** What a visit that ends at [now] leaves behind for the next one. */
    fun left(view: TodayView?, now: Instant): TodayMemory =
        if (view == null) this
        else copy(
            lookedAt = now,
            seenNews = view.companies.filter { !it.isUnread }.flatMap { c -> c.news.map { newsKey(c.ticker, it) } + readKey(c.ticker) }.toSet(),
        )

    companion object {
        private const val SAME_QUARTER_DAYS = 45L
        /** Sales filed longer ago than this do not "arrive" any more. */
        private const val OLD_SALES_DAYS = 45L
        /** The server answers for at most this many companies. */
        private const val SERVER_COMPANIES = 30
        private val SAME_VISIT: Duration = Duration.ofMinutes(30)

        fun newsKey(ticker: String, news: TodayNewsView): String = "$ticker|${news.at.toEpochMilli()}"

        private fun readKey(ticker: String): String = "$ticker|"

        /** A later quarter, not the same one with its last day corrected. */
        private fun isLater(end: LocalDate, than: LocalDate): Boolean = ChronoUnit.DAYS.between(than, end) > SAME_QUARTER_DAYS
    }
}

/** How a guess turned out. */
enum class GuessResult { Right, Wrong, Same, NotComparable }

object TodayGuesses {
    private const val QUARTER_DAYS = 365.25 / 4

    /** The growth of the quarter that ends around [end], out of the last eight ([TodaySalesView.growth]); null when it is not there. */
    fun growthAt(sales: TodaySalesView, end: LocalDate): Double? {
        val newest = sales.last?.end ?: return null
        val back = (ChronoUnit.DAYS.between(end, newest) / QUARTER_DAYS).roundToInt()
        return sales.growth.getOrNull(sales.growth.lastIndex - back)
    }

    /** Closer to the number it was compared with than this, in tenths of a point, is "about the same". */
    private const val SAME_TENTHS = 10L

    /** [growth] is what the quarter turned out to be; null when its days do not match the year before. */
    fun settle(guess: TodayGuess, growth: Double?): GuessResult {
        if (growth == null) return GuessResult.NotComparable
        // In whole tenths: 8.2 against 7.2 is one point, which a plain subtraction makes 0.9999999999999991.
        val apart = ((growth - guess.baseline) * 10).roundToLong()
        return when {
            abs(apart) < SAME_TENTHS -> GuessResult.Same
            (apart > 0) == guess.more -> GuessResult.Right
            else -> GuessResult.Wrong
        }
    }
}
