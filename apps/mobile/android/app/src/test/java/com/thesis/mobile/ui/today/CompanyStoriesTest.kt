package com.thesis.mobile.ui.today

import com.thesis.mobile.model.CompanyStoryView
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.model.StoryBarView
import com.thesis.mobile.ui.copy.CompanyStoryCopy
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CompanyStoriesTest {
    private val week = LocalDate.of(2026, 12, 27)
    private val today = LocalDate.of(2026, 12, 29)

    private fun story(ticker: String, name: String = ticker, on: LocalDate = week, figure: String? = null, bars: List<StoryBarView>? = null) =
        CompanyStoryView("$ticker:$on", on, ticker, name, "Headline of $name.", "Text.", figure, bars)

    private val two = listOf(StoryBarView("2025", 1.0, "1¢"), StoryBarView("2026", 2.0, "2¢"))
    private val view = StoriesView(
        week.plusWeeks(1), 2,
        listOf(story("AAPL", "Apple", bars = two, figure = "2¢"), story("MSFT", "Microsoft", figure = "$478.8B"), story("AAPL", "Apple", week.minusWeeks(1))),
    )

    @Test
    fun eachStoryIsAPageAndThenItEnds() {
        val pages = view.pages(today, mapOf("AAPL" to 3, "MSFT" to 0))
        assertEquals(listOf("Apple · this week", "Microsoft · this week", "Apple · week of 20 December", "Done"), pages.map { it.kicker })
        assertEquals(listOf(StoryArt.Bars(two), StoryArt.Numeral("$478.8B"), StoryArt.Numeral("A"), StoryArt.Done(true)), pages.map { it.art })
        assertEquals(listOf(3, 0, 3, null), pages.map { it.hue })
        assertEquals(listOf("2025: 1¢, 2026: 2¢", "$478.8B", null, null), pages.map { it.spoken })
        assertEquals("That is all for this week.", pages.last().headline)
        assertEquals("New stories come on Sunday 3 January.", pages.last().text)
        assertEquals(pages.size, pages.map { it.key }.toSet().size)
        assertEquals(listOf("Next story", "Next story", "Finish", "Back to Today"), pages.indices.map { questionFor(pages.getOrNull(it + 1)) })
    }

    @Test
    fun anOldCopyDoesNotSayThisWeekOrAPassedSunday() {
        val pages = view.pages(week.plusWeeks(1).plusDays(1), emptyMap())
        assertEquals("Apple · week of 27 December", pages.first().kicker)
        assertEquals("New stories come every Sunday.", pages.last().text)
        // On the Sunday itself the next ones can still be on their way.
        assertEquals("New stories come on Sunday 3 January.", view.pages(week.plusWeeks(1), emptyMap()).last().text)
    }

    @Test
    fun todayOffersTheStoriesOrSaysWhenTheyCome() {
        assertEquals(StoriesInvite.Open(2), view.invite(emptySet(), today))
        assertEquals(StoriesInvite.Open(1), view.invite(setOf("AAPL:2026-12-27"), today))
        assertEquals(StoriesInvite.Open(0), view.invite(setOf("AAPL:2026-12-27", "MSFT:2026-12-27"), today))
        assertNull(view.copy(companies = 0).invite(emptySet(), today))
        assertEquals(StoriesInvite.Soon(LocalDate.of(2027, 1, 3)), view.copy(stories = emptyList()).invite(emptySet(), today))
        assertEquals(StoriesInvite.Soon(null), view.copy(stories = emptyList(), nextOn = null).invite(emptySet(), today))
        assertNull(StoriesView(null, 0, emptyList()).invite(emptySet(), today))
    }

    @Test
    fun itOpensAtTheFirstNewStoryOfTheNewestWeek() {
        assertEquals(0, view.firstPage(emptySet()))
        assertEquals(1, view.firstPage(setOf("AAPL:2026-12-27")))
        // Only an older one is left: from the start.
        assertEquals(0, view.firstPage(setOf("AAPL:2026-12-27", "MSFT:2026-12-27")))
        assertEquals(0, view.copy(stories = emptyList()).firstPage(emptySet()))
    }

    @Test
    fun whatYouSawGoesWithItsStory() {
        assertEquals(setOf("MSFT:2026-12-27"), view.keepSeen(setOf("MSFT:2026-12-27", "MSFT:2026-11-01")))
        assertEquals(setOf("MSFT:2026-11-01"), view.copy(stories = emptyList()).keepSeen(setOf("MSFT:2026-11-01")))
    }

    @Test
    fun aCompanyHasTheColoursOfItsCard() {
        val hues = view.storyHues(listOf("JPM", "MSFT"))
        assertEquals(1, hues["MSFT"])
        assertEquals(2, hues["AAPL"])
    }

    @Test
    fun theWords() {
        assertEquals("1 new", CompanyStoryCopy.fresh(1))
        assertEquals("3 new", CompanyStoryCopy.fresh(3))
        assertEquals("Your first company stories come on Sunday 3 January.", CompanyStoryCopy.firstOn(LocalDate.of(2027, 1, 3)))
        assertEquals("Your first company stories come on Sunday.", CompanyStoryCopy.firstOn(null))
        assertEquals("Source: Yearly report (10-K), 30\u00A0October\u00A02026", CompanyStoryCopy.source("Yearly report (10-K)", LocalDate.of(2026, 10, 30)))
        assertEquals("Source: Yearly report (10-K)", CompanyStoryCopy.source("Yearly report (10-K)", null))
    }
}
