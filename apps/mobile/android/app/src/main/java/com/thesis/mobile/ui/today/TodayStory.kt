package com.thesis.mobile.ui.today

import com.thesis.mobile.model.StoryBarView
import com.thesis.mobile.model.StorySourceView
import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.model.TodayEventKind
import com.thesis.mobile.model.TodayEventView
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.ui.copy.CompanyStoryCopy
import com.thesis.mobile.ui.copy.TodayPageCopy
import com.thesis.mobile.ui.copy.TodayStoryCopy
import com.thesis.mobile.ui.format.Fmt
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/*
 * "Today in one minute": which pages the story has, what each says and what its drawing shows. Pure, so every sentence
 * can be tested; the screens only draw it.
 */

/** [Company] and [End] are the pages of the weekly company stories (CompanyStories.kt), which use the same pager. */
enum class StoryKind { Today, Companies, Date, Ahead, Done, Company, End }

data class StoryPage(
    val kind: StoryKind,
    /** Above the headline: the date, or what the page is about. */
    val kicker: String,
    val headline: String,
    /** The line before [text] that says when; only on the date to remember. */
    val moment: String? = null,
    val text: String,
    val art: StoryArt,
    /** The company whose colours the page has ([CompanyCard.hue]); null: the page's own. */
    val hue: Int? = null,
    /** The reminder the page offers. */
    val reminder: TodayReminder? = null,
    /** What the drawing says, for a screen reader; null when it only decorates. */
    val spoken: String? = null,
    /** Tells the pages of one story apart. */
    val key: String = kind.name,
    /** The company a weekly story is about; null on every other page. */
    val company: StoryCompany? = null,
)

/** Where a company's story leads: its page, and the report it was made from. */
data class StoryCompany(val ticker: String, val name: String, val source: StorySourceView?)

/** What a page's drawing needs to know. */
sealed interface StoryArt {
    /** A calm sea, the sun coming up and a small boat. */
    data object Sea : StoryArt

    /** A company's seal, with a new ring when its results are out. */
    data class Seal(val seal: SealSpec, val isNew: Boolean) : StoryArt

    /** A number or a letter, large and hatched. */
    data class Numeral(val text: String) : StoryArt

    /** Today in the middle and the nearest companies around it, the soonest first. */
    data class Orbit(val bodies: List<OrbitBody>) : StoryArt

    /** The five weekdays of the busiest week. */
    data class Week(val columns: List<WeekColumn>) : StoryArt

    /** A few numbers side by side; one below zero hangs under the line. */
    data class Bars(val bars: List<StoryBarView>) : StoryArt

    /** A seal that turns into place, and a tick when nothing is missing. */
    data class Done(val isWhole: Boolean) : StoryArt
}

/**
 * [mark] is the number of days, or a month when it is far away. [ring] counts from the middle; companies with results
 * on the same day share one, so "the closer to the middle, the sooner" stays true.
 */
data class OrbitBody(val name: String, val mark: String, val ring: Int, val hue: Int, val petals: Int, val confirmed: Boolean)

/** [share] is its height, 0 to 1 against the busiest day; [names] from top to bottom. */
data class WeekColumn(val weekday: String, val day: String, val share: Float, val names: List<String>)

/** Up to five pages; one that has nothing to say is left out. */
fun TodayPage.story(reminders: Set<String> = emptySet()): List<StoryPage> {
    val letter = letter()
    val companies = companiesPage(letter)
    val date = datePage(letter, told = companies?.first)
    return listOfNotNull(todayPage(letter), companies?.second, date?.second, aheadPage(date?.first), donePage(reminders))
}

/** What leads from the page before to [page]; null: there is no next page. */
fun questionFor(page: StoryPage?): String = when (page?.kind) {
    StoryKind.Companies -> if (page.kicker == TodayStoryCopy.COMPANY) TodayStoryCopy.TO_COMPANY else TodayStoryCopy.TO_COMPANIES
    StoryKind.Date -> TodayStoryCopy.TO_DATE
    StoryKind.Ahead -> TodayStoryCopy.TO_AHEAD
    StoryKind.Done, StoryKind.End -> TodayStoryCopy.TO_DONE
    StoryKind.Company -> CompanyStoryCopy.NEXT
    StoryKind.Today, null -> TodayStoryCopy.BACK_TO_TODAY
}

// ---- 1. Today

private fun TodayPage.todayPage(letter: TodayLetter): StoryPage {
    val cards = cards()
    val told = letter.news.firstOrNull { it.ticker != null }?.ticker
    val lead = when (letter.mood) {
        LetterMood.News, LetterMood.Results -> cards.firstOrNull { it.ticker == told }
        // Only when the headline is about it.
        LetterMood.Date -> cards.firstOrNull { c -> letter.headline in listOf(true, false).map { TodayPageCopy.resultsToday(c.name, it) } }
        LetterMood.Quiet -> null
    }
    val results = letter.mood == LetterMood.Results
    val news = letter.news.joinToString("") { it.text }.trim()
    val sold = if (results && lead?.state == CardState.Arrived) soldText(lead.ticker) else null
    val text = when {
        // The number says it better than "published its latest results"; other companies' news keeps its sentences.
        sold != null -> "$sold ${newsOfOthers(letter)}".trim()
        results && lead?.state == CardState.Awaiting -> "$news ${TodayStoryCopy.SALES_COME_LATER}"
        else -> news
    }
    return StoryPage(
        StoryKind.Today, TodayPageCopy.longDay(today), letter.headline, text = text,
        art = when {
            lead == null -> StoryArt.Sea
            // Its sales are not known by quarter, so it has no seal: its first letter stands for it.
            lead.seal.growth.isEmpty() -> StoryArt.Numeral(lead.name.take(1).uppercase())
            else -> StoryArt.Seal(lead.seal, isNew = results)
        },
        hue = lead?.hue,
    )
}

/** "It sold $98.4B from Oct to Dec, against $81.3B a year earlier. That is 21% more." */
private fun TodayPage.soldText(ticker: String): String? {
    val sales = view.companies.firstOrNull { it.ticker == ticker }?.sales ?: return null
    val last = sales.last ?: return null
    val money = Fmt.money(last.sales, sales.currency)
    val months = TodayCompanies.months(last.start, last.end)
    val before = last.yearAgo?.takeIf { it > 0 }
    // Without a growth the two quarters are not of the same length, so they are not compared.
    if (before == null || last.growth == null) return TodayStoryCopy.sold(money, months)
    val change = BigDecimal.valueOf(last.growth).setScale(0, RoundingMode.HALF_UP).toInt()
    return TodayStoryCopy.sold(money, months, Fmt.money(before, sales.currency), change)
}

/** The letter's sentences about companies after the first; empty when there is only one. */
private fun newsOfOthers(letter: TodayLetter): String {
    val second = letter.news.withIndex().filter { it.value.ticker != null }.drop(1).firstOrNull()?.index ?: return ""
    return letter.news.drop(second).joinToString("") { it.text }.trim()
}

// ---- 2. Your companies

private const val ORBITS = 4
/** Further away than this, a disc shows the month instead of the days. */
private const val COUNT_DAYS = 45L

private class Due(val company: TodayCompanyView, val hue: Int, val date: LocalDate, val days: Long, val confirmed: Boolean)

/** The page, and the day of results that its headline tells of. */
private fun TodayPage.companiesPage(letter: TodayLetter): Pair<LocalDate, StoryPage>? {
    val due = view.companies.mapIndexedNotNull { i, c ->
        c.nextResults?.takeIf { it.date >= today }?.let { Due(c, i, it.date, ChronoUnit.DAYS.between(today, it.date), it.confirmed) }
    }.sortedWith(compareBy({ it.days }, { it.company.name }))
    if (due.isEmpty()) return null
    val shown = due.take(ORBITS)
    val rings = shown.map { it.days }.distinct()
    val alone = view.companies.size == 1
    // The first day that the page before has not told already.
    val (day, headline) = due.groupBy { it.date }.map { (date, group) ->
        val names = group.map { it.company.name }
        val sure = group.all { it.confirmed }
        date to when {
            date == today -> TodayStoryCopy.today(names, sure)
            alone -> TodayStoryCopy.onlyOne(names.single())
            else -> TodayStoryCopy.next(names, sure)
        }
    }.firstOrNull { it.second != letter.headline } ?: return null
    val text = if (alone) {
        due.single().let { TodayStoryCopy.onlyOneWhen(TodayPageCopy.longDay(it.date), it.days, it.confirmed) }
    } else {
        listOfNotNull(
            TodayStoryCopy.nearest(ORBITS).takeIf { due.size > ORBITS },
            TodayStoryCopy.ORBIT_DAYS.takeIf { shown.first().days <= COUNT_DAYS },
            TodayStoryCopy.ORBIT_CLOSER.takeIf { rings.size > 1 },
            when {
                shown.all { it.confirmed } -> null
                shown.none { it.confirmed } -> TodayStoryCopy.ORBIT_ALL_EXPECTED
                else -> TodayStoryCopy.ORBIT_SOME_EXPECTED
            },
        ).joinToString(" ")
    }
    return day to StoryPage(
        StoryKind.Companies, if (alone) TodayStoryCopy.COMPANY else TodayPageCopy.COMPANIES, headline, text = text,
        art = StoryArt.Orbit(
            shown.map {
                val mark = if (it.days <= COUNT_DAYS) it.days.toString() else TodayPageCopy.month(it.date)
                OrbitBody(it.company.name, mark, rings.indexOf(it.days), it.hue, TodayCompanies.petals(it.company.ticker), it.confirmed)
            },
        ),
        spoken = shown.joinToString(", ") {
            TodayStoryCopy.spokenNext(it.company.name, it.days, TodayPageCopy.dayMonth(it.date), it.confirmed, counted = it.days <= COUNT_DAYS)
        },
    )
}

// ---- 3. The date to remember

/** After this many days a date counts half as much as today: a big one far away does not hide what comes next week. */
private const val HALF_LIFE = 14f
private const val TEXT_MAX = 190

/** [told] is the day of results that the page before was about. */
private fun TodayPage.datePage(letter: TodayLetter, told: LocalDate?): Pair<TodayEventView, StoryPage>? {
    val ahead = view.events.filter { it.kind != TodayEventKind.Market && isAhead(it) }
    val telling = ahead.filter { (it.kind == TodayEventKind.Economy || it.kind == TodayEventKind.World) && it.firstDay(zone) > today }
        .maxByOrNull { weightOf(it) / (1f + ChronoUnit.DAYS.between(today, it.firstDay(zone)) / HALF_LIFE) }
    val event = telling ?: ahead.sortedWith(compareBy({ it.firstDay(zone) }, { it.at ?: Instant.MAX })).firstOrNull { e ->
        val day = e.firstDay(zone)
        if (e.kind == TodayEventKind.Company) day != told && (day > today || letter.mood != LetterMood.Date)
        else letter.headline != TodayPageCopy.eventToday(e.title)
    } ?: return null
    return event to StoryPage(
        StoryKind.Date, TodayStoryCopy.DATE, event.title.sentence(),
        moment = whenLong(event),
        text = wholeSentences(event.text, TEXT_MAX),
        art = StoryArt.Numeral(event.firstDay(zone).dayOfMonth.toString()),
        reminder = reminder(event),
    )
}

private fun String.sentence(): String = if (isEmpty() || last() in ".?!") this else "$this."

/** As many whole sentences of [text] as fit in [max] signs, and always the first: never cut in the middle of one. */
internal fun wholeSentences(text: String, max: Int): String {
    val clean = text.trim()
    var end = 0
    var from = 0
    while (true) {
        val stop = SentenceEnd.find(clean, from)?.range?.first?.plus(1) ?: clean.length
        // "U.S. Steel": a full stop after a single capital does not end a sentence.
        if (stop < clean.length && stop >= 2 && clean[stop - 1] == '.' && clean[stop - 2].isUpperCase()) {
            from = stop
            continue
        }
        if (end > 0 && stop > max) break
        end = stop
        from = stop
        if (stop >= clean.length) break
    }
    return clean.substring(0, end)
}

private val SentenceEnd = Regex("[.?!](?=\\s+[\\p{Lu}\\d“])")

// ---- 4. Further ahead

/** Names above one column; more are counted. */
private const val COLUMN_NAMES = 3

/** [told] is the date the page before was about: a week with nothing else in it has nothing to add. */
private fun TodayPage.aheadPage(told: TodayEventView?): StoryPage? {
    val week = busyWeek()?.takeIf { w -> w.days.any { d -> d.events.any { it.id != told?.id } } } ?: return null
    val names = week.names.replaceFirstChar { it.uppercase() }
    val full = week.days.indices.filter { week.days[it].events.isNotEmpty() }
    val inARow = full.size in 2..3 && full.last() - full.first() == full.size - 1
    return StoryPage(
        StoryKind.Ahead, TodayStoryCopy.AHEAD, week.title,
        text = if (inARow) TodayStoryCopy.inARow(names, full.size) else names.sentence(),
        art = StoryArt.Week(
            week.days.map { d ->
                val tags = namesOn(d).sortedWith(compareBy({ it.first.kind != TodayEventKind.Company }, { -weightOf(it.first) }))
                    .map { TodayStoryCopy.columnName(it.second) }
                val shown = if (tags.size > COLUMN_NAMES) tags.take(COLUMN_NAMES - 1) + TodayStoryCopy.moreNames(tags.size - COLUMN_NAMES + 1) else tags
                WeekColumn(TodayPageCopy.weekday(d.day), d.day.dayOfMonth.toString(), week.share(d), shown)
            },
        ),
        spoken = full.joinToString(". ") { i -> TodayPageCopy.dayWith(TodayPageCopy.longDay(week.days[i].day), week.days[i].events.map { it.title }) },
    )
}

// ---- 5. Done

private fun TodayPage.donePage(reminders: Set<String>): StoryPage {
    val set = remindersAhead(reminders)
    val reading = view.companies.filter { it.pending }
    val unchecked = view.companies.filter { it.stale }
    val missing = listOfNotNull(
        TodayStoryCopy.stillReading(reading.singleOrNull()?.name).takeIf { reading.isNotEmpty() },
        TodayPageCopy.couldNotCheck(unchecked.singleOrNull()?.name).takeIf { unchecked.isNotEmpty() },
        datesEnded,
    )
    return StoryPage(
        StoryKind.Done, TodayStoryCopy.DONE, if (missing.isEmpty()) TodayStoryCopy.UP_TO_DATE else TodayStoryCopy.ALL_FOR_NOW,
        text = (missing + listOfNotNull(ending(), TodayStoryCopy.reminders(set).takeIf { set > 0 })).joinToString(" "),
        art = StoryArt.Done(isWhole = missing.isEmpty()),
    )
}
