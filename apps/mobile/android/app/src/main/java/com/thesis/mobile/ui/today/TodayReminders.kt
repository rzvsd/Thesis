package com.thesis.mobile.ui.today

import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.model.TodayView
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/** What happens to the saved reminders when Today's dates change. Pure, so it can be tested. */
object TodayReminders {
    private const val RESULTS = "results:"

    /** A results date that jumps this far is the next quarter's: this quarter's results are out. */
    private const val NEXT_QUARTER_DAYS = 45L

    /**
     * [saved] after [view] arrived: a reminder follows its date when that moves, and goes when its day has passed, when
     * the results it waited for are already out, or when its company is no longer followed. A date [view] does not name
     * (it lies beyond the calendar, or its company is still being read) stays as it was saved.
     */
    fun follow(saved: List<TodayReminder>, view: TodayView, today: LocalDate, zone: ZoneId): List<TodayReminder> {
        val known = TodayPage.reminders(view, zone)
        val followed = view.companies.map { it.ticker }.toSet()
        return saved.mapNotNull { old ->
            if (old.day < today) return@mapNotNull null
            // Today's own reminder has rung or is about to: it is not moved any more.
            if (old.day == today) return@mapNotNull old
            val company = old.id.takeIf { it.startsWith(RESULTS) }?.removePrefix(RESULTS)?.substringBefore(':')
            if (company != null && company !in followed) return@mapNotNull null
            val now = known[old.id] ?: return@mapNotNull old
            now.takeIf { it.day >= today && ChronoUnit.DAYS.between(old.day, it.day) <= NEXT_QUARTER_DAYS }
        }
    }

    /** The ids to show as "Reminder set": today's have rung, so a new date under the same id starts unset. */
    fun shown(saved: List<TodayReminder>, today: LocalDate): Set<String> = saved.filter { it.day > today }.map { it.id }.toSet()
}
