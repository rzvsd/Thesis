package com.thesis.mobile.ui.today

import com.thesis.mobile.model.ReportHistoryItem
import com.thesis.mobile.model.TodayCompanyView
import com.thesis.mobile.ui.copy.WhatChangedCopy
import com.thesis.mobile.ui.screens.deepDivesOf

/** A company with a report that is newer than the person's last Deep Dive on it (DECISIONS D34). */
data class NewerReport(val ticker: String, val title: String, val says: String)

/** Lines under the letter; the others are told on their own pages. */
private const val MAX_NEWER = 2

/** The ones with the most changes first. The page can be an older copy, so one whose Deep Dive has arrived is left out. */
fun newerReports(companies: List<TodayCompanyView>, history: List<ReportHistoryItem>): List<NewerReport> =
    companies.mapNotNull { company -> company.newerReport?.let { company to it } }
        .filter { (company, newer) -> deepDivesOf(history, company.ticker).none { it.filingPeriod.equals(newer.period, ignoreCase = true) } }
        .sortedByDescending { (_, newer) -> newer.changes ?: 0 }
        .take(MAX_NEWER)
        .map { (company, newer) ->
            NewerReport(company.ticker, WhatChangedCopy.isOut(company.name, newer.period), WhatChangedCopy.headline(newer.changes))
        }
