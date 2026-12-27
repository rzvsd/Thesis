package com.thesis.mobile.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.thesis.mobile.MainActivity
import com.thesis.mobile.data.SessionStore
import com.thesis.mobile.model.TodayReminder
import com.thesis.mobile.offline.TodayStore
import com.thesis.mobile.ui.copy.TodayPageCopy
import java.time.Duration
import java.time.ZoneId
import java.time.ZonedDateTime

/** Messages this phone sends itself on the morning of a date (Today, "Remind me"). No server is involved. */
object DateReminders {
    private const val CHANNEL_ID = "date_reminders"
    private const val TAG = "date_reminder"
    internal const val KEY_ID = "id"

    /** Schedules [reminder], in place of an earlier one for the same date. */
    fun schedule(context: Context, reminder: TodayReminder, now: ZonedDateTime = ZonedDateTime.now(ZoneId.systemDefault())) {
        val delay = ReminderTime.waitFor(reminder.day, now) ?: Duration.ZERO
        val request = OneTimeWorkRequestBuilder<DateReminderWorker>()
            .setInitialDelay(delay)
            .setInputData(workDataOf(KEY_ID to reminder.id))
            .addTag(TAG)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(workName(reminder.id), ExistingWorkPolicy.REPLACE, request)
    }

    /** After a change of time zone or clock: every reminder waits for the morning where the phone is now. */
    fun scheduleAll(context: Context) = TodayStore(context).loadReminders().forEach { schedule(context, it) }

    fun cancel(context: Context, id: String) {
        WorkManager.getInstance(context).cancelUniqueWork(workName(id))
    }

    fun cancelAll(context: Context) {
        WorkManager.getInstance(context).cancelAllWorkByTag(TAG)
    }

    /** Whether a message would be seen: allowed by Android and switched on in You. */
    fun canNotify(context: Context): Boolean =
        NotificationManagerCompat.from(context).areNotificationsEnabled() && SessionStore(context).areNotificationsEnabled()

    private fun workName(id: String) = "$TAG:$id"

    internal fun show(context: Context, reminder: TodayReminder) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, TodayPageCopy.REMINDER_CHANNEL, NotificationManager.IMPORTANCE_DEFAULT)
            )
        }
        val open = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("open_tab", "today")
        }
        val code = workName(reminder.id).hashCode()
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(TodayPageCopy.reminderTitle(reminder.title))
            .setContentText(reminder.text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(reminder.text))
            .setAutoCancel(true)
            .setContentIntent(
                PendingIntent.getActivity(context, code, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            )
            .build()
        manager.notify(code, notification)
    }
}

/** Android says that the time zone or the clock changed. */
class ClockChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_TIMEZONE_CHANGED || intent.action == Intent.ACTION_TIME_CHANGED) DateReminders.scheduleAll(context)
    }
}

class DateReminderWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        // The saved list decides: a reminder removed or changed since is not sent, or sent as it now reads.
        val store = TodayStore(applicationContext)
        val reminder = store.loadReminders().firstOrNull { it.id == inputData.getString(DateReminders.KEY_ID) }
        // A phone that was off on the day runs this later: "Today: ..." would then be wrong, so nothing is sent.
        val wait = reminder?.let { ReminderTime.waitFor(it.day, ZonedDateTime.now(ZoneId.systemDefault())) }
        when {
            reminder == null || wait == null -> Unit
            // The person travelled west since: the morning has not come here yet.
            wait > Duration.ZERO -> DateReminders.schedule(applicationContext, reminder)
            DateReminders.canNotify(applicationContext) && store.shownReminders.claim(reminder.id, reminder.day) ->
                DateReminders.show(applicationContext, reminder)
        }
        return Result.success()
    }
}
