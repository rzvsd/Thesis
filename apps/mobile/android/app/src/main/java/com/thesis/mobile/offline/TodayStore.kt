package com.thesis.mobile.offline

import android.content.Context
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.StoriesParser
import com.thesis.mobile.model.StoriesView
import com.thesis.mobile.model.TodayParser
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import com.thesis.mobile.push.ShownReminders
import com.thesis.mobile.ui.today.TodayRecord
import java.time.LocalDate
import org.json.JSONArray
import org.json.JSONObject

/**
 * What this phone keeps for the Today page: the last answer of the server, the weekly stories,
 * the dates to remind of, your visits and guesses, the stories you have seen, and the lists every page starts from.
 */
class TodayStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("thesis_today", Context.MODE_PRIVATE)

    fun savePage(json: JSONObject) = prefs.edit().putString(KEY_PAGE, json.toString()).apply()

    fun loadPage(): TodayView? =
        prefs.getString(KEY_PAGE, null)?.let { raw -> runCatching { TodayParser.parse(JSONObject(raw)) }.getOrNull() }

    fun saveReminders(reminders: List<TodayReminder>) {
        val rows = JSONArray()
        reminders.forEach {
            rows.put(JSONObject().put("id", it.id).put("day", it.day.toString()).put("title", it.title).put("text", it.text))
        }
        prefs.edit().putString(KEY_REMINDERS, rows.toString()).apply()
    }

    fun loadReminders(): List<TodayReminder> = runCatching {
        val rows = JSONArray(prefs.getString(KEY_REMINDERS, null) ?: "[]")
        (0 until rows.length()).map { rows.getJSONObject(it) }.map {
            TodayReminder(it.getString("id"), LocalDate.parse(it.getString("day")), it.getString("title"), it.getString("text"))
        }
    }.getOrDefault(emptyList())

    /** Saved before anything else happens: the app may be stopped right after a message. */
    val shownReminders = ShownReminders(
        load = { prefs.getStringSet(KEY_REMINDERS_SHOWN, null).orEmpty().toSet() },
        save = { prefs.edit().putStringSet(KEY_REMINDERS_SHOWN, it).commit() }
    )

    fun saveRecord(record: TodayRecord) = prefs.edit().putString(KEY_RECORD, record.toJson().toString()).apply()

    fun loadRecord(): TodayRecord =
        prefs.getString(KEY_RECORD, null)?.let { raw -> runCatching { TodayRecord.fromJson(JSONObject(raw)) }.getOrNull() } ?: TodayRecord()

    /** Null when the server has no stories to give. */
    fun saveStories(json: JSONObject?) = prefs.edit().putString(KEY_STORIES, json?.toString()).apply()

    fun loadStories(): StoriesView? =
        prefs.getString(KEY_STORIES, null)?.let { raw -> runCatching { StoriesParser.parse(JSONObject(raw)) }.getOrNull() }

    fun saveStoriesSeen(ids: Set<String>) = prefs.edit().putStringSet(KEY_STORIES_SEEN, ids).apply()

    /** A copy: the set that the preferences give may not be changed or kept. */
    fun loadStoriesSeen(): Set<String> = prefs.getStringSet(KEY_STORIES_SEEN, null).orEmpty().toSet()

    /** The last lists of companies and Deep Dives the server gave. */
    fun saveCompanies(tickers: List<String>) = prefs.edit().putString(KEY_COMPANIES, SavedLists.encodeCompanies(tickers)).apply()
    fun loadCompanies(): List<String> = SavedLists.decodeCompanies(prefs.getString(KEY_COMPANIES, null))
    fun saveReports(reports: List<ReportHistoryItem>) = prefs.edit().putString(KEY_REPORTS, SavedLists.encodeReports(reports)).apply()
    fun loadReports(): List<ReportHistoryItem> = SavedLists.decodeReports(prefs.getString(KEY_REPORTS, null))

    fun clear() = prefs.edit().clear().apply()

    private companion object {
        const val KEY_PAGE = "page"
        const val KEY_REMINDERS = "reminders"
        const val KEY_REMINDERS_SHOWN = "reminders_shown"
        const val KEY_RECORD = "record"
        const val KEY_STORIES = "stories"
        const val KEY_STORIES_SEEN = "stories_seen"
        const val KEY_COMPANIES = "companies"
        const val KEY_REPORTS = "reports"
    }
}
