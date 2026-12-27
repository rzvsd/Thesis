package com.thesis.mobile.preview.fixtures

import com.thesis.mobile.model.AutopsyPage
import com.thesis.mobile.model.AutopsyStory
import com.thesis.mobile.model.CompanyAutopsyParser
import com.thesis.mobile.model.CompanyAutopsyView
import com.thesis.mobile.model.CompanyLoad
import java.time.LocalDate
import org.json.JSONObject

/**
 * `autopsy/<company>.json`: what the server made of the companies' SEC reports on 27 December 2026, in the shape of
 * `GET /v1/companies/:ticker/autopsy`. The reasons and the summary are examples.
 */
object AutopsyFixtures {
    val today: LocalDate = LocalDate.of(2026, 12, 27)

    private fun load(name: String): CompanyAutopsyView {
        val text = checkNotNull(javaClass.getResource("/autopsy/$name.json")).readText()
        return checkNotNull(CompanyAutopsyParser.parse(JSONObject(text)))
    }

    private val nikeStory = AutopsyStory(
        "The business shrank, and people also pay less for it.",
        "Nike now earns 40% less for each share than when you bought. People also pay less for each \$1 of that profit, " +
            "\$17.86 instead of \$21.68. On the day you bought, falling sales, falling profit and thinner margins could " +
            "already be read in its report. The weak cash came only later, in the report of 1 April 2026.",
        "Were its sales growing or falling in the newest report before I bought?",
    )

    val nike: CompanyAutopsyView by lazy {
        load("nike").let {
            it.copy(
                purchase = it.purchase!!.copy(reason = "A great brand after a big fall. I think the new boss will turn it around.", reasonOn = today),
                story = nikeStory,
            )
        }
    }
    val unitedHealth: CompanyAutopsyView by lazy { load("unitedhealth") }
    val intel: CompanyAutopsyView by lazy { load("intel") }
    val empty: CompanyAutopsyView by lazy { load("nike").copy(purchase = null, autopsy = null) }

    fun page(view: CompanyAutopsyView, isWriting: Boolean = false) = AutopsyPage(view.ticker, view, CompanyLoad.Idle, isWriting = isWriting)
}
