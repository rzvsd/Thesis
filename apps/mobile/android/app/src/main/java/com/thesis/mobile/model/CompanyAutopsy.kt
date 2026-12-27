package com.thesis.mobile.model

import java.time.LocalDate
import org.json.JSONArray
import org.json.JSONObject

/** When the person bought a share of a company, as they typed it. Prices are dollars for one share. */
data class SharePurchase(
    val boughtOn: LocalDate,
    val paid: Double? = null,
    val reason: String = "",
    val reasonOn: LocalDate? = null,
    val priceNow: Double? = null,
    val priceNowOn: LocalDate? = null,
)

/** What the person sends: null means "use the price of the SEC". */
data class PurchaseDraft(val boughtOn: LocalDate, val paid: Double?, val reason: String, val priceNow: Double?)

/** [typed]: by the person, else the monthly price of the SEC. */
data class AutopsyPrice(val on: LocalDate, val price: Double, val typed: Boolean)

/** The share price from a year before the purchase, on today's share count. */
data class AutopsyPath(val from: AutopsyPrice, val to: AutopsyPrice, val change: Double, val points: List<MonthPriceView>)

/** The price in two parts: what a share earns (or sells), and what people pay for each $1 of it. */
data class AutopsyMoved(val bySales: Boolean, val businessPrice: Double, val business: Double, val tag: Double)

enum class AutopsyUnit { Money, Percent, PerShare }

data class AutopsyNumber(
    val label: String,
    val unit: AutopsyUnit,
    val then: Double?,
    val now: Double?,
    /** "+12%", "-3.4 points"; empty when it cannot be worked out. */
    val change: String,
    /** Better or worse for an owner; null for about the same. */
    val good: Boolean?,
)

/** [on] null: the company does not report what is needed. */
data class SignReading(val on: Boolean?, val text: String)

data class AutopsySign(
    val title: String,
    val then: SignReading,
    val now: SignReading,
    /** The day of the report that first showed it after the purchase. */
    val cameOn: LocalDate?,
)

/** News the company gave between its reports. [times]: how often it gave news of this kind, the newest is linked. */
data class AutopsyEvent(val on: LocalDate, val title: String, val url: String?, val times: Int)

data class AutopsyReport(val period: String, val filed: LocalDate)

data class AutopsyView(
    val headline: String,
    val text: String,
    val price: AutopsyPath?,
    val moved: AutopsyMoved?,
    val currency: String,
    /** The days of the reports the two sides rest on. */
    val knownThen: AutopsyReport?,
    val knownNow: AutopsyReport?,
    val numbers: List<AutopsyNumber>,
    val signs: List<AutopsySign>,
    val reports: List<AutopsyReport>,
    val events: List<AutopsyEvent>,
    val limits: List<String>,
) {
    val signsThen: Int get() = signs.count { it.then.on == true }
    val signsKnown: Int get() = signs.count { it.then.on != null }
}

/** The AI's few sentences on the page, and one question to take along. */
data class AutopsyStory(val headline: String, val text: String, val question: String)

/** "What happened since I bought?" for one company (`GET /v1/companies/:ticker/autopsy`). */
data class CompanyAutopsyView(
    val ticker: String,
    val company: String,
    val purchase: SharePurchase?,
    val autopsy: AutopsyView?,
    val story: AutopsyStory? = null,
    /** The page has no text yet: the app asks for it. */
    val storyWaiting: Boolean = false,
    /** The days with a price from the SEC; null when there are none. */
    val pricesFrom: LocalDate? = null,
    val secUnavailable: Boolean = false,
    /** Every day the person bought it, oldest first; [purchase] is one of them. */
    val days: List<LocalDate> = listOfNotNull(purchase?.boughtOn),
)

/** What the app holds of one company's "What happened since I bought?". */
data class AutopsyPage(
    val ticker: String,
    val view: CompanyAutopsyView? = null,
    val load: CompanyLoad = CompanyLoad.Loading,
    /** Why the last load failed, in words. */
    val error: String? = null,
    /** The AI's text is on its way. */
    val isWriting: Boolean = false,
    /** The day the person asked for; null: the newest. Until it is there, [view] is still the page of another day. */
    val day: LocalDate? = null,
) {
    /** Another of the person's days is on its way, or did not come. */
    val isOtherDay: Boolean get() = day != null && view?.purchase != null && view.purchase.boughtOn != day
}

/** One line of "What came out after you bought", oldest first. */
sealed interface AutopsyMoment {
    val on: LocalDate

    data class Bought(override val on: LocalDate) : AutopsyMoment
    data class SignCame(override val on: LocalDate, val signs: List<AutopsySign>) : AutopsyMoment
    data class News(val event: AutopsyEvent) : AutopsyMoment {
        override val on get() = event.on
    }
}

/** The purchase, then everything that came later. Signs of one report stand together. */
fun AutopsyView.moments(boughtOn: LocalDate): List<AutopsyMoment> {
    val signs = signs.filter { it.cameOn != null }.groupBy { it.cameOn!! }.map { (on, list) -> AutopsyMoment.SignCame(on, list) }
    return listOf(AutopsyMoment.Bought(boughtOn)) + (signs + events.map { AutopsyMoment.News(it) }).sortedBy { it.on }
}

object CompanyAutopsyParser {

    /** The answer of `GET` and `PUT`; null when it has no ticker. Never throws. */
    fun parse(json: JSONObject?): CompanyAutopsyView? {
        val data = json?.optJSONObject("data") ?: return null
        val ticker = data.text("ticker")?.uppercase() ?: return null
        val purchase = data.optJSONObject("purchase")?.let(::purchase)
        val days = data.optJSONArray("days")
        return CompanyAutopsyView(
            ticker = ticker,
            company = data.text("company") ?: ticker,
            purchase = purchase,
            autopsy = data.optJSONObject("autopsy")?.let(::autopsy),
            story = story(data.optJSONObject("story")),
            storyWaiting = data.optBoolean("story_waiting", false),
            pricesFrom = data.optJSONObject("prices")?.day("from"),
            secUnavailable = data.optBoolean("sec_unavailable", false),
            days = ((0 until (days?.length() ?: 0)).mapNotNull { dayOf(days?.optString(it)) } + listOfNotNull(purchase?.boughtOn))
                .distinct().sorted(),
        )
    }

    /** The AI's text and whether it is still being written, from `POST .../autopsy/story`. */
    fun parseStory(json: JSONObject?): Pair<AutopsyStory?, Boolean> {
        val data = json?.optJSONObject("data")
        return story(data?.optJSONObject("story")) to (data?.optBoolean("writing", false) ?: false)
    }

    /** [replaces]: the day of the purchase that is changed; null for one more. */
    fun body(draft: PurchaseDraft, replaces: LocalDate?): JSONObject = JSONObject()
        .put("bought_on", draft.boughtOn.toString())
        .put("paid", draft.paid ?: JSONObject.NULL)
        .put("reason", draft.reason)
        .put("price_now", draft.priceNow ?: JSONObject.NULL)
        .put("replaces", replaces?.toString() ?: JSONObject.NULL)

    private fun purchase(o: JSONObject): SharePurchase? {
        return SharePurchase(
            boughtOn = o.day("bought_on") ?: return null,
            paid = o.number("paid"),
            reason = o.text("reason").orEmpty(),
            reasonOn = o.day("reason_on"),
            priceNow = o.number("price_now"),
            priceNowOn = o.day("price_now_on"),
        )
    }

    private fun autopsy(o: JSONObject): AutopsyView? {
        val verdict = o.optJSONObject("verdict") ?: return null
        return AutopsyView(
            headline = verdict.text("headline") ?: return null,
            text = verdict.text("text").orEmpty(),
            price = o.optJSONObject("price")?.let(::path),
            moved = o.optJSONObject("moved")?.let(::moved),
            currency = o.text("currency") ?: "USD",
            knownThen = o.optJSONObject("known_then")?.let(::report),
            knownNow = o.optJSONObject("known_now")?.let(::report),
            numbers = o.optJSONArray("numbers").objects().mapNotNull(::number),
            signs = o.optJSONArray("signs").objects().mapNotNull(::sign),
            reports = o.optJSONArray("reports").objects().mapNotNull(::report),
            events = o.optJSONArray("events").objects().mapNotNull(::event),
            limits = o.optJSONArray("limits").let { list -> (0 until (list?.length() ?: 0)).mapNotNull { list?.optString(it)?.ifBlank { null } } },
        )
    }

    private fun path(o: JSONObject): AutopsyPath? {
        val rows = o.optJSONArray("points")
        return AutopsyPath(
            from = o.optJSONObject("from")?.let(::price) ?: return null,
            to = o.optJSONObject("to")?.let(::price) ?: return null,
            change = o.number("change") ?: return null,
            points = (0 until (rows?.length() ?: 0)).mapNotNull { i ->
                val pair = rows?.optJSONArray(i) ?: return@mapNotNull null
                val on = dayOf(pair.optString(0)) ?: return@mapNotNull null
                pair.optDouble(1).takeIf { it.isFinite() && it > 0 }?.let { MonthPriceView(on, it) }
            }.sortedBy { it.on },
        )
    }

    private fun price(o: JSONObject): AutopsyPrice? {
        return AutopsyPrice(
            on = o.day("on") ?: return null,
            price = o.number("price")?.takeIf { it > 0 } ?: return null,
            typed = o.text("by") == "you",
        )
    }

    private fun moved(o: JSONObject): AutopsyMoved? {
        return AutopsyMoved(
            bySales = o.text("by") == "sales",
            businessPrice = o.number("business_price") ?: return null,
            business = o.number("business") ?: return null,
            tag = o.number("tag") ?: return null,
        )
    }

    private fun report(o: JSONObject): AutopsyReport? {
        return AutopsyReport(period = o.text("period") ?: return null, filed = o.day("filed") ?: return null)
    }

    private fun number(o: JSONObject): AutopsyNumber? {
        return AutopsyNumber(
            label = o.text("label") ?: return null,
            unit = when (o.text("unit")) {
                "money" -> AutopsyUnit.Money
                "percent" -> AutopsyUnit.Percent
                "per_share" -> AutopsyUnit.PerShare
                // A kind this app cannot write.
                else -> return null
            },
            then = o.number("then"),
            now = o.number("now"),
            change = o.text("change").orEmpty(),
            good = if (o.isNull("good")) null else o.optBoolean("good"),
        )
    }

    private fun sign(o: JSONObject): AutopsySign? {
        return AutopsySign(
            title = o.text("title") ?: return null,
            then = reading(o.optJSONObject("then")),
            now = reading(o.optJSONObject("now")),
            cameOn = o.day("came_on"),
        )
    }

    private fun reading(o: JSONObject?): SignReading =
        SignReading(if (o == null || o.isNull("on")) null else o.optBoolean("on"), o?.text("text").orEmpty())

    private fun event(o: JSONObject): AutopsyEvent? {
        return AutopsyEvent(
            on = o.day("on") ?: return null,
            title = o.text("title") ?: return null,
            url = o.text("url")?.takeIf { it.startsWith("https://") },
            times = o.optInt("times", 1).coerceAtLeast(1),
        )
    }

    private fun story(o: JSONObject?): AutopsyStory? {
        return AutopsyStory(
            headline = o?.text("headline") ?: return null,
            text = o.text("text") ?: return null,
            question = o.text("question") ?: return null,
        )
    }

    private fun dayOf(text: String?): LocalDate? = text?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    private fun JSONObject.day(key: String): LocalDate? = dayOf(text(key))

    private fun JSONArray?.objects(): List<JSONObject> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

    private fun JSONObject.text(key: String): String? =
        if (isNull(key)) null else optString(key, "").trim().ifBlank { null }

    private fun JSONObject.number(key: String): Double? =
        if (isNull(key)) null else optDouble(key).takeIf { it.isFinite() }
}
