package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayNewsView
import com.thesis.mobile.model.TodayView
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs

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
    /** The news that was on the page then ([newsKey]). */
    val seenNews: Set<String> = emptySet(),
    val seenSales: Map<String, SeenSales> = emptyMap(),
    val guesses: List<TodayGuess> = emptyList(),
    /** Your notes on companies, by ticker. They come from your account, not from this phone. */
    val notes: Map<String, TodayNote> = emptyMap(),
) {
    /** Published since you last looked. False on the first visit: then nothing is "new to you". */
    fun isUnseen(company: TodayCompanyView, news: TodayNewsView): Boolean =
        lookedAt != null && newsKey(company.ticker, news) !in seenNews

    /** The guess on the quarter that ends around [end]; the end of a coming quarter is worked out and can be days off. */
    fun guess(ticker: String, end: LocalDate): TodayGuess? =
        guesses.lastOrNull { it.ticker == ticker && abs(ChronoUnit.DAYS.between(it.quarterEnd, end)) <= SAME_QUARTER_DAYS }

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
        return end > seen.end
    }

    /** The day [company]'s newest sales came to you: the day you first saw them, else the day they were filed. */
    fun salesSince(company: TodayCompanyView, today: LocalDate): LocalDate? {
        val last = company.sales?.last ?: return null
        val seen = seenSales[company.ticker]
        return when {
            seen == null -> last.filed
            last.end > seen.end -> today
            else -> seen.on
        }
    }

    fun salesSeen(ticker: String, end: LocalDate, today: LocalDate): TodayMemory =
        copy(seenSales = seenSales + (ticker to SeenSales(end, today)))

    /**
     * After [view] arrived: a company seen for the first time starts with the sales it has, and what belongs to a
     * company that is no longer followed goes. Only for a complete [view] (every part read).
     */
    fun follow(view: TodayView): TodayMemory {
        val followed = view.companies.map { it.ticker }.toSet()
        val started = view.companies.filter { it.ticker !in seenSales }.mapNotNull { c ->
            c.sales?.last?.let { c.ticker to SeenSales(it.end, it.filed ?: it.end) }
        }
        return copy(
            seenSales = seenSales.filterKeys { it in followed } + started,
            guesses = guesses.filter { it.ticker in followed },
        )
    }

    /** The memory a visit starts with: [saved] is what the last one left behind. A short break is the same visit. */
    fun visit(saved: TodayMemory, leftAt: Instant?, now: Instant): TodayMemory =
        if (leftAt != null && Duration.between(leftAt, now) < SAME_VISIT) this else copy(lookedAt = saved.lookedAt, seenNews = saved.seenNews)

    /** What a visit that ends at [now] leaves behind for the next one. */
    fun left(view: TodayView?, now: Instant): TodayMemory =
        if (view == null) this
        else copy(lookedAt = now, seenNews = view.companies.flatMap { c -> c.news.map { newsKey(c.ticker, it) } }.toSet())

    companion object {
        private const val SAME_QUARTER_DAYS = 45L
        private val SAME_VISIT: Duration = Duration.ofMinutes(30)

        fun newsKey(ticker: String, news: TodayNewsView): String = "$ticker|${news.at.toEpochMilli()}"
    }
}

/** How a guess turned out. */
enum class GuessResult { Right, Wrong, Same, NotComparable }

object TodayGuesses {
    /** Closer to the number it was compared with than this, in points, is "about the same": neither right nor wrong. */
    private const val SAME = 1.0

    /** [growth] is what the quarter turned out to be; null when its days do not match the year before. */
    fun settle(guess: TodayGuess, growth: Double?): GuessResult = when {
        growth == null -> GuessResult.NotComparable
        abs(growth - guess.baseline) < SAME -> GuessResult.Same
        (growth > guess.baseline) == guess.more -> GuessResult.Right
        else -> GuessResult.Wrong
    }
}
