package com.thesis.mobile.network

import android.os.Build
import com.thesis.mobile.BuildConfig
import com.thesis.mobile.model.AuthTokens
import com.thesis.mobile.model.AlertLedgerItemView
import com.thesis.mobile.model.CheckDraft
import com.thesis.mobile.model.AutopsyStory
import com.thesis.mobile.model.CompanyAutopsyParser
import com.thesis.mobile.model.CompanyAutopsyView
import com.thesis.mobile.model.CompanyChecksParser
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.model.CompanyFactsParser
import com.thesis.mobile.model.CompanyFactsView
import com.thesis.mobile.model.BeforeYouBuyParser
import com.thesis.mobile.model.BeforeYouBuyView
import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.model.DeepDiveQuestion
import com.thesis.mobile.model.CompanyInsidersParser
import com.thesis.mobile.model.CompanyInsidersView
import com.thesis.mobile.model.CompanyPricesParser
import com.thesis.mobile.model.CompanyPricesView
import com.thesis.mobile.model.ConvictionEvidenceRefView
import com.thesis.mobile.model.ConvictionInsightCardView
import com.thesis.mobile.model.ConvictionInsightFindingView
import com.thesis.mobile.model.ConvictionJournalEntryView
import com.thesis.mobile.model.ConvictionThesisSnapshotView
import com.thesis.mobile.model.DeepDiveReportView
import com.thesis.mobile.model.EvidenceView
import com.thesis.mobile.model.EightChecksParser
import com.thesis.mobile.model.HoldingView
import com.thesis.mobile.model.HoldingsImportResultView
import com.thesis.mobile.model.ScoreBoard
import com.thesis.mobile.model.HoldingsImportRowErrorView
import com.thesis.mobile.model.JobStatus
import com.thesis.mobile.model.NoteTrailEntry
import com.thesis.mobile.model.NotificationPreferenceView
import com.thesis.mobile.model.BriefingContextView
import com.thesis.mobile.model.OppositeCasePointView
import com.thesis.mobile.model.OppositeCaseReportView
import com.thesis.mobile.model.MarketTapeParser
import com.thesis.mobile.model.NamePriceBoard
import com.thesis.mobile.model.NamePriceParser
import com.thesis.mobile.model.PeriodChoices
import com.thesis.mobile.model.PeriodChoicesParser
import com.thesis.mobile.model.PulseReportView
import com.thesis.mobile.model.PurchaseDraft
import com.thesis.mobile.model.ReportNoteView
import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.ScenarioOverridesView
import com.thesis.mobile.model.ScenarioShockParser
import com.thesis.mobile.model.ScenarioStressImpactView
import com.thesis.mobile.model.ScenarioStressRouteView
import com.thesis.mobile.model.ScenarioStressRuleSuggestionView
import com.thesis.mobile.model.ScenarioStressRunHeaderView
import com.thesis.mobile.model.ScenarioStressRunView
import com.thesis.mobile.model.ScenarioStressTemplateView
import com.thesis.mobile.model.ScenarioResultView
import com.thesis.mobile.model.SectionView
import com.thesis.mobile.model.MacroPast
import com.thesis.mobile.model.MacroPastPoint
import com.thesis.mobile.model.SentimentSnapshotView
import com.thesis.mobile.model.SentimentSubScoreView
import com.thesis.mobile.model.ThesisMonitorSnapshotView
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.model.UserProfileView
import com.thesis.mobile.model.WarRoomView
import com.thesis.mobile.model.ReportViewMapper
import com.thesis.mobile.model.WarRoomViewMapper
import com.thesis.mobile.model.WhatChangedParser
import com.thesis.mobile.model.WhatChangedView
import com.thesis.mobile.ui.copy.ProductCopy
import com.thesis.mobile.ui.shell.DeepDiveKey
import com.thesis.mobile.ui.shell.OfferPreview
import com.thesis.mobile.ui.shell.RestoredPurchase
import com.thesis.mobile.ui.shell.restoredPurchase
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.time.LocalDate

class ProductApiClient {
    // Every call says which version of the app is asking, and a 426 answer turns on the update page (D15).
    private val client = OkHttpClient.Builder()
        .addInterceptor { chain ->
            val request = chain.request().newBuilder()
                .header(AppVersionGate.HEADER, BuildConfig.VERSION_CODE.toString())
                .build()
            chain.proceed(request).also { AppVersionGate.onStatus(it.code) }
        }
        .build()
    /**
     * The phone's connection went or came back. The ones kept open for the next call are dead then, and each would cost
     * a call its whole time limit. Not for the main thread.
     */
    fun forgetConnections() = client.connectionPool.evictAll()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    /**
     * A session for this phone's recovery code. [create] makes the ID when the server does not know the code; without
     * it an unknown code is a 404 (`recovery_code_unknown`), so a mistyped code never opens an empty desk.
     */
    suspend fun deviceSession(baseUrl: String, code: String, create: Boolean): AuthTokens =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("code", code).put("create", create)
            parseTokens(requestJson(baseUrl, "POST", "/auth/device", body = body))
        }

    /** Turns the signed-in email account into the ID behind [code]: same data, no email. Answers new tokens. */
    suspend fun linkDevice(baseUrl: String, accessToken: String, code: String): AuthTokens =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("code", code)
            parseTokens(requestJson(baseUrl, "POST", "/auth/device/link", accessToken = accessToken, body = body))
        }

    /** Deletes everything the server holds for this phone's ID, and the ID. */
    suspend fun deleteAccount(baseUrl: String, accessToken: String) {
        withContext(Dispatchers.IO) { requestJson(baseUrl, "DELETE", "/v1/account", accessToken = accessToken) }
    }

    suspend fun refresh(baseUrl: String, refreshToken: String): AuthTokens =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("refresh_token", refreshToken)
            parseTokens(requestJson(baseUrl, "POST", "/auth/refresh", body = body))
        }

    suspend fun updateDeviceToken(
        baseUrl: String,
        accessToken: String,
        deviceToken: String?,
        installationId: String,
        platform: String = "android"
    ) =
        withContext(Dispatchers.IO) {
            val body = JSONObject()
                .put("device_token", deviceToken)
                .put("installation_id", installationId)
                .put("platform", platform)
            requestJson(
                baseUrl,
                "POST",
                "/notifications/device-token",
                accessToken = accessToken,
                body = body
            )
        }

    suspend fun getNotificationPreferences(
        baseUrl: String,
        accessToken: String
    ): List<NotificationPreferenceView> = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "GET",
            "/v1/user/notification-preferences",
            accessToken = accessToken
        )
        parseNotificationPreferences(json)
    }

    suspend fun updateNotificationPreference(
        baseUrl: String,
        accessToken: String,
        notificationType: String,
        enabled: Boolean
    ): List<NotificationPreferenceView> = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put(
                "preferences",
                JSONArray().put(
                    JSONObject()
                        .put("type", notificationType)
                        .put("enabled", enabled)
                )
            )
        val json = requestJson(
            baseUrl,
            "PUT",
            "/v1/user/notification-preferences",
            accessToken = accessToken,
            body = body
        )
        parseNotificationPreferences(json)
    }

    suspend fun getAlertLedger(
        baseUrl: String,
        accessToken: String,
        category: String? = null,
        limit: Int = 50
    ): List<AlertLedgerItemView> = withContext(Dispatchers.IO) {
        val query = buildString {
            append("/v1/user/alerts?limit=$limit")
            if (!category.isNullOrBlank()) {
                append("&category=${urlEncode(category)}")
            }
        }
        val json = requestJson(
            baseUrl,
            "GET",
            query,
            accessToken = accessToken
        )
        val rows = json.optJSONArray("data") ?: JSONArray()
        (0 until rows.length()).mapNotNull { index ->
            mapAlertLedgerItem(rows.optJSONObject(index))
        }
    }

    suspend fun submitAlertFeedback(
        baseUrl: String,
        accessToken: String,
        alertId: String,
        feedback: String
    ): AlertLedgerItemView = withContext(Dispatchers.IO) {
        val body = JSONObject().put("feedback", feedback)
        val json = requestJson(
            baseUrl,
            "POST",
            "/v1/user/alerts/${urlEncode(alertId)}/feedback",
            accessToken = accessToken,
            body = body
        )
        mapAlertLedgerItem(json.optJSONObject("data"))
            ?: throw ProductApiException(500, "Alert feedback response was missing expected fields.")
    }

    suspend fun muteAlert(
        baseUrl: String,
        accessToken: String,
        alertId: String
    ): AlertLedgerItemView = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "POST",
            "/v1/user/alerts/${urlEncode(alertId)}/mute",
            accessToken = accessToken,
            body = JSONObject()
        )
        mapAlertLedgerItem(json.optJSONObject("data"))
            ?: throw ProductApiException(500, "Alert mute response was missing expected fields.")
    }

    suspend fun getWarRoom(
        baseUrl: String,
        accessToken: String,
        warRoomId: String
    ): WarRoomView = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "GET",
            "/v1/research/war-room/${urlEncode(warRoomId)}",
            accessToken = accessToken
        )
        WarRoomViewMapper.mapWarRoomView(json)
            ?: throw ProductApiException(500, "War Room response was missing expected fields.")
    }

    suspend fun searchTickers(baseUrl: String, accessToken: String, query: String): List<TickerSearchItem> =
        withContext(Dispatchers.IO) {
            val json = requestJson(
                baseUrl,
                "GET",
                "/tickers/search?q=${urlEncode(query)}",
                accessToken = accessToken
            )
            val data = json.optJSONArray("data") ?: JSONArray()
            (0 until data.length()).mapNotNull { index ->
                data.optJSONObject(index)?.let { row ->
                    TickerSearchItem(
                        symbol = row.optString("symbol"),
                        companyName = row.optString("company_name"),
                        exchange = row.optString("exchange")
                    )
                }
            }
        }

    suspend fun createDeepDiveJob(baseUrl: String, accessToken: String, dive: DeepDiveKey): JobStatus =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("ticker", dive.ticker).putOpt("period", dive.period)
            parseJobStatus(requestJson(baseUrl, "POST", "/jobs", accessToken = accessToken, body = body))
        }

    /** The years and quarters of [ticker] that a Deep Dive can be made for. */
    suspend fun getDeepDivePeriods(baseUrl: String, accessToken: String, ticker: String): PeriodChoices =
        withContext(Dispatchers.IO) {
            val path = "/v1/companies/${urlEncode(ticker)}/periods"
            PeriodChoicesParser.parse(requestJson(baseUrl, "GET", path, accessToken = accessToken))
                ?: throw ProductApiException(500, "Periods response was missing expected fields.")
        }

    /** What the buying screen says about [dive]. */
    suspend fun getDeepDiveOfferPreview(baseUrl: String, accessToken: String, dive: DeepDiveKey): OfferPreview =
        withContext(Dispatchers.IO) {
            val path = "/v1/purchases/deep-dive/${urlEncode(dive.ticker)}" + dive.period?.let { "?period=$it" }.orEmpty()
            val data = requestJson(baseUrl, "GET", path, accessToken = accessToken).getJSONObject("data")
            val tests = data.getJSONObject("tests")
            val before = data.optJSONObject("sales_before")
            OfferPreview(
                ticker = data.getString("ticker"),
                company = data.getString("company"),
                failed = tests.getInt("on"),
                unknown = tests.getInt("unknown"),
                currency = data.getString("currency"),
                sales = data.optDouble("sales").takeIf { it.isFinite() },
                profitPer100 = data.optDouble("profit_per_100").takeIf { it.isFinite() }?.toInt(),
                salesBefore = before?.getDouble("value"),
                salesBeforeYears = before?.getInt("years"),
                period = dive.period,
                fiscalYear = data.optInt("fiscal_year").takeIf { it > 0 },
                questions = DeepDiveQuestion.listFrom(data),
                hasValueEstimate = (data.opt("value_estimate") as? Boolean)
            )
        }

    /** Hands a Google Play purchase to the server: true when it is paid, false while Google waits for the money. */
    suspend fun recordDeepDivePurchase(
        baseUrl: String,
        accessToken: String,
        dive: DeepDiveKey,
        token: String,
        product: DeepDiveProduct
    ): Boolean =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("ticker", dive.ticker).putOpt("period", dive.period)
                .put("purchase_token", token).put("product", product.id)
            val json = requestJson(baseUrl, "POST", "/v1/purchases/deep-dive", accessToken = accessToken, body = body)
            json.optJSONObject("data")?.optString("status") == "paid"
        }

    /** Moves the purchase of Google's order [order] to this phone's ID: what it paid for. */
    suspend fun restoreDeepDivePurchase(baseUrl: String, accessToken: String, ticker: String, order: String): RestoredPurchase =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("ticker", ticker).put("order_number", order)
            restoredPurchase(
                ticker,
                requestJson(baseUrl, "POST", "/v1/purchases/deep-dive/restore", accessToken = accessToken, body = body)
            )
        }

    /** The server's answer to `GET /v1/purchases/deep-dive/:ticker`, only to learn whether Deep Dives are for sale. */
    suspend fun askDeepDiveSales(baseUrl: String, accessToken: String, ticker: String) {
        withContext(Dispatchers.IO) {
            requestJson(baseUrl, "GET", "/v1/purchases/deep-dive/${urlEncode(ticker)}", accessToken = accessToken)
        }
    }

    suspend fun getJobStatus(baseUrl: String, accessToken: String, jobId: String): JobStatus =
        withContext(Dispatchers.IO) {
            parseJobStatus(requestJson(baseUrl, "GET", "/jobs/$jobId", accessToken = accessToken))
        }

    suspend fun getDeepDiveReport(baseUrl: String, accessToken: String, reportId: String): DeepDiveReportView =
        withContext(Dispatchers.IO) {
            val json = requestJson(baseUrl, "GET", "/reports/$reportId", accessToken = accessToken)
            ReportViewMapper.mapAnalysisReport(json)
        }

    suspend fun getReportNote(
        baseUrl: String,
        accessToken: String,
        reportId: String
    ): ReportNoteView? = withContext(Dispatchers.IO) {
        runCatching {
            val json = requestJson(baseUrl, "GET", "/v1/reports/$reportId/note", accessToken = accessToken)
            ReportViewMapper.mapReportNote(json)
        }.getOrElse { error ->
            if (error is ProductApiException && error.code == 404 && error.errorCode == "note_not_found") {
                null
            } else {
                throw error
            }
        }
    }

    /** [baseUpdatedAt]: the `updated_at` of the note this text replaces, null for none; 409 `note_changed` when it is newer by now. */
    suspend fun saveReportNote(
        baseUrl: String,
        accessToken: String,
        reportId: String,
        content: String,
        baseUpdatedAt: String?
    ): ReportNoteView = withContext(Dispatchers.IO) {
        val body = noteBody(content, baseUpdatedAt)
        val json = requestJson(
            baseUrl,
            "PUT",
            "/v1/reports/$reportId/note",
            accessToken = accessToken,
            body = body
        )
        ReportViewMapper.mapReportNote(json)
            ?: throw ProductApiException(500, "Note response was missing expected fields.")
    }

    /** Key numbers and filings of any company the server knows (404 `ticker_not_found` otherwise). */
    suspend fun getCompany(baseUrl: String, accessToken: String, ticker: String): CompanyFactsView =
        withContext(Dispatchers.IO) {
            CompanyFactsParser.parse(requestJson(baseUrl, "GET", "/v1/companies/$ticker", accessToken = accessToken))
                ?: throw ProductApiException(500, "Company response was missing expected fields.")
        }

    /** One share price a month; null when the server has none to show. */
    suspend fun getCompanyPrices(baseUrl: String, accessToken: String, ticker: String): CompanyPricesView? =
        withContext(Dispatchers.IO) {
            CompanyPricesParser.parse(requestJson(baseUrl, "GET", "/v1/companies/$ticker/prices", accessToken = accessToken))
        }

    /** The free part of "Before you buy"; null for a company without yearly numbers (404). */
    suspend fun getBeforeYouBuy(baseUrl: String, accessToken: String, ticker: String): BeforeYouBuyView? =
        withContext(Dispatchers.IO) {
            val json = try {
                requestJson(baseUrl, "GET", "/v1/companies/$ticker/before-you-buy", accessToken = accessToken)
            } catch (error: ProductApiException) {
                if (error.code == 404) return@withContext null else throw error
            }
            BeforeYouBuyParser.parse(json) ?: throw ProductApiException(500, "Before you buy response was missing expected fields.")
        }

    /** The person's last Deep Dive on [ticker] against its newest report; null when nothing is newer. */
    suspend fun getWhatChanged(baseUrl: String, accessToken: String, ticker: String): WhatChangedView? =
        withContext(Dispatchers.IO) {
            WhatChangedParser.parse(requestJson(baseUrl, "GET", "/v1/companies/${urlEncode(ticker)}/what-changed", accessToken = accessToken))
        }

    /** What the company's bosses bought and sold; ask again while it says that it is still reading. */
    suspend fun getCompanyInsiders(baseUrl: String, accessToken: String, ticker: String): CompanyInsidersView =
        withContext(Dispatchers.IO) {
            CompanyInsidersParser.parse(requestJson(baseUrl, "GET", "/v1/companies/$ticker/insiders", accessToken = accessToken))
                ?: throw ProductApiException(500, "Boss trades response was missing expected fields.")
        }

    /** The user's own checks on the company, with the newest number of everything that can be checked. */
    suspend fun getCompanyChecks(baseUrl: String, accessToken: String, ticker: String): CompanyChecksView =
        withContext(Dispatchers.IO) {
            companyChecks(requestJson(baseUrl, "GET", "/v1/companies/$ticker/checks", accessToken = accessToken))
        }

    /** Replaces the user's checks on the company by [checks]; an empty list removes them all. */
    suspend fun saveCompanyChecks(baseUrl: String, accessToken: String, ticker: String, checks: List<CheckDraft>): CompanyChecksView =
        withContext(Dispatchers.IO) {
            val body = CompanyChecksParser.body(checks)
            companyChecks(requestJson(baseUrl, "PUT", "/v1/companies/$ticker/checks", accessToken = accessToken, body = body))
        }

    /** What happened to the person's purchase of [ticker] on [day], or to the newest; without one yet, its `purchase` is null. */
    suspend fun getCompanyAutopsy(baseUrl: String, accessToken: String, ticker: String, day: LocalDate?): CompanyAutopsyView =
        withContext(Dispatchers.IO) {
            companyAutopsy(requestJson(baseUrl, "GET", autopsyPath(ticker, day), accessToken = accessToken))
        }

    /** Saves a purchase of [ticker]: in place of the one of the day [replaces], or as one more. */
    suspend fun savePurchase(
        baseUrl: String,
        accessToken: String,
        ticker: String,
        draft: PurchaseDraft,
        replaces: LocalDate?,
    ): CompanyAutopsyView = withContext(Dispatchers.IO) {
        val body = CompanyAutopsyParser.body(draft, replaces)
        companyAutopsy(requestJson(baseUrl, "PUT", autopsyPath(ticker, null), accessToken = accessToken, body = body))
    }

    suspend fun deletePurchase(baseUrl: String, accessToken: String, ticker: String, day: LocalDate) {
        withContext(Dispatchers.IO) { requestJson(baseUrl, "DELETE", autopsyPath(ticker, day), accessToken = accessToken) }
    }

    /** Has the AI tell the page of [day] in a few sentences; the second value: it is still being written. */
    suspend fun askAutopsyStory(baseUrl: String, accessToken: String, ticker: String, day: LocalDate): Pair<AutopsyStory?, Boolean> =
        withContext(Dispatchers.IO) {
            CompanyAutopsyParser.parseStory(requestJson(baseUrl, "POST", autopsyPath(ticker, day, "/story"), accessToken = accessToken))
        }

    private fun autopsyPath(ticker: String, day: LocalDate?, tail: String = ""): String =
        "/v1/companies/$ticker/autopsy$tail" + (day?.let { "?day=$it" } ?: "")

    private fun companyAutopsy(json: JSONObject): CompanyAutopsyView =
        CompanyAutopsyParser.parse(json) ?: throw ProductApiException(500, "Purchase response was missing expected fields.")

    private fun companyChecks(json: JSONObject): CompanyChecksView =
        CompanyChecksParser.parse(json) ?: throw ProductApiException(500, "Checks response was missing expected fields.")

    /** The Today page's data, as sent: the phone keeps a copy. [part]: see [com.thesis.mobile.model.TodayView.nextPart]. */
    suspend fun getToday(baseUrl: String, accessToken: String, part: Int): JSONObject =
        withContext(Dispatchers.IO) { requestJson(baseUrl, "GET", "/v1/today?part=$part", accessToken = accessToken) }

    /** The weekly company stories, as sent: the phone keeps a copy. An older server answers 404. */
    suspend fun getStories(baseUrl: String, accessToken: String): JSONObject =
        withContext(Dispatchers.IO) { requestJson(baseUrl, "GET", "/v1/stories", accessToken = accessToken) }

    /** The user's note on the company; its text is empty when there is none. */
    suspend fun getCompanyNote(baseUrl: String, accessToken: String, ticker: String): NoteTrailEntry =
        withContext(Dispatchers.IO) {
            companyNote(requestJson(baseUrl, "GET", "/v1/companies/$ticker/note", accessToken = accessToken))
        }

    private fun noteBody(content: String, baseUpdatedAt: String?): JSONObject =
        JSONObject().put("content", content).put("base_updated_at", baseUpdatedAt ?: JSONObject.NULL)

    /** Saves the user's note on the company; an empty [content] removes it. [baseUpdatedAt] as in [saveReportNote]. */
    suspend fun saveCompanyNote(baseUrl: String, accessToken: String, ticker: String, content: String, baseUpdatedAt: String?): NoteTrailEntry =
        withContext(Dispatchers.IO) {
            val body = noteBody(content, baseUpdatedAt)
            companyNote(requestJson(baseUrl, "PUT", "/v1/companies/$ticker/note", accessToken = accessToken, body = body))
        }

    /** Every company note of the user, newest first. */
    suspend fun getCompanyNotes(baseUrl: String, accessToken: String): List<NoteTrailEntry> =
        withContext(Dispatchers.IO) {
            CompanyFactsParser.parseNotes(requestJson(baseUrl, "GET", "/v1/notes", accessToken = accessToken))
        }

    private fun companyNote(json: JSONObject): NoteTrailEntry =
        CompanyFactsParser.parseNote(json) ?: throw ProductApiException(500, "Note response was missing expected fields.")

    /**
     * Asks the server once more whether it still wants a newer app (D15). The answer itself is not used: the
     * interceptor reads its status, and a call that worked takes the update page away. A failed call changes nothing.
     */
    suspend fun checkAppVersion(baseUrl: String) {
        withContext(Dispatchers.IO) { runCatching { requestJson(baseUrl, "GET", "/health") } }
    }

    /**
     * Settings > Report a problem: sends [message] to the people who run Thesis, with the app and Android version so a
     * problem can be found. There are no accounts, so nothing else says who wrote it.
     */
    suspend fun sendAppMessage(baseUrl: String, accessToken: String, message: String) {
        withContext(Dispatchers.IO) {
            val body = JSONObject()
                .put("message", message.trim())
                .put("source_surface", "settings")
                .put("app_version", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
                .put("os_version", "Android ${Build.VERSION.RELEASE}")
            requestJson(baseUrl, "POST", "/v1/feedback/app", accessToken = accessToken, body = body)
        }
    }

    suspend fun submitReportFeedback(
        baseUrl: String,
        accessToken: String,
        reportId: String,
        ticker: String?,
        code: String,
        sourceSurface: String,
        message: String? = null,
        severity: String = "normal"
    ): String = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("report_id", reportId)
            .put("code", code)
            .put("source_surface", sourceSurface)
            .put("severity", severity)
        if (!ticker.isNullOrBlank()) {
            body.put("ticker", ticker.trim().uppercase())
        }
        if (!message.isNullOrBlank()) {
            body.put("message", message.trim())
        }

        val json = requestJson(
            baseUrl,
            "POST",
            "/v1/feedback/report",
            accessToken = accessToken,
            body = body
        )
        json.optJSONObject("data")?.optString("feedback_id").orEmpty()
    }

    suspend fun getScenarioStressTemplates(
        baseUrl: String,
        accessToken: String
    ): List<ScenarioStressTemplateView> = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "GET",
            "/v1/scenarios/templates",
            accessToken = accessToken
        )
        val rows = json.optJSONArray("data") ?: JSONArray()
        (0 until rows.length()).mapNotNull { index ->
            mapScenarioStressTemplate(rows.optJSONObject(index))
        }
    }

    suspend fun runScenarioStress(
        baseUrl: String,
        accessToken: String,
        scenarioId: String,
        asOf: String? = null,
        /** The size of the shock; null runs the scenario at its usual size. */
        shock: Double? = null,
        /** The companies to test; empty runs on every followed name. */
        tickers: List<String> = emptyList()
    ): ScenarioStressRunView = withContext(Dispatchers.IO) {
        val body = JSONObject()
            .put("scenario_id", scenarioId)
        if (shock != null) body.put("shock", shock)
        if (tickers.isNotEmpty()) body.put("tickers", JSONArray(tickers))
        if (!asOf.isNullOrBlank()) {
            body.put("as_of", asOf.trim())
        }

        val json = requestJson(
            baseUrl,
            "POST",
            "/v1/scenarios/runs",
            accessToken = accessToken,
            body = body
        )
        mapScenarioStressRun(json)
            ?: throw ProductApiException(500, "Scenario stress run response was missing expected fields.")
    }

    suspend fun getScenarioStressRun(
        baseUrl: String,
        accessToken: String,
        scenarioRunId: String
    ): ScenarioStressRunView = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "GET",
            "/v1/scenarios/runs/${urlEncode(scenarioRunId)}",
            accessToken = accessToken
        )
        mapScenarioStressRun(json)
            ?: throw ProductApiException(500, "Scenario stress run detail response was missing expected fields.")
    }

    suspend fun runScenario(
        baseUrl: String,
        accessToken: String,
        reportId: String,
        overrides: ScenarioOverridesView
    ): ScenarioResultView = withContext(Dispatchers.IO) {
        val payload = JSONObject()
        val overrideJson = JSONObject()
        overrides.projectionYears?.let { overrideJson.put("projection_years", it) }
        overrides.terminalGrowthRate?.let { overrideJson.put("terminal_growth_rate", it) }
        overrides.wacc?.let { overrideJson.put("wacc", it) }
        payload.put("overrides", overrideJson)

        val json = requestJson(
            baseUrl,
            "POST",
            "/v1/reports/$reportId/scenario",
            accessToken = accessToken,
            body = payload
        )
        ReportViewMapper.mapScenarioResult(json)
            ?: throw ProductApiException(500, "Scenario response was missing expected fields.")
    }

    suspend fun getConvictionTimeline(
        baseUrl: String,
        accessToken: String,
        ticker: String? = null,
        limit: Int = 20
    ): List<ConvictionJournalEntryView> = withContext(Dispatchers.IO) {
        val path = buildString {
            append("/v1/conviction/timeline?limit=$limit")
            if (!ticker.isNullOrBlank()) {
                append("&ticker=${urlEncode(ticker)}")
            }
        }
        val json = requestJson(baseUrl, "GET", path, accessToken = accessToken)
        val rows = json.optJSONArray("data") ?: JSONArray()
        (0 until rows.length()).mapNotNull { index ->
            mapConvictionJournalEntry(rows.optJSONObject(index))
        }
    }

    suspend fun getConvictionInsights(
        baseUrl: String,
        accessToken: String,
        limit: Int = 5
    ): List<ConvictionInsightCardView> = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "GET",
            "/v1/conviction/insights?limit=$limit",
            accessToken = accessToken
        )
        val rows = json.optJSONArray("data") ?: JSONArray()
        (0 until rows.length()).mapNotNull { index ->
            mapConvictionInsightCard(rows.optJSONObject(index))
        }
    }

    suspend fun getOppositeCase(
        baseUrl: String,
        accessToken: String,
        reportId: String
    ): OppositeCaseReportView? = withContext(Dispatchers.IO) {
        runCatching {
            val json = requestJson(
                baseUrl,
                "GET",
                "/v1/reports/${urlEncode(reportId)}/opposite-case",
                accessToken = accessToken
            )
            mapOppositeCaseReport(json.optJSONObject("data"))
        }.getOrElse { error ->
            if (error is ProductApiException && error.code == 404 && error.errorCode == "opposite_case_not_found") {
                null
            } else {
                throw error
            }
        }
    }

    suspend fun createOppositeCase(
        baseUrl: String,
        accessToken: String,
        reportId: String
    ): OppositeCaseReportView = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "POST",
            "/v1/reports/${urlEncode(reportId)}/opposite-case",
            accessToken = accessToken,
            body = JSONObject()
        )
        mapOppositeCaseReport(json.optJSONObject("data"))
            ?: throw ProductApiException(500, "Opposite-case response was missing expected fields.")
    }

    suspend fun getLatestPulse(baseUrl: String, accessToken: String): PulseReportView =
        withContext(Dispatchers.IO) {
            parsePulseReport(requestJson(baseUrl, "GET", "/pulse/latest", accessToken = accessToken))
        }

    suspend fun getPulseByDate(baseUrl: String, accessToken: String, date: String): PulseReportView =
        withContext(Dispatchers.IO) {
            parsePulseReport(
                requestJson(
                    baseUrl,
                    "GET",
                    "/pulse/${date.trim()}",
                    accessToken = accessToken
                )
            )
        }

    suspend fun getLatestPulsePdf(baseUrl: String, accessToken: String): ByteArray =
        withContext(Dispatchers.IO) {
            requestBytes(baseUrl, "/pulse/latest/export/pdf", accessToken)
        }

    suspend fun getPulsePdfByDate(baseUrl: String, accessToken: String, date: String): ByteArray =
        withContext(Dispatchers.IO) {
            requestBytes(baseUrl, "/pulse/${urlEncode(date.trim())}/export/pdf", accessToken)
        }

    suspend fun getCurrentMacroStress(
        baseUrl: String,
        accessToken: String
    ): SentimentSnapshotView? = withContext(Dispatchers.IO) {
        runCatching {
            val json = requestCurrentMacroStress(baseUrl, accessToken)
            mapSentimentSnapshot(json.optJSONObject("data") ?: json)
        }.getOrElse { error ->
            if (
                error is ProductApiException &&
                error.code == 404 &&
                (error.errorCode == "macro_stress_not_found" || error.errorCode == "sentiment_not_found")
            ) {
                null
            } else {
                throw error
            }
        }
    }

    suspend fun getMacroStressHistory(
        baseUrl: String,
        accessToken: String,
        days: Int
    ): List<SentimentSnapshotView> = withContext(Dispatchers.IO) {
        runCatching {
            val json = requestMacroStressHistory(baseUrl, accessToken, days)
            val rows = json.optFirstArray("data", "history", "snapshots") ?: JSONArray()
            (0 until rows.length()).mapNotNull { index ->
                mapSentimentSnapshot(rows.optJSONObject(index))
            }
        }.getOrElse { error ->
            if (
                error is ProductApiException &&
                error.code == 404 &&
                (error.errorCode == "macro_stress_not_found" || error.errorCode == "sentiment_not_found")
            ) {
                emptyList()
            } else {
                throw error
            }
        }
    }

    suspend fun getCurrentSentiment(
        baseUrl: String,
        accessToken: String
    ): SentimentSnapshotView? = getCurrentMacroStress(baseUrl, accessToken)

    suspend fun getSentimentHistory(
        baseUrl: String,
        accessToken: String,
        days: Int
    ): List<SentimentSnapshotView> = getMacroStressHistory(baseUrl, accessToken, days)

    private fun shouldFallbackToLegacySentiment(error: ProductApiException): Boolean =
        error.code == 404 && error.errorCode !in setOf("macro_stress_not_found", "sentiment_not_found")

    private fun requestCurrentMacroStress(baseUrl: String, accessToken: String): JSONObject =
        try {
            requestJson(
                baseUrl,
                "GET",
                "/v1/macro-stress/current",
                accessToken = accessToken
            )
        } catch (error: ProductApiException) {
            if (shouldFallbackToLegacySentiment(error)) {
                requestJson(
                    baseUrl,
                    "GET",
                    "/v1/sentiment/current",
                    accessToken = accessToken
                )
            } else {
                throw error
            }
        }

    private fun requestMacroStressHistory(baseUrl: String, accessToken: String, days: Int): JSONObject =
        try {
            requestJson(
                baseUrl,
                "GET",
                "/v1/macro-stress/history?days=$days",
                accessToken = accessToken
            )
        } catch (error: ProductApiException) {
            if (shouldFallbackToLegacySentiment(error)) {
                requestJson(
                    baseUrl,
                    "GET",
                    "/v1/sentiment/history?days=$days",
                    accessToken = accessToken
                )
            } else {
                throw error
            }
        }

    suspend fun getMonitorSnapshots(
        baseUrl: String,
        accessToken: String
    ): List<ThesisMonitorSnapshotView> = withContext(Dispatchers.IO) {
        val json = requestJson(
            baseUrl,
            "GET",
            "/v1/user/monitor-snapshots",
            accessToken = accessToken
        )
        val rows = json.optJSONArray("data") ?: JSONArray()
        (0 until rows.length()).mapNotNull { index ->
            val row = rows.optJSONObject(index) ?: return@mapNotNull null
            val ticker = row.optString("ticker").trim().uppercase()
            if (ticker.isBlank()) {
                return@mapNotNull null
            }
            val state = row.optString("state").trim()
            if (state.isBlank()) {
                return@mapNotNull null
            }
            ThesisMonitorSnapshotView(
                ticker = ticker,
                state = state,
                reason = row.optString("reason").ifBlank { "No explanation available yet." },
                score = row.optNullableDouble("score") ?: 0.0,
                reportId = row.optNullableString("report_id"),
                reportGeneratedAt = row.optNullableString("report_generated_at"),
                reportSchemaVersion = row.optNullableString("report_schema_version"),
                lastDeepDiveAt = row.optNullableString("last_deep_dive_at"),
                materialEventsCount = row.optNullableInt("material_events_count") ?: 0,
                unreviewedEventsCount = row.optNullableInt("unreviewed_events_count") ?: 0,
                freshnessState = row.optString("freshness_state").ifBlank { "stale" },
                freshnessScore = row.optNullableDouble("freshness_score") ?: 0.0,
                killSwitchTriggeredAt = row.optNullableString("kill_switch_triggered_at"),
                freshnessReason = row.optNullableString("freshness_reason"),
                updatedAt = row.optString("updated_at").ifBlank { "" }
            )
        }
    }

    suspend fun listReports(baseUrl: String, accessToken: String): List<ReportHistoryItem> =
        withContext(Dispatchers.IO) {
            val rows = requestJsonArray(baseUrl, "GET", "/reports", accessToken = accessToken)
            (0 until rows.length()).mapNotNull { index ->
                rows.optJSONObject(index)?.let { row ->
                    ReportHistoryItem(
                        reportId = row.optString("report_id"),
                        jobId = row.optString("job_id"),
                        type = row.optString("type"),
                        ticker = row.optNullableString("ticker"),
                        createdAt = row.optString("created_at"),
                        filingPeriod = row.optNullableString("filing_period"),
                        isCurrent = row.optBoolean("is_current", true)
                    )
                }
            }
        }

    suspend fun getWatchlist(baseUrl: String, accessToken: String): List<String> =
        withContext(Dispatchers.IO) {
            val json = requestJson(baseUrl, "GET", "/watchlist", accessToken = accessToken)
            val data = json.optJSONArray("data") ?: JSONArray()
            (0 until data.length()).mapNotNull { index -> data.optString(index) }
        }

    /** Last close and day change per followed name (Names board, phone test N-03); empty with no price provider. */
    suspend fun getWatchlistPrices(baseUrl: String, accessToken: String): NamePriceBoard =
        withContext(Dispatchers.IO) {
            NamePriceParser.parseBoard(requestJson(baseUrl, "GET", "/watchlist/prices", accessToken = accessToken))
        }

    suspend fun addWatchlistTicker(baseUrl: String, accessToken: String, ticker: String): List<String> =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("ticker", ticker)
            val json = requestJson(baseUrl, "POST", "/watchlist", accessToken = accessToken, body = body)
            val data = json.optJSONArray("data") ?: JSONArray()
            (0 until data.length()).mapNotNull { index -> data.optString(index) }
        }

    suspend fun removeWatchlistTicker(baseUrl: String, accessToken: String, ticker: String): List<String> =
        withContext(Dispatchers.IO) {
            val json = requestJson(
                baseUrl,
                "DELETE",
                "/watchlist/${ticker.uppercase()}",
                accessToken = accessToken
            )
            val data = json.optJSONArray("data") ?: JSONArray()
            (0 until data.length()).mapNotNull { index -> data.optString(index) }
        }

    /** The number of shares and the price paid of each company, from imported lists. */
    suspend fun getHoldings(baseUrl: String, accessToken: String): List<HoldingView> =
        withContext(Dispatchers.IO) {
            val data = requestJson(baseUrl, "GET", "/v1/user/holdings", accessToken = accessToken).optJSONArray("data") ?: JSONArray()
            (0 until data.length()).mapNotNull { index ->
                val row = data.optJSONObject(index) ?: return@mapNotNull null
                HoldingView(row.optString("ticker"), row.optNullableDouble("quantity"), row.optNullableDouble("cost_basis"))
            }
        }

    /** The score of every followed company (the eight yes/no questions), and the ones still to be read. */
    suspend fun getWatchlistScores(baseUrl: String, accessToken: String): ScoreBoard =
        withContext(Dispatchers.IO) {
            EightChecksParser.parseBoard(requestJson(baseUrl, "GET", "/watchlist/checks", accessToken = accessToken))
        }

    suspend fun importHoldingsCsv(baseUrl: String, accessToken: String, csv: String): HoldingsImportResultView =
        withContext(Dispatchers.IO) {
            val body = JSONObject().put("csv", csv)
            val json = requestJson(baseUrl, "POST", "/v1/user/holdings/import", accessToken = accessToken, body = body)
            val data = json.optJSONObject("data") ?: JSONObject()
            fun strings(key: String): List<String> {
                val array = data.optJSONArray(key) ?: JSONArray()
                return (0 until array.length()).mapNotNull { index -> array.optString(index) }
            }
            val errors = data.optJSONArray("errors") ?: JSONArray()
            HoldingsImportResultView(
                rows = data.optInt("rows"),
                imported = strings("imported"),
                newlyFollowed = strings("newly_followed"),
                errors = (0 until errors.length()).mapNotNull { index ->
                    val row = errors.optJSONObject(index) ?: return@mapNotNull null
                    HoldingsImportRowErrorView(
                        line = row.optInt("line"),
                        ticker = row.optNullableString("ticker"),
                        message = row.optString("error_message")
                    )
                },
                watchlist = strings("watchlist")
            )
        }

    suspend fun getUserProfile(baseUrl: String, accessToken: String): UserProfileView =
        withContext(Dispatchers.IO) {
            val json = requestJson(baseUrl, "GET", "/v1/user/profile", accessToken = accessToken)
            val data = json.optJSONObject("data") ?: JSONObject()
            parseUserProfile(data)
        }

    private fun parsePulseReport(json: JSONObject): PulseReportView {
        val sectionsObj = json.optJSONObject("sections") ?: JSONObject()
        val preferredOrder = listOf(
            "macro_stress",
            "macro_stress_context",
            "official_macro_pressure",
            "market_moves",
            "macro_releases",
            "rates_fx_commodities",
            "news_summary",
            "uncertainty_flags",
            "watchlist_overlay"
        )
        val discoveredKeys = mutableListOf<String>()
        val keys = sectionsObj.keys()
        while (keys.hasNext()) {
            val key = keys.next().trim()
            if (key.isNotBlank()) {
                discoveredKeys += key
            }
        }
        val orderedKeys = (preferredOrder + discoveredKeys).distinct()
        val sections = orderedKeys.mapNotNull { key ->
            sectionsObj.optJSONObject(key)?.let { row ->
                SectionView(
                    sectionId = row.optNullableString("section_id") ?: key,
                    title = row.optString("title", key),
                    body = row.optString("body", ""),
                    status = row.optNullableString("status"),
                    evidence = parseEvidence(row.optJSONArray("evidence"))
                )
            }
        }
        return PulseReportView(
            reportId = json.optString("report_id"),
            generatedAt = json.optString("generated_at"),
            cycleEnd = json.optNullableString("cycle_end"),
            sections = sections,
            tape = MarketTapeParser.parse(json.optJSONObject("market_tape"))
        )
    }

    private fun mapAlertLedgerItem(row: JSONObject?): AlertLedgerItemView? {
        if (row == null) {
            return null
        }
        val id = row.optString("id").trim()
        val notificationType = row.optString("notification_type").trim()
        if (id.isBlank() || notificationType.isBlank()) {
            return null
        }
        val context = row.optJSONObject("context")
        val relatedTickers = context?.optJSONArray("related_tickers")
        return AlertLedgerItemView(
            id = id,
            notificationType = notificationType,
            category = row.optString("category").ifBlank { "system" },
            route = row.optString("route").ifBlank { "inbox" },
            title = row.optString("title").ifBlank { notificationType },
            body = row.optString("body").ifBlank { "" },
            detailBody = row.optNullableString("detail_body"),
            detailLocked = row.optBoolean("detail_locked", false),
            reasonCode = row.optString("reason_code").ifBlank { "unknown" },
            reasonText = row.optString("reason_text").ifBlank { "" },
            deliveryState = row.optString("delivery_state").ifBlank { "sent" },
            feedbackState = row.optNullableString("feedback_state"),
            mutedAt = row.optNullableString("muted_at"),
            ticker = context?.optNullableString("ticker"),
            reportId = context?.optNullableString("report_id"),
            pulseDate = context?.optNullableString("pulse_date"),
            digestDate = context?.optNullableString("digest_date"),
            briefingContext = parseBriefingContext(notificationType, context),
            // A morning briefing names its lead in lead_ticker and only the other flagged names in related_tickers:
            // the lead goes first, so the briefing counts as an alert of every name it flags (See alerts, Names).
            relatedTickers = listOfNotNull(context?.optNullableString("lead_ticker")).plus(
                if (relatedTickers == null) {
                    emptyList()
                } else {
                    (0 until relatedTickers.length()).mapNotNull { index ->
                        relatedTickers.optString(index)?.takeIf { it.isNotBlank() }
                    }
                }
            ).distinct(),
            createdAt = row.optString("created_at").ifBlank { "" },
            updatedAt = row.optString("updated_at").ifBlank { "" },
            warRoomId = context?.optNullableString("war_room_id"),
            eventDate = context?.optNullableString("event_date")
        )
    }

    private fun mapConvictionJournalEntry(row: JSONObject?): ConvictionJournalEntryView? {
        if (row == null) {
            return null
        }
        val id = row.optString("journal_entry_id").trim()
        val ticker = row.optString("ticker").trim().uppercase()
        val eventType = row.optString("event_type").trim()
        if (id.isBlank() || ticker.isBlank() || eventType.isBlank()) {
            return null
        }

        return ConvictionJournalEntryView(
            journalEntryId = id,
            ticker = ticker,
            eventType = eventType,
            sourceType = row.optString("source_type").ifBlank { "report" },
            sourceId = row.optString("source_id").ifBlank { id },
            eventAt = row.optString("event_at").ifBlank { row.optString("created_at") },
            title = row.optString("title").ifBlank { eventType },
            summary = row.optString("summary").ifBlank { "" },
            thesisSnapshot = mapConvictionThesisSnapshot(row.optJSONObject("thesis_snapshot")),
            evidenceRefs = mapConvictionEvidenceRefs(row.optJSONArray("evidence_refs")),
            reportId = row.optNullableString("report_id"),
            alertLedgerId = row.optNullableString("alert_ledger_id"),
            warRoomId = row.optNullableString("war_room_id"),
            oppositeCaseId = row.optNullableString("opposite_case_id")
        )
    }

    private fun mapConvictionThesisSnapshot(row: JSONObject?): ConvictionThesisSnapshotView? {
        if (row == null) {
            return null
        }
        return ConvictionThesisSnapshotView(
            ticker = row.optNullableString("ticker"),
            reportId = row.optNullableString("report_id"),
            reportGeneratedAt = row.optNullableString("report_generated_at"),
            signalValue = row.optNullableString("signal_value"),
            confidenceLabel = row.optNullableString("confidence_label"),
            confidenceScore = row.optNullableDouble("confidence_score"),
            thesisSummary = row.optNullableString("thesis_summary"),
            monitorState = row.optNullableString("monitor_state"),
            freshnessState = row.optNullableString("freshness_state")
        )
    }

    private fun mapConvictionInsightCard(row: JSONObject?): ConvictionInsightCardView? {
        if (row == null) {
            return null
        }
        val id = row.optString("insight_id").trim()
        if (id.isBlank()) {
            return null
        }
        val findings = row.optJSONArray("findings") ?: JSONArray()
        return ConvictionInsightCardView(
            insightId = id,
            periodStart = row.optString("period_start").ifBlank { "" },
            periodEnd = row.optString("period_end").ifBlank { "" },
            insightType = row.optString("insight_type").ifBlank { "monthly_coherence" },
            status = row.optString("status").ifBlank { "generated" },
            title = row.optString("title").ifBlank { "Conviction review" },
            summary = row.optString("summary").ifBlank { "" },
            findings = (0 until findings.length()).mapNotNull { index ->
                mapConvictionInsightFinding(findings.optJSONObject(index))
            },
            generatedAt = row.optString("generated_at").ifBlank { row.optString("created_at") }
        )
    }

    private fun mapConvictionInsightFinding(row: JSONObject?): ConvictionInsightFindingView? {
        if (row == null) {
            return null
        }
        val type = row.optString("finding_type").trim()
        if (type.isBlank()) {
            return null
        }
        return ConvictionInsightFindingView(
            findingType = type,
            title = row.optString("title").ifBlank { type },
            summary = row.optString("summary").ifBlank { "" },
            tickers = parseStringList(row.optJSONArray("tickers")),
            confidence = row.optNullableDouble("confidence") ?: 0.0,
            evidenceRefs = mapConvictionEvidenceRefs(row.optJSONArray("evidence_refs"))
        )
    }

    private fun mapOppositeCaseReport(row: JSONObject?): OppositeCaseReportView? {
        if (row == null) {
            return null
        }
        val id = row.optString("opposite_case_id").trim()
        val ticker = row.optString("ticker").trim().uppercase()
        if (id.isBlank() || ticker.isBlank()) {
            return null
        }
        val points = row.optJSONArray("key_points") ?: JSONArray()
        return OppositeCaseReportView(
            oppositeCaseId = id,
            sourceReportId = row.optString("source_report_id").ifBlank { "" },
            ticker = ticker,
            thesisSummary = row.optString("thesis_summary").ifBlank { "" },
            oppositeCaseSummary = row.optString("opposite_case_summary").ifBlank { "" },
            keyPoints = (0 until points.length()).mapNotNull { index ->
                mapOppositeCasePoint(points.optJSONObject(index))
            },
            sharedEvidenceRefs = mapConvictionEvidenceRefs(row.optJSONArray("shared_evidence_refs")),
            decisiveFactors = parseStringList(row.optJSONArray("decisive_factors")),
            generatedAt = row.optString("generated_at").ifBlank { row.optString("created_at") }
        )
    }

    private fun mapOppositeCasePoint(row: JSONObject?): OppositeCasePointView? {
        if (row == null) {
            return null
        }
        val title = row.optString("title").trim()
        if (title.isBlank()) {
            return null
        }
        return OppositeCasePointView(
            title = title,
            summary = row.optString("summary").ifBlank { "" },
            evidenceRefs = mapConvictionEvidenceRefs(row.optJSONArray("evidence_refs"))
        )
    }

    private fun mapScenarioStressTemplate(row: JSONObject?): ScenarioStressTemplateView? {
        if (row == null) {
            return null
        }
        val scenarioId = row.optString("scenario_id").trim()
        val title = row.optString("title").trim()
        if (scenarioId.isBlank() || title.isBlank()) {
            return null
        }

        return ScenarioStressTemplateView(
            scenarioId = scenarioId,
            title = title,
            summary = row.optString("summary").ifBlank { "No summary provided." },
            hypothesis = row.optString("hypothesis").ifBlank { "No hypothesis provided." },
            active = row.optBoolean("active", true),
            createdAt = row.optString("created_at").ifBlank { "" },
            updatedAt = row.optString("updated_at").ifBlank { "" },
            shock = ScenarioShockParser.parse(row.optJSONObject("shock"))
        )
    }

    private fun mapScenarioStressRun(payload: JSONObject): ScenarioStressRunView? {
        val data = payload.optJSONObject("data") ?: payload
        val run = mapScenarioStressRunHeader(data.optJSONObject("run")) ?: return null
        val impacts = data.optJSONArray("impacts") ?: JSONArray()
        val suggestions = data.optJSONArray("rule_suggestions") ?: JSONArray()

        return ScenarioStressRunView(
            run = run,
            impacts = (0 until impacts.length()).mapNotNull { index ->
                mapScenarioStressImpact(impacts.optJSONObject(index))
            },
            ruleSuggestions = (0 until suggestions.length()).mapNotNull { index ->
                mapScenarioStressRuleSuggestion(suggestions.optJSONObject(index))
            }
        )
    }

    private fun mapScenarioStressRunHeader(row: JSONObject?): ScenarioStressRunHeaderView? {
        if (row == null) {
            return null
        }
        val runId = row.optString("scenario_run_id").trim()
        val scenarioId = row.optString("scenario_id").trim()
        val route = mapScenarioStressRoute(row.optJSONObject("route"))
        if (runId.isBlank() || scenarioId.isBlank() || route == null) {
            return null
        }

        return ScenarioStressRunHeaderView(
            scenarioRunId = runId,
            scenarioId = scenarioId,
            userId = row.optString("user_id").ifBlank { "" },
            status = row.optString("status").ifBlank { "completed" },
            runMode = row.optString("run_mode").ifBlank { "manual" },
            asOf = row.optString("as_of").ifBlank { "" },
            totalNames = row.optInt("total_names", 0),
            impactedNames = row.optInt("impacted_names", 0),
            criticalNames = row.optInt("critical_names", 0),
            summary = row.optString("summary").ifBlank { "No summary available." },
            route = route,
            createdAt = row.optString("created_at").ifBlank { "" },
            completedAt = row.optString("completed_at").ifBlank { "" }
        )
    }

    private fun mapScenarioStressImpact(row: JSONObject?): ScenarioStressImpactView? {
        if (row == null) {
            return null
        }
        val impactId = row.optString("scenario_impact_id").trim()
        val runId = row.optString("scenario_run_id").trim()
        val ticker = row.optString("ticker").trim().uppercase()
        val route = mapScenarioStressRoute(row.optJSONObject("route"))
        if (impactId.isBlank() || runId.isBlank() || ticker.isBlank() || route == null) {
            return null
        }

        return ScenarioStressImpactView(
            scenarioImpactId = impactId,
            scenarioRunId = runId,
            userId = row.optString("user_id").ifBlank { "" },
            ticker = ticker,
            impactLevel = row.optString("impact_level").ifBlank { "none" },
            thesisBreakLikelihood = row.optString("thesis_break_likelihood").ifBlank { "low" },
            stressScore = row.optNullableDouble("stress_score") ?: 0.0,
            rationale = row.optString("rationale").ifBlank { "No rationale provided." },
            evidenceRefs = parseStringList(row.optJSONArray("evidence_refs")),
            route = route,
            createdAt = row.optString("created_at").ifBlank { "" }
        )
    }

    private fun mapScenarioStressRuleSuggestion(row: JSONObject?): ScenarioStressRuleSuggestionView? {
        if (row == null) {
            return null
        }
        val suggestionId = row.optString("scenario_rule_suggestion_id").trim()
        val runId = row.optString("scenario_run_id").trim()
        val ticker = row.optString("ticker").trim().uppercase()
        val signalType = row.optString("signal_type").trim()
        val direction = row.optString("direction").trim()
        val route = mapScenarioStressRoute(row.optJSONObject("route"))
        if (
            suggestionId.isBlank() ||
            runId.isBlank() ||
            ticker.isBlank() ||
            signalType.isBlank() ||
            direction.isBlank() ||
            route == null
        ) {
            return null
        }

        return ScenarioStressRuleSuggestionView(
            scenarioRuleSuggestionId = suggestionId,
            scenarioRunId = runId,
            userId = row.optString("user_id").ifBlank { "" },
            ticker = ticker,
            signalType = signalType,
            direction = direction,
            conditionText = row.optString("condition_text").ifBlank { "No condition text provided." },
            rationale = row.optString("rationale").ifBlank { "No rationale provided." },
            confidence = row.optNullableDouble("confidence") ?: 0.0,
            route = route,
            createdAt = row.optString("created_at").ifBlank { "" }
        )
    }

    private fun mapScenarioStressRoute(row: JSONObject?): ScenarioStressRouteView? {
        if (row == null) {
            return null
        }
        val openTab = row.optString("open_tab").trim().lowercase()
        val scenarioId = row.optString("scenario_id").trim()
        val scenarioRunId = row.optString("scenario_run_id").trim()
        if (openTab.isBlank() || scenarioId.isBlank() || scenarioRunId.isBlank()) {
            return null
        }
        return ScenarioStressRouteView(
            openTab = openTab,
            scenarioId = scenarioId,
            scenarioRunId = scenarioRunId,
            ticker = row.optNullableString("ticker"),
            ruleId = row.optNullableString("rule_id")
        )
    }

    private fun mapConvictionEvidenceRefs(rows: JSONArray?): List<ConvictionEvidenceRefView> {
        if (rows == null) {
            return emptyList()
        }

        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { row ->
                val kind = row.optString("kind").trim()
                val refId = row.optString("ref_id").trim()
                if (kind.isBlank() || refId.isBlank()) {
                    return@let null
                }
                ConvictionEvidenceRefView(
                    kind = kind,
                    refId = refId,
                    label = row.optNullableString("label"),
                    ticker = row.optNullableString("ticker"),
                    capturedAt = row.optNullableString("captured_at")
                )
            }
        }
    }

    private fun parseBriefingContext(
        notificationType: String,
        context: JSONObject?
    ): BriefingContextView? {
        if (context == null) {
            return null
        }

        val mode = context.optFirstString("mode", "briefing_mode", "exception_mode")
        val count = context.optNullableInt("count")
            ?: context.optNullableInt("exception_count")
            ?: context.optNullableInt("exceptions_count")
        val watchlistCount = context.optNullableInt("watchlist_count")
        val leadRoute = context.optFirstString("lead_route", "downstream_route", "route")
        val leadTicker = context.optFirstString("lead_ticker", "ticker")
        val leadReportId = context.optFirstString("lead_report_id", "report_id")
        val leadPulseDate = context.optFirstString("lead_pulse_date", "pulse_date")
        val leadDigestDate = context.optFirstString("lead_digest_date", "digest_date")
        val relatedTickers = parseStringList(context.optJSONArray("related_tickers"))

        val hasBriefingShape =
            mode != null ||
                count != null ||
                watchlistCount != null ||
                leadRoute != null ||
                leadTicker != null ||
                leadReportId != null ||
                leadPulseDate != null ||
                leadDigestDate != null ||
                relatedTickers.isNotEmpty()

        if (notificationType != "morning_exception_briefing" && !hasBriefingShape) {
            return null
        }

        return BriefingContextView(
            mode = mode,
            count = count,
            watchlistCount = watchlistCount,
            leadRoute = leadRoute,
            leadTicker = leadTicker,
            leadReportId = leadReportId,
            leadPulseDate = leadPulseDate,
            leadDigestDate = leadDigestDate,
            relatedTickers = relatedTickers
        )
    }

    private fun parseTokens(json: JSONObject): AuthTokens =
        AuthTokens(
            accessToken = json.optString("access_token"),
            refreshToken = json.optString("refresh_token"),
            accessTokenExpiresAt = json.optString("access_token_expires_at"),
            refreshTokenExpiresAt = json.optString("refresh_token_expires_at")
        )

    private fun parseSection(row: JSONObject): SectionView =
        SectionView(
            title = row.optString("title", "Untitled"),
            body = row.optString("body", ""),
            status = row.optNullableString("status"),
            evidence = parseEvidence(row.optJSONArray("evidence"))
        )

    private fun parseEvidence(rows: JSONArray?): List<EvidenceView> {
        if (rows == null) {
            return emptyList()
        }

        return (0 until rows.length()).mapNotNull { index ->
            rows.optJSONObject(index)?.let { row ->
                EvidenceView(
                    sourceName = row.optString("source_name", "Unknown source"),
                    excerpt = row.optString("excerpt", ""),
                    url = row.optNullableString("url")
                )
            }
        }
    }

    private fun parseStringList(rows: JSONArray?): List<String> {
        if (rows == null) {
            return emptyList()
        }

        return (0 until rows.length()).mapNotNull { index ->
            rows.optString(index).takeIf { it.isNotBlank() }
        }
    }

    private fun parseJobStatus(json: JSONObject): JobStatus =
        JobStatus(
            jobId = json.optString("job_id"),
            status = json.optString("status"),
            ticker = json.optNullableString("ticker"),
            reportId = json.optNullableString("report_id"),
            errorMessage = json.optNullableString("error_message")
        )

    private fun parseUserProfile(data: JSONObject): UserProfileView =
        UserProfileView(
            userId = data.optString("user_id"),
            watchlistLimit = data.optInt("watchlist_limit", ProductCopy.watchlistLimit),
            dailyDeepDiveLimit = data.optInt("daily_deep_dive_limit", 1),
            deepDivesRemainingToday = data.optInt("deep_dives_remaining_today", 0)
        )

    private fun parseNotificationPreferences(json: JSONObject): List<NotificationPreferenceView> {
        val data = when {
            json.has("data") && json.opt("data") is JSONObject -> json.optJSONObject("data")
            else -> json
        } ?: JSONObject()

        val rows = when {
            data.has("preferences") && data.opt("preferences") is JSONArray ->
                data.optJSONArray("preferences") ?: JSONArray()
            data.has("data") && data.opt("data") is JSONArray ->
                data.optJSONArray("data") ?: JSONArray()
            json.opt("data") is JSONArray ->
                json.optJSONArray("data") ?: JSONArray()
            else -> JSONArray()
        }

        if (rows.length() > 0) {
            return (0 until rows.length()).mapNotNull { index ->
                rows.optJSONObject(index)?.let { row ->
                    val type = row.optString("type")
                        .ifBlank { row.optString("notification_type") }
                        .trim()
                    if (type.isBlank()) {
                        return@let null
                    }
                    NotificationPreferenceView(
                        type = type,
                        enabled = row.optBoolean("enabled", true),
                        quietUntil = row.optString("quiet_until").ifBlank { null }
                    )
                }
            }
        }

        val type = data.optString("type").ifBlank { data.optString("notification_type") }.trim()
        return if (type.isBlank()) {
            emptyList()
        } else {
            listOf(
                NotificationPreferenceView(
                    type = type,
                    enabled = data.optBoolean("enabled", true),
                    quietUntil = data.optString("quiet_until").ifBlank { null }
                )
            )
        }
    }

    private fun mapSentimentSnapshot(row: JSONObject?): SentimentSnapshotView? {
        if (row == null) {
            return null
        }

        val id = row.optFirstString("id", "snapshot_id", "macro_stress_id", "sentiment_id") ?: return null
        val marketDate = row.optFirstString("market_date", "as_of", "as_of_date", "date") ?: return null
        val score = row.optFirstNullableDouble(
            "score",
            "macro_stress_score",
            "stress_score",
            "pressure_score",
            "index_value",
            "value"
        ) ?: return null
        val label = row.optFirstString(
            "label",
            "stress_label",
            "pressure_label",
            "regime_label",
            "sentiment_label"
        ) ?: deriveMacroStressLabel(score)
        val calculatedAt = row.optFirstString(
            "calculated_at",
            "generated_at",
            "updated_at",
            "captured_at",
            "evaluated_at"
        ) ?: marketDate

        val subScoresJson = row.optFirstArray("sub_scores", "components", "factors", "series") ?: JSONArray()
        val subScores = (0 until subScoresJson.length()).mapNotNull { index ->
            mapSentimentSubScore(subScoresJson.optJSONObject(index))
        }
        val missingInputsJson = row.optFirstArray(
            "missing_inputs",
            "missing_series",
            "omitted_series",
            "degraded_inputs"
        ) ?: JSONArray()
        val missingInputs = (0 until missingInputsJson.length()).mapNotNull { index ->
            missingInputsJson.optString(index).takeIf { it.isNotBlank() }
        }

        return SentimentSnapshotView(
            id = id,
            marketDate = marketDate,
            score = score,
            label = label,
            subScores = subScores,
            missingInputs = missingInputs,
            calculatedAt = calculatedAt,
            past = row.optJSONObject("past")?.let(::mapMacroPast)
        )
    }

    private fun mapMacroPast(row: JSONObject): MacroPast? {
        fun point(key: String): MacroPastPoint? = row.optJSONObject(key)?.let { p ->
            val date = p.optString("market_date").ifBlank { null } ?: return@let null
            p.optDouble("score").takeIf { it.isFinite() }?.let { MacroPastPoint(date, it) }
        }
        val since = row.optString("since").ifBlank { null } ?: return null
        val higherThan = row.optInt("higher_than", -1).takeIf { it in 0..100 } ?: return null
        return MacroPast(since, higherThan, point("year_ago"), point("highest"), point("lowest"))
    }

    private fun mapSentimentSubScore(row: JSONObject?): SentimentSubScoreView? {
        if (row == null) {
            return null
        }

        val inputName = row.optFirstString("input_name", "name", "series_id", "factor", "metric")
            ?: return null
        val provider = row.optFirstString("provider", "source", "feed", "dataset")
            ?: "official_macro"
        val available = if (row.has("available") && !row.isNull("available")) {
            row.optBoolean("available", false)
        } else {
            true
        }
        val weight = row.optFirstNullableDouble("weight", "contribution_weight", "importance") ?: 0.0

        return SentimentSubScoreView(
            inputName = inputName,
            provider = provider,
            available = available,
            weight = weight,
            normalizedScore = row.optFirstNullableDouble("normalized_score", "score", "value", "pressure_score"),
            rawValue = row.optFirstNullableDouble("raw_value", "raw", "latest_value"),
            retrievedAt = row.optFirstString("retrieved_at", "as_of", "updated_at"),
            notes = row.optFirstString("notes", "status", "reason")
        )
    }

    private fun deriveMacroStressLabel(score: Double): String = when {
        score >= 70.0 -> "high_stress"
        score <= 35.0 -> "low_stress"
        else -> "balanced"
    }

    @Throws(IOException::class, ProductApiException::class)
    private fun requestJson(
        baseUrl: String,
        method: String,
        path: String,
        accessToken: String? = null,
        body: JSONObject? = null
    ): JSONObject {
        val normalizedBase = baseUrl.trim().trimEnd('/')
        val url = "$normalizedBase$path"

        val builder = Request.Builder()
            .url(url)

        if (!accessToken.isNullOrBlank()) {
            builder.addHeader("Authorization", "Bearer $accessToken")
        }

        val request = when (method) {
            "GET" -> builder.get().build()
            "DELETE" -> {
                if (body != null) {
                    builder.delete(body.toString().toRequestBody(jsonMediaType)).build()
                } else {
                    builder.delete().build()
                }
            }
            else -> {
                val requestBody = (body ?: JSONObject())
                    .toString()
                    .toRequestBody(jsonMediaType)
                builder.method(method, requestBody).build()
            }
        }

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            return ApiAnswer.json(response.code, raw)
        }
    }

    @Throws(IOException::class, ProductApiException::class)
    private fun requestJsonArray(
        baseUrl: String,
        method: String,
        path: String,
        accessToken: String? = null
    ): JSONArray {
        val normalizedBase = baseUrl.trim().trimEnd('/')
        val url = "$normalizedBase$path"

        val builder = Request.Builder().url(url)
        if (!accessToken.isNullOrBlank()) {
            builder.addHeader("Authorization", "Bearer $accessToken")
        }

        val request = when (method) {
            "GET" -> builder.get().build()
            "DELETE" -> builder.delete().build()
            else -> throw IllegalArgumentException("requestJsonArray only supports GET/DELETE.")
        }

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            return ApiAnswer.array(response.code, raw)
        }
    }

    @Throws(IOException::class, ProductApiException::class)
    private fun requestBytes(baseUrl: String, path: String, accessToken: String? = null): ByteArray {
        val normalizedBase = baseUrl.trim().trimEnd('/')
        val url = "$normalizedBase$path"

        val builder = Request.Builder().url(url)
        if (!accessToken.isNullOrBlank()) {
            builder.addHeader("Authorization", "Bearer $accessToken")
        }

        client.newCall(builder.get().build()).execute().use { response ->
            val bytes = response.body?.bytes() ?: ByteArray(0)
            if (!response.isSuccessful) throw ApiAnswer.failure(response.code, bytes.toString(Charsets.UTF_8))
            return bytes
        }
    }

    private fun urlEncode(input: String): String = java.net.URLEncoder.encode(input.trim(), "UTF-8")

    private fun JSONObject.optNullableString(key: String): String? {
        val value = optString(key, "")
        return if (value.isBlank()) null else value
    }

    private fun JSONObject.optNullableDouble(key: String): Double? {
        if (!has(key) || isNull(key)) {
            return null
        }
        val value = optDouble(key, Double.NaN)
        return if (value.isNaN()) null else value
    }

    private fun JSONObject.optNullableInt(key: String): Int? {
        if (!has(key) || isNull(key)) {
            return null
        }
        val value = optInt(key, Int.MIN_VALUE)
        return if (value == Int.MIN_VALUE) null else value
    }

    private fun JSONObject.optFirstNullableDouble(vararg keys: String): Double? {
        keys.forEach { key ->
            val value = optNullableDouble(key)
            if (value != null) {
                return value
            }
        }
        return null
    }

    private fun JSONObject.optFirstArray(vararg keys: String): JSONArray? {
        keys.forEach { key ->
            val value = opt(key)
            if (value is JSONArray) {
                return value
            }
        }
        return null
    }

    private fun JSONObject.optFirstString(vararg keys: String): String? {
        keys.forEach { key ->
            val value = optString(key).trim()
            if (value.isNotBlank()) {
                return value
            }
        }
        return null
    }
}
