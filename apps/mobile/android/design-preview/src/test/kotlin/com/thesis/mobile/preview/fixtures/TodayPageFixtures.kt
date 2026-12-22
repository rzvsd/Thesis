package com.thesis.mobile.preview.fixtures

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.TodayParser
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.screens.TodayCalendarScreen
import com.thesis.mobile.ui.screens.TodayScreen
import com.thesis.mobile.ui.screens.TodayStoryScreen
import com.thesis.mobile.ui.today.LocalTodayClock
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import org.json.JSONObject

/** The Today page on Tue 22 Dec 2026, 20:00 in Bucharest, from an answer in the shape `GET /v1/today` sends. */
object TodayPageFixtures {
    val zone: ZoneId = ZoneId.of("Europe/Bucharest")
    val clock: Clock = Clock.fixed(Instant.parse("2026-12-22T18:00:00Z"), zone)
    val fmt = Fmt(clock, zone, is24h = true)

    private fun company(ticker: String, name: String, next: String, confirmed: Boolean, sales: String, ago: String, profit: String, news: String = "") =
        """{"ticker":"$ticker","name":"$name","pending":false,"news":[$news],"last_results":"2026-10-29T20:30:00Z",
        "next_results":{"date":"$next","confirmed":$confirmed},"key_numbers":{"currency":"USD","years":[],
        "quarter":{"period_end":"2026-09-30","revenue":$sales,"revenue_year_ago":$ago,"net_income":$profit}}}"""

    private val nvidiaNews = """{"kind":"news","did":"published news","accepted_at":"2026-12-22T14:00:00Z","url":"https://www.sec.gov/"}"""
    private val companies = listOf(
        company("JPM", "JPMorgan Chase", "2027-01-14", true, "47100000000", "42700000000", "14400000000"),
        company("NVDA", "NVIDIA", "2027-02-24", false, "57000000000", "35100000000", "31900000000", nvidiaNews),
        company("MSFT", "Microsoft", "2027-01-27", false, "77700000000", "65600000000", "27700000000"),
        company("AAPL", "Apple", "2027-01-28", false, "102500000000", "94900000000", "27500000000"),
    )

    private fun event(id: String, kind: String, start: String, short: String, title: String, text: String, extra: String = "") =
        """{"id":"$id","kind":"$kind","start":"$start","short":"$short","title":"$title","text":"$text","confirmed":true$extra}"""

    private val events = listOf(
        event("pce-1", "economy", "2026-12-23", "Prices", "US prices and spending", "How fast prices rose in November.", ""","at":"2026-12-23T13:30:00Z""""),
        event("early", "market", "2026-12-24", "Closes early", "US market closes early", "New York stops trading three hours early.", ""","at":"2026-12-24T18:00:00Z""""),
        event("xmas", "market", "2026-12-25", "Closed", "US market closed", "Christmas Day."),
        event(
            "fed-notes", "economy", "2026-12-30", "Fed notes", "Fed meeting notes",
            "The US central bank, the Fed, publishes the notes from its last meeting. It raised interest rates there.",
            ""","at":"2026-12-30T19:00:00Z","figures":{"title":"The Fed’s top interest rate","rows":[
            {"label":"Before 9 December","value":4.0,"shown":"4.00%"},{"label":"Now","value":4.25,"shown":"4.25%"},
            {"label":"Fed’s own guess, end of 2027","value":4.6,"shown":"4.6%","guess":true}]}""",
        ),
        event("newyear", "market", "2027-01-01", "Closed", "US market closed", "New Year’s Day."),
        event("ces", "world", "2027-01-06", "CES", "CES technology show", "The year’s largest technology show, in Las Vegas.", ""","end":"2027-01-09""""),
        event("jobs", "economy", "2027-01-08", "Jobs", "US jobs report", "How many people found work in December.", ""","at":"2027-01-08T13:30:00Z""""),
        event("cpi", "economy", "2027-01-13", "Prices", "US consumer prices", "How much more shopping costs than a year ago.", ""","at":"2027-01-13T13:30:00Z""""),
        event("results:JPM", "company", "2027-01-14", "JPMorgan", "JPMorgan Chase results", "The largest US bank opens the results season.",
            ""","ticker":"JPM","points":{"title":"What to look at","items":["Whether people pay back their loans.","What it expects for 2027."]}"""),
        event("davos", "world", "2027-01-18", "Davos", "World Economic Forum in Davos", "Leaders of countries and companies meet.", ""","end":"2027-01-22""""),
        event("fed", "economy", "2027-01-27", "Fed decides", "Fed interest rate decision", "The Fed says if interest rates change.", ""","at":"2027-01-27T19:00:00Z""""),
        event("results:MSFT", "company", "2027-01-27", "Microsoft", "Microsoft results", "Sales and profit of the last quarter.").replace("\"confirmed\":true", "\"confirmed\":false,\"ticker\":\"MSFT\""),
        event("results:AAPL", "company", "2027-01-28", "Apple", "Apple results", "The Christmas quarter, its largest.").replace("\"confirmed\":true", "\"confirmed\":false,\"ticker\":\"AAPL\""),
    )

    private fun parse(companies: List<String>, asOf: String = "2026-12-22T17:58:00Z"): TodayView = TodayParser.parse(
        JSONObject(
            """{"data":{"as_of":"$asOf","calendar_until":"2027-06-30","next_part":null,
            "companies":[${companies.joinToString(",")}],"events":[${events.joinToString(",")}]}}""",
        ),
    )!!

    val view = parse(companies)
    val quiet = parse(companies.map { it.replace(nvidiaNews, "") })
    val results = parse(companies.map { it.replace(nvidiaNews, nvidiaNews.replace("\"kind\":\"news\"", "\"kind\":\"results\"").replace("published news", "published its latest results")) })
    val noCompanies = parse(emptyList())
}

@Composable
fun TodayPageLocals(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalTodayClock provides TodayPageFixtures.clock, LocalFmt provides TodayPageFixtures.fmt, content = content)
}

private val Bars = PaddingValues(top = 24.dp, bottom = 16.dp)

@Composable
fun TodayPagePreview(
    view: TodayView? = TodayPageFixtures.view,
    refreshing: Boolean = false,
    failed: Boolean = false,
    reminders: Set<String> = emptySet(),
    onRefresh: () -> Unit = {},
    onOpenName: (String) -> Unit = {},
    onAddName: () -> Unit = {},
    onOpenCalendar: () -> Unit = {},
    onOpenStory: () -> Unit = {},
    onSetReminder: (TodayReminder, Boolean) -> Unit = { _, _ -> },
) = TodayPageLocals {
    TodayScreen(
        view, refreshing, failed, reminders, PaddingValues(), onRefresh, onOpenName, {}, onAddName, onOpenCalendar, onOpenStory, {}, onSetReminder,
    )
}

@Composable
fun TodayCalendarPreview(
    view: TodayView? = TodayPageFixtures.view,
    reminders: Set<String> = emptySet(),
    onSetReminder: (TodayReminder, Boolean) -> Unit = { _, _ -> },
) = TodayPageLocals { TodayCalendarScreen(view, false, reminders, PaddingValues(), {}, onSetReminder, {}) }

@Composable
fun TodayStoryPreview(
    view: TodayView? = TodayPageFixtures.view,
    reminders: Set<String> = emptySet(),
    onSetReminder: (TodayReminder, Boolean) -> Unit = { _, _ -> },
    onClose: () -> Unit = {},
    startAt: Int = 0,
) = TodayPageLocals { TodayStoryScreen(view, false, reminders, Bars, {}, onSetReminder, onClose, startAt) }
