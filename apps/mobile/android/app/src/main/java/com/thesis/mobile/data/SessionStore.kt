package com.thesis.mobile.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.thesis.mobile.BuildConfig
import com.thesis.mobile.model.AuthTokens
import com.thesis.mobile.model.LastViewedReport
import com.thesis.mobile.model.ReportOpens
import com.thesis.mobile.model.ResearchSettings
import com.thesis.mobile.security.AppLockMemory
import com.thesis.mobile.security.LeftAt
import com.thesis.mobile.ui.shell.AppearancePrefs
import java.util.UUID

class SessionStore(context: Context) : CodeStore, AppLockMemory {
    private val prefs = buildPrefs(context)

    private fun buildPrefs(context: Context): SharedPreferences {
        return runCatching {
            val masterKey = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                context,
                PREFS_NAME,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        }.getOrElse {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        }
    }

    fun saveTokens(tokens: AuthTokens) {
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, tokens.accessToken)
            .putString(KEY_REFRESH_TOKEN, tokens.refreshToken)
            .putString(KEY_ACCESS_EXPIRES_AT, tokens.accessTokenExpiresAt)
            .putString(KEY_REFRESH_EXPIRES_AT, tokens.refreshTokenExpiresAt)
            .apply()
    }

    /**
     * Also a session past its date: only the server decides that it ended (`DeviceIdentity.renew`). Dropped here, a phone
     * that was away for a month, or whose clock runs ahead, could not open its own saved pages without a connection.
     */
    fun loadTokens(): AuthTokens? {
        val access = prefs.getString(KEY_ACCESS_TOKEN, null) ?: return null
        val refresh = prefs.getString(KEY_REFRESH_TOKEN, null) ?: return null
        val accessExpires = prefs.getString(KEY_ACCESS_EXPIRES_AT, null) ?: return null
        val refreshExpires = prefs.getString(KEY_REFRESH_EXPIRES_AT, null) ?: return null
        return AuthTokens(
            accessToken = access,
            refreshToken = refresh,
            accessTokenExpiresAt = accessExpires,
            refreshTokenExpiresAt = refreshExpires
        )
    }

    fun clearTokens() {
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_ACCESS_EXPIRES_AT)
            .remove(KEY_REFRESH_EXPIRES_AT)
            .apply()
    }

    override fun loadCode(): String? = prefs.getString(KEY_RECOVERY_CODE, null)

    override fun isCodeLinked(): Boolean = prefs.getBoolean(KEY_RECOVERY_CODE_LINKED, false)

    /** `commit`, not `apply`: the code must be on disk before the server makes an ID only it can open. */
    override fun saveCode(code: String, linked: Boolean) {
        prefs.edit().putString(KEY_RECOVERY_CODE, code).putBoolean(KEY_RECOVERY_CODE_LINKED, linked).commit()
    }

    override fun clearCode() {
        prefs.edit().remove(KEY_RECOVERY_CODE).remove(KEY_RECOVERY_CODE_LINKED).commit()
    }

    /** How often this phone was asked whether to use the earlier code its backup holds; a new code starts again. */
    var earlierCodeOffers: Int
        get() = prefs.getInt(KEY_EARLIER_CODE_OFFERS, 0)
        set(value) = prefs.edit().putInt(KEY_EARLIER_CODE_OFFERS, value).apply()

    fun saveApiBaseUrl(url: String) {
        prefs.edit().putString(KEY_API_BASE_URL, url).apply()
    }

    // Release builds always use the build-time URL; the override is a debug-only tool.
    fun loadApiBaseUrl(): String =
        if (BuildConfig.DEBUG) {
            prefs.getString(KEY_API_BASE_URL, BuildConfig.API_BASE_URL).orEmpty()
        } else {
            BuildConfig.API_BASE_URL
        }

    fun saveNotificationsEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_NOTIFICATIONS_ENABLED, enabled).apply()
    }

    fun areNotificationsEnabled(): Boolean = prefs.getBoolean(KEY_NOTIFICATIONS_ENABLED, true)

    fun hasSeenWelcome(): Boolean = prefs.getBoolean(KEY_HAS_SEEN_WELCOME, false)

    fun setHasSeenWelcome(value: Boolean) {
        prefs.edit().putBoolean(KEY_HAS_SEEN_WELCOME, value).apply()
    }

    fun getInstallationId(): String {
        val existing = prefs.getString(KEY_INSTALLATION_ID, null)
        if (!existing.isNullOrBlank()) {
            return existing
        }
        val generated = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_INSTALLATION_ID, generated).apply()
        return generated
    }

    fun saveLastViewedReport(
        reportId: String,
        label: String,
        type: String,
        referenceDate: String? = null,
        atMs: Long = System.currentTimeMillis()
    ) {
        prefs.edit()
            .putString(KEY_LAST_VIEWED_REPORT_ID, reportId)
            .putString(KEY_LAST_VIEWED_LABEL, label)
            .putString(KEY_LAST_VIEWED_TYPE, type)
            .putString(KEY_LAST_VIEWED_REFERENCE_DATE, referenceDate)
            .putLong(KEY_LAST_VIEWED_TIMESTAMP, atMs)
            .apply()
    }

    fun getLastViewedReport(): LastViewedReport? {
        val reportId = prefs.getString(KEY_LAST_VIEWED_REPORT_ID, null) ?: return null
        val label = prefs.getString(KEY_LAST_VIEWED_LABEL, null) ?: return null
        val type = prefs.getString(KEY_LAST_VIEWED_TYPE, null) ?: return null
        val referenceDate = prefs.getString(KEY_LAST_VIEWED_REFERENCE_DATE, null)
        val timestamp = prefs.getLong(KEY_LAST_VIEWED_TIMESTAMP, 0L)
        
        val isOld = (System.currentTimeMillis() - timestamp) > 24 * 60 * 60 * 1000L
        if (isOld) {
            clearLastViewedReport()
            return null
        }
        
        return LastViewedReport(reportId, label, type, referenceDate, timestamp)
    }

    fun clearLastViewedReport() {
        prefs.edit()
            .remove(KEY_LAST_VIEWED_REPORT_ID)
            .remove(KEY_LAST_VIEWED_LABEL)
            .remove(KEY_LAST_VIEWED_TYPE)
            .remove(KEY_LAST_VIEWED_REFERENCE_DATE)
            .remove(KEY_LAST_VIEWED_TIMESTAMP)
            .apply()
    }

    /** Records that [reportId] was opened now (Research's "You read AAPL 2 min ago"; D-09). Returns the new map. */
    fun markReportOpened(reportId: String, atMs: Long = System.currentTimeMillis()): Map<String, Long> {
        val next = ReportOpens.record(getReportOpens(), reportId, atMs)
        prefs.edit().putString(KEY_REPORT_OPENS, ReportOpens.encode(next)).apply()
        return next
    }

    /** Report id to when it was last opened on this device (epoch ms). */
    fun getReportOpens(): Map<String, Long> = ReportOpens.decode(prefs.getString(KEY_REPORT_OPENS, null))

    fun clearReportOpens() {
        prefs.edit().remove(KEY_REPORT_OPENS).apply()
    }

    /** How the person set up the Research tools, on this phone. */
    fun getResearchSettings(): ResearchSettings = ResearchSettings.decode(prefs.getString(KEY_RESEARCH_SETTINGS, null))

    fun saveResearchSettings(value: ResearchSettings) {
        prefs.edit().putString(KEY_RESEARCH_SETTINGS, ResearchSettings.encode(value)).apply()
    }

    fun clearResearchSettings() {
        prefs.edit().remove(KEY_RESEARCH_SETTINGS).apply()
    }

    /** The question about paying is asked once per phone, whatever ID it has, and never once Deep Dives are for sale. */
    fun mayAskWouldPay(): Boolean = !prefs.getBoolean(KEY_WOULD_PAY_DONE, false)

    fun setWouldPayDone() {
        prefs.edit().putBoolean(KEY_WOULD_PAY_DONE, true).apply()
    }

    fun saveBiometricLockEnabled(enabled: Boolean) {
        // A lock that was left waiting belongs to the time before the switch.
        prefs.edit().putBoolean(KEY_BIOMETRIC_LOCK_ENABLED, enabled).remove(KEY_APP_LOCKED).apply()
    }

    fun isBiometricLockEnabled(): Boolean = prefs.getBoolean(KEY_BIOMETRIC_LOCK_ENABLED, false)

    override var isAppLocked: Boolean
        get() = prefs.getBoolean(KEY_APP_LOCKED, false)
        set(value) = prefs.edit().putBoolean(KEY_APP_LOCKED, value).apply()

    /** An older version of the app stored the clock only: that counts as away for long, so it asks once. */
    override var appLeftAt: LeftAt?
        get() = prefs.getLong(KEY_APP_BACKGROUNDED_AT_MS, 0L).takeIf { it > 0L }
            ?.let { LeftAt(it, prefs.getLong(KEY_APP_BACKGROUNDED_SINCE_BOOT_MS, Long.MAX_VALUE)) }
        set(value) = prefs.edit()
            .putLong(KEY_APP_BACKGROUNDED_AT_MS, value?.clockMs ?: 0L)
            .putLong(KEY_APP_BACKGROUNDED_SINCE_BOOT_MS, value?.sinceBootMs ?: 0L)
            .apply()

    // ---- Appearance (You > Appearance), per device

    fun loadAppearance(): AppearancePrefs = AppearancePrefs(
        themeMode = AppearancePrefs.themeModeOf(prefs.getString(KEY_THEME_MODE, null)),
        upDown = AppearancePrefs.upDownOf(prefs.getString(KEY_UP_DOWN, null)),
        reduceMotion = prefs.getBoolean(KEY_REDUCE_MOTION, false),
        namesDensity = AppearancePrefs.densityOf(prefs.getString(KEY_NAMES_DENSITY, null))
    )

    fun saveAppearance(value: AppearancePrefs) {
        prefs.edit()
            .putString(KEY_THEME_MODE, value.themeMode.name)
            .putString(KEY_UP_DOWN, value.upDown.name)
            .putBoolean(KEY_REDUCE_MOTION, value.reduceMotion)
            .putString(KEY_NAMES_DENSITY, value.namesDensity.name)
            .apply()
    }

    // ---- "Since your last visit" markers (client-only, epoch ms; 0 = never)

    fun getLastInboxVisitAtMs(): Long = prefs.getLong(KEY_LAST_INBOX_VISIT_AT, 0L)

    fun saveLastInboxVisitAtMs(value: Long) {
        prefs.edit().putLong(KEY_LAST_INBOX_VISIT_AT, value).apply()
    }

    fun getLastNamesVisitAtMs(): Long = prefs.getLong(KEY_LAST_NAMES_VISIT_AT, 0L)

    fun saveLastNamesVisitAtMs(value: Long) {
        prefs.edit().putLong(KEY_LAST_NAMES_VISIT_AT, value).apply()
    }

    /** The last submitted searches, newest first (Search, 5.27). */
    fun getRecentSearches(): List<String> =
        prefs.getString(KEY_RECENT_SEARCHES, null).orEmpty().split('\n').map { it.trim() }.filter { it.isNotEmpty() }

    fun saveRecentSearches(values: List<String>) {
        val joined = values.map { it.replace('\n', ' ').trim() }.filter { it.isNotEmpty() }.joinToString("\n")
        prefs.edit().putString(KEY_RECENT_SEARCHES, joined).apply()
    }

    /** Another ID on this phone: the visit markers belong to the old one; appearance stays with the device. */
    fun clearVisitMarkers() {
        prefs.edit().remove(KEY_LAST_INBOX_VISIT_AT).remove(KEY_LAST_NAMES_VISIT_AT).apply()
    }

    companion object {
        private const val PREFS_NAME = "thesis_mobile_prefs"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_RECENT_SEARCHES = "recent_searches"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_ACCESS_EXPIRES_AT = "access_expires_at"
        private const val KEY_REFRESH_EXPIRES_AT = "refresh_expires_at"
        private const val KEY_RECOVERY_CODE = "recovery_code"
        private const val KEY_RECOVERY_CODE_LINKED = "recovery_code_linked"
        private const val KEY_API_BASE_URL = "api_base_url"
        private const val KEY_NOTIFICATIONS_ENABLED = "notifications_enabled"
        private const val KEY_HAS_SEEN_WELCOME = "has_seen_welcome"
        private const val KEY_INSTALLATION_ID = "installation_id"
        private const val KEY_LAST_VIEWED_REPORT_ID = "last_viewed_report_id"
        private const val KEY_LAST_VIEWED_LABEL = "last_viewed_label"
        private const val KEY_LAST_VIEWED_TYPE = "last_viewed_type"
        private const val KEY_LAST_VIEWED_REFERENCE_DATE = "last_viewed_reference_date"
        private const val KEY_LAST_VIEWED_TIMESTAMP = "last_viewed_timestamp"
        private const val KEY_WOULD_PAY_DONE = "would_pay_done"
        private const val KEY_REPORT_OPENS = "report_opens"
        private const val KEY_RESEARCH_SETTINGS = "research_settings"
        private const val KEY_BIOMETRIC_LOCK_ENABLED = "biometric_lock_enabled"
        private const val KEY_APP_BACKGROUNDED_AT_MS = "app_backgrounded_at_ms"
        private const val KEY_APP_BACKGROUNDED_SINCE_BOOT_MS = "app_backgrounded_since_boot_ms"
        private const val KEY_APP_LOCKED = "app_locked"
        private const val KEY_EARLIER_CODE_OFFERS = "earlier_code_offers"
        private const val KEY_THEME_MODE = "appearance_theme_mode"
        private const val KEY_UP_DOWN = "appearance_up_down"
        private const val KEY_REDUCE_MOTION = "appearance_reduce_motion"
        private const val KEY_NAMES_DENSITY = "appearance_names_density"
        private const val KEY_LAST_INBOX_VISIT_AT = "last_inbox_visit_at_ms"
        private const val KEY_LAST_NAMES_VISIT_AT = "last_names_visit_at_ms"
    }
}
