package com.thesis.mobile.preview.fixtures

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.ui.geometry.Rect
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.unit.dp
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.model.TodayParser
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.ui.format.Fmt
import com.thesis.mobile.ui.format.LocalFmt
import com.thesis.mobile.ui.screens.TodayCalendarScreen
import com.thesis.mobile.ui.screens.TodayScreen
import com.thesis.mobile.ui.screens.TodayStoryScreen
import com.thesis.mobile.ui.today.LocalTodayClock
import com.thesis.mobile.ui.today.SeenSales
import com.thesis.mobile.ui.today.NewerReport
import com.thesis.mobile.ui.today.TodayGuess
import com.thesis.mobile.ui.today.TodayMemory
import com.thesis.mobile.ui.today.TodayNote
import com.thesis.mobile.ui.today.TodayPage
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.json.JSONObject

/**
 * The Today page on Wed 23 Dec 2026, 09:36 in Bucharest, from an answer in the shape `GET /v1/today` sends. The sales
 * and dates are real ones; the news and what "you" did are made up.
 */
object TodayPageFixtures {
    val zone: ZoneId = ZoneId.of("Europe/Bucharest")
    val clock: Clock = Clock.fixed(Instant.parse("2026-12-23T07:36:00Z"), zone)
    val fmt = Fmt(clock, zone, is24h = true)

    private class Co(
        val ticker: String, val name: String, val results: String, val sure: Boolean,
        val last: List<String>, val ago: List<String>, val sales: Double, val before: Double,
        val next: List<String>, val nextAgo: List<String>, val nextBefore: Double, val growth: String,
    )

    private val jpm = Co(
        "JPM", "JPMorgan", "2027-01-14", true, listOf("2026-07-01", "2026-09-30"), listOf("2025-07-01", "2025-09-30"), 50.2, 46.4,
        listOf("2026-10-01", "2026-12-31"), listOf("2025-10-01", "2025-12-31"), 45.8, "4,7,5,9,7,10,28,8.2",
    )
    private val msft = Co(
        "MSFT", "Microsoft", "2027-01-27", false, listOf("2026-07-01", "2026-09-30"), listOf("2025-07-01", "2025-09-30"), 92.3, 77.7,
        listOf("2026-10-01", "2026-12-31"), listOf("2025-10-01", "2025-12-31"), 81.3, "12,13,18,18,17,18,18,18.8",
    )
    private val aapl = Co(
        "AAPL", "Apple", "2027-01-28", false, listOf("2026-06-28", "2026-09-26"), listOf("2025-06-29", "2025-09-27"), 114.5, 102.5,
        listOf("2026-09-27", "2026-12-26"), listOf("2025-09-28", "2025-12-27"), 143.8, "4,5,10,8,16,17,14,11.7",
    )
    private val nvda = Co(
        "NVDA", "NVIDIA", "2027-02-24", false, listOf("2026-07-27", "2026-10-25"), listOf("2025-07-28", "2025-10-26"), 115.8, 57.0,
        listOf("2026-10-26", "2027-01-31"), listOf("2025-10-27", "2026-01-25"), 68.1, "78,69,56,62,73,85,90,103.2",
    )

    private fun quarter(at: List<String>, ago: List<String>, before: Double?) =
        """"start":"${at[0]}","end":"${at[1]}","year_ago":${before?.times(1e9)},"year_ago_start":"${ago[0]}","year_ago_end":"${ago[1]}""""

    private fun company(c: Co, news: String = "", sales: String = sales(c), results: String = c.results, sure: Boolean = c.sure, last: String = "2026-10-29T20:30:00Z", extra: String = "") =
        """{"ticker":"${c.ticker}","name":"${c.name}","pending":false,"news":[$news],"last_results":"$last","results_url":"https://www.sec.gov/${c.ticker}",
        "next_results":{"date":"$results","confirmed":$sure},"key_numbers":{"currency":"USD","years":[],"quarter":null},"sales":$sales$extra}"""

    private fun sales(c: Co, awaiting: Boolean = false) =
        """{"currency":"USD","last":{${quarter(c.last, c.ago, c.before)},"sales":${c.sales * 1e9},"growth":${c.growth.substringAfterLast(',')},"filed":"2026-10-29"},
        "next":{${quarter(c.next, c.nextAgo, c.nextBefore)}},"awaiting":$awaiting,"growth":[${c.growth}]}"""

    private fun news(kind: String, did: String, at: String) = """{"kind":"$kind","did":"$did","accepted_at":"$at","url":"https://www.sec.gov/n"}"""
    private val nvidiaNews = news("news", "told investors about a change among its directors or top managers", "2026-12-22T21:20:00Z")

    private fun event(id: String, kind: String, start: String, short: String, title: String, text: String, weight: Double, tag: String? = null, extra: String = "") =
        """{"id":"$id","kind":"$kind","start":"$start","short":"$short","title":"$title","text":"$text","confirmed":true,"weight":$weight,"tag":${tag?.let { "\"$it\"" }}$extra}"""

    private fun results(c: Co, start: String = c.results, sure: Boolean = c.sure) =
        """{"id":"results:${c.ticker}","kind":"company","start":"$start","short":"${c.name} results","title":"${c.name} results",
        "text":"${c.name} tells how much it sold and earned in the last three months.","confirmed":$sure,"ticker":"${c.ticker}","weight":0.95,"tag":"${c.name}"}"""

    private val shared = listOf(
        event("pce:2026-12-23", "economy", "2026-12-23", "US prices", "US prices and spending",
            "How fast prices rose in November, and how much people spent. The US central bank, the Fed, watches this number closely when it sets interest rates.", 0.62, "Inflation", ""","at":"2026-12-23T13:30:00Z""""),
        event("early-close:2026-12-24", "market", "2026-12-24", "Market shuts early", "US market closes early", "New York stops trading three hours before its usual time.", 0.16, null, ""","at":"2026-12-24T18:00:00Z""""),
        event("closed:2026-12-25", "market", "2026-12-25", "Market closed", "US market closed", "No trading in New York: Christmas Day. It opens again on Monday 28 December.", 0.16),
        event(
            "fed-notes:2026-12-30", "economy", "2026-12-30", "Fed notes", "Fed meeting notes",
            "The US central bank, the Fed, raised its interest rate on 9 December. These notes show what its members said there, and can hint at the next decision on 27 January.",
            0.6, "Fed notes",
            ""","at":"2026-12-30T19:00:00Z","figures":{"title":"The Fed’s interest rate, top of its range","rows":[
            {"label":"Before 9 December","value":4.0,"shown":"4.00%"},{"label":"After","value":4.25,"shown":"4.25%"}]}""",
        ),
        event("closed:2027-01-01", "market", "2027-01-01", "Market closed", "US market closed", "No trading in New York: New Year’s Day. It opens again on Monday 4 January.", 0.16),
        event("openings:2027-01-05", "economy", "2027-01-05", "Job openings", "US job openings", "How many jobs companies were trying to fill in November.", 0.4, null, ""","at":"2027-01-05T15:00:00Z""""),
        event("ces:2027-01-06", "world", "2027-01-06", "CES tech show", "CES, the big technology show", "Technology companies from all over the world show their new products in Las Vegas.", 0.75, "CES", ""","end":"2027-01-09""""),
        event("jobs:2027-01-08", "economy", "2027-01-08", "Jobs report", "US jobs report", "How many jobs were added in December and how many people are out of work.", 0.7, "Jobs", ""","at":"2027-01-08T13:30:00Z""""),
        event("cpi:2027-01-13", "economy", "2027-01-13", "Consumer prices", "US consumer prices", "How much more people paid in December for food, rent, fuel and everything else.", 0.66, "Inflation", ""","at":"2027-01-13T13:30:00Z""""),
        event("ppi:2027-01-14", "economy", "2027-01-14", "Producer prices", "US producer prices", "What companies were paid for their goods and services in December.", 0.4, null, ""","at":"2027-01-14T13:30:00Z""""),
        event("closed:2027-01-18", "market", "2027-01-18", "Market closed", "US market closed", "No trading in New York: Martin Luther King Day. It opens again on Tuesday 19 January.", 0.16),
        event("davos:2027-01-18", "world", "2027-01-18", "Davos", "Davos, the World Economic Forum", "Heads of state and of large companies meet in Switzerland for a week.", 0.9, "Davos",
            ""","end":"2027-01-22","points":{"title":"What they will talk about","items":["Growth and jobs that reach more people","Staying in control as AI spreads"]}"""),
        event("fed:2027-01-26", "economy", "2027-01-27", "Fed decides on rates", "Fed decides on interest rates",
            "The US central bank, the Fed, meets for two days. The decision comes on the second day at 14:00 New York time. Higher rates make loans dearer for people and companies.", 1.0, "Fed", ""","at":"2027-01-27T19:00:00Z""""),
        event("gdp:2027-01-28", "economy", "2027-01-28", "US growth", "US growth, prices and spending", "How much the US economy grew in the last three months of 2026.", 0.55, null, ""","at":"2027-01-28T13:30:00Z""""),
        event("ecb:2027-02-04", "economy", "2027-02-04", "ECB decides on rates", "European Central Bank decides on interest rates", "The decision for the countries that use the euro.", 0.6, "ECB", ""","at":"2027-02-04T13:15:00Z""""),
        event("jobs:2027-02-05", "economy", "2027-02-05", "Jobs report", "US jobs report", "How many jobs were added in January.", 0.7, "Jobs", ""","at":"2027-02-05T13:30:00Z""""),
    )
    private val events = shared + listOf(results(jpm), results(msft), results(aapl))

    private fun parse(companies: List<String>, events: List<String> = this.events, asOf: String = "2026-12-23T07:35:00Z"): TodayView = TodayParser.parse(
        JSONObject(
            """{"data":{"as_of":"$asOf","calendar_until":"2027-06-30","next_part":null,
            "companies":[${companies.joinToString(",")}],"events":[${events.joinToString(",")}]}}""",
        ),
    )!!

    /** NVIDIA had news yesterday evening. */
    val view = parse(listOf(company(jpm), company(nvda, nvidiaNews), company(msft), company(aapl)))
    val quiet = parse(listOf(company(jpm), company(nvda), company(msft), company(aapl)))
    val noCompanies = parse(emptyList(), shared)
    val oneCompany = parse(listOf(company(msft)), shared + results(msft))

    /** Every state in which something is missing, and long names. */
    val gaps = parse(
        listOf(
            company(jpm, sales = "null"),
            """{"ticker":"SAP","name":"SAP","pending":false,"stale":true,"news":[],"last_results":null,"next_results":null,"key_numbers":null,"sales":null}""",
            """{"ticker":"PM","name":"Philip Morris International","pending":true,"news":[],"last_results":null,"next_results":null,"key_numbers":null,"sales":null}""",
            company(aapl).replace("[4,5,10,8", "[4,null,-10,8"),
        ),
        shared + results(aapl),
    )

    /** Twelve companies: the page shows six cards and the way to the rest. */
    val many = parse(
        listOf(jpm, nvda, msft, aapl).flatMap { c ->
            listOf(company(c), company(c).replace("\"${c.ticker}\"", "\"${c.ticker}B\"").replace("\"${c.name}\"", "\"${c.name} Two\""), company(c).replace("\"${c.ticker}\"", "\"${c.ticker}C\"").replace("\"${c.name}\"", "\"${c.name} Three\""))
        },
    )

    // ---- Results day: Wednesday 27 January 2027, 23:20. The sales are made up.
    val resultsClock: Clock = Clock.fixed(Instant.parse("2027-01-27T21:20:00Z"), zone)
    private val msftOut = """{"currency":"USD","last":{${quarter(msft.next, msft.nextAgo, 81.3)},"sales":98400000000,"growth":21.0,"filed":"2027-01-27"},
        "next":{"start":"2027-01-01","end":"2027-03-31","year_ago":83000000000,"year_ago_start":"2026-01-01","year_ago_end":"2026-03-31"},"awaiting":false,"growth":[13,18,18,17,18,18,18.8,21.0]}"""

    /** Microsoft's results are out with its sales; JPMorgan's are out, but its full report is not. */
    val results = parse(
        listOf(
            company(jpm, sales = sales(jpm, awaiting = true), results = "2027-04-13", sure = false, last = "2027-01-14T12:00:00Z"),
            company(nvda),
            company(msft, news("results", "published its latest results", "2027-01-27T21:05:00Z"), msftOut, "2027-04-28", false, "2027-01-27T21:05:00Z"),
            company(aapl),
        ),
        shared.filter { "2027-01-2" in it || "2027-02" in it } + results(aapl) +
            """{"id":"results:MSFT:2027-01-27","kind":"company","start":"2027-01-27","at":"2027-01-27T21:05:00Z","short":"Microsoft results","title":"Microsoft results",
            "text":"Microsoft published its results.","confirmed":true,"ticker":"MSFT","weight":0.95,"tag":"Microsoft"}""",
        "2027-01-27T21:19:00Z",
    )

    // ---- What the phone remembers
    private val lookedAt = Instant.parse("2026-12-22T19:40:00Z")
    private fun seen(vararg end: Pair<String, String>) = end.associate { (t, d) -> t to SeenSales(LocalDate.parse(d), LocalDate.parse("2026-10-30")) }

    /** You looked yesterday at 21:40, and wrote a note on JPMorgan. */
    val memory = TodayMemory(
        lookedAt = lookedAt,
        seenSales = seen("JPM" to "2026-09-30", "MSFT" to "2026-09-30", "AAPL" to "2026-09-26", "NVDA" to "2026-10-25"),
        notes = mapOf("JPM" to TodayNote("Watch if people still pay back their loans.", LocalDate.of(2026, 12, 3))),
    )

    /** The same on results day, with a guess on Microsoft. */
    val resultsMemory = memory.copy(
        lookedAt = Instant.parse("2027-01-27T07:10:00Z"),
        guesses = listOf(TodayGuess("MSFT", LocalDate.of(2026, 12, 31), more = true, baseline = 18.8)),
    )
}

@Composable
fun TodayPageLocals(clock: Clock = TodayPageFixtures.clock, content: @Composable () -> Unit) {
    val fmt = Fmt(clock, TodayPageFixtures.zone, is24h = true)
    CompositionLocalProvider(LocalTodayClock provides clock, LocalFmt provides fmt, content = content)
}

/** The page model of [view] at [clock], for renders of one part of the page. */
fun todayPage(view: TodayView = TodayPageFixtures.view, memory: TodayMemory = TodayPageFixtures.memory, clock: Clock = TodayPageFixtures.clock) =
    TodayPage(view, clock.instant(), TodayPageFixtures.zone, Fmt(clock, TodayPageFixtures.zone, is24h = true), memory)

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
    onOpenStory: (Rect?) -> Unit = {},
    onSetReminder: (TodayReminder, Boolean) -> Unit = { _, _ -> },
    memory: TodayMemory = TodayPageFixtures.memory,
    onGuess: (TodayGuess) -> Unit = {},
    onSalesSeen: (String, LocalDate) -> Unit = { _, _ -> },
    clock: Clock = TodayPageFixtures.clock,
    onOpenPulse: () -> Unit = {},
    onOpenWeek: () -> Unit = {},
    onOpenPressure: () -> Unit = {},
    pressure: String? = "Normal",
    stories: StoriesView? = null,
    storiesSeen: Set<String> = emptySet(),
    onOpenStories: (Rect?) -> Unit = {},
    newerReports: List<NewerReport> = emptyList(),
) = TodayPageLocals(clock) {
    TodayScreen(
        view, refreshing, failed, reminders, PaddingValues(), onRefresh, onOpenName, {}, onAddName, onOpenCalendar, onOpenStory, onOpenPulse,
        onOpenWeek, onOpenPressure, onSetReminder, pressure, memory, onGuess, onSalesSeen, stories, storiesSeen, onOpenStories, newerReports,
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
    memory: TodayMemory = TodayPageFixtures.memory,
    clock: Clock = TodayPageFixtures.clock,
) = TodayPageLocals(clock) { TodayStoryScreen(view, false, reminders, Bars, {}, onSetReminder, onClose, startAt, memory) }
