package com.thesis.mobile.ui.today

import com.thesis.mobile.model.CompanyStoryView
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.ui.copy.CompanyStoryCopy
import com.thesis.mobile.ui.copy.TodayStoryCopy
import java.time.LocalDate

/*
 * The weekly company stories: what Today says about them, which pages they make and where they open. Which ones you have
 * seen stays on this phone, as a set of story ids. Pure, so it can be tested.
 */

/** What Today shows under its one-minute story. */
sealed interface StoriesInvite {
    /** The button; [fresh] stories of the newest week have not been seen. */
    data class Open(val fresh: Int) : StoriesInvite

    /** There are none yet: one line that says when. */
    data class Soon(val day: LocalDate?) : StoriesInvite
}

/** Null: nothing to say, because there is no Deep Dive or the server does not know stories yet. */
fun StoriesView.invite(seen: Set<String>, today: LocalDate): StoriesInvite? = when {
    companies <= 0 -> null
    stories.isEmpty() -> StoriesInvite.Soon(nextFrom(today))
    else -> StoriesInvite.Open(newest().count { it.id !in seen })
}

/** The page to open at: the first story of the newest week you have not seen, else the first of all. */
fun StoriesView.firstPage(seen: Set<String>): Int = newest().indexOfFirst { it.id !in seen }.coerceAtLeast(0)

/** [seen] without the stories that are gone. An answer without any story says nothing about them. */
fun StoriesView.keepSeen(seen: Set<String>): Set<String> =
    if (stories.isEmpty()) seen else stories.mapTo(mutableSetOf()) { it.id }.apply { retainAll(seen) }

/** One page for each story, and the end. [hues] gives a company its colours ([storyHues]). */
fun StoriesView.pages(today: LocalDate, hues: Map<String, Int>): List<StoryPage> {
    val newest = newest().firstOrNull()?.week
    return stories.map { story ->
        // An old copy, read without a connection weeks later, is not "this week" any more.
        val isThisWeek = story.week == newest && today < story.week.plusWeeks(1)
        StoryPage(
            StoryKind.Company,
            if (isThisWeek) CompanyStoryCopy.thisWeek(story.name) else CompanyStoryCopy.weekOf(story.name, story.week),
            story.headline,
            text = story.text,
            art = artOf(story),
            hue = hues[story.ticker] ?: 0,
            spoken = story.bars?.joinToString(", ") { CompanyStoryCopy.spokenBar(it.label, it.text) } ?: story.figure,
            key = story.id,
            company = StoryCompany(story.ticker, story.name, story.source),
        )
    } + StoryPage(
        StoryKind.End, TodayStoryCopy.DONE, CompanyStoryCopy.END, text = CompanyStoryCopy.nextOn(nextFrom(today)),
        art = StoryArt.Done(isWhole = true),
    )
}

/** A company has the colours of its card on Today; one that is not [followed] gets the next ones. */
fun StoriesView.storyHues(followed: List<String>): Map<String, Int> =
    (followed + stories.map { it.ticker }.sorted()).distinct().withIndex().associate { it.value to it.index }

private fun artOf(story: CompanyStoryView): StoryArt = when {
    story.bars != null -> StoryArt.Bars(story.bars)
    story.figure != null -> StoryArt.Numeral(story.figure)
    else -> StoryArt.Numeral(story.name.take(1).uppercase())
}

private fun StoriesView.newest(): List<CompanyStoryView> = stories.maxOfOrNull { it.week }?.let { w -> stories.filter { it.week == w } }.orEmpty()

/** A Sunday that has passed says nothing: the copy is old. */
private fun StoriesView.nextFrom(today: LocalDate): LocalDate? = nextOn?.takeIf { it >= today }
