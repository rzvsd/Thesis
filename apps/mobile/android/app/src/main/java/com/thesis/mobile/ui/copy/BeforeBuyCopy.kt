package com.thesis.mobile.ui.copy

import com.thesis.mobile.model.BeforeYouBuyView
import com.thesis.mobile.model.DeepDiveQuestion
import com.thesis.mobile.ui.shell.OfferPreview

/** Words of "Before you buy" on the company page, and of the questions a Deep Dive answers (DECISIONS D24). */
object BeforeBuyCopy {
    const val KICKER = "Before you buy"
    fun yearTo(date: String): String = "Year to $date"

    /** It only asks what the Deep Dive below then answers. */
    fun headline(view: BeforeYouBuyView): DeepDiveOfferCopy.Headline = when {
        view.unknown == OfferPreview.TESTS -> DeepDiveOfferCopy.Headline("Our four tests can’t be done here.", null)
        view.failed == 0 -> DeepDiveOfferCopy.Headline(
            "No warning lights are on.",
            "So what could go wrong?".takeIf { DeepDiveQuestion.StrongestArgument in view.questions },
        )
        else -> DeepDiveOfferCopy.lightsOn(view.failed)
    }

    fun lede(view: BeforeYouBuyView): String = when (view.unknown) {
        0 -> "Four tests on the company’s own numbers, the same for every company."
        OfferPreview.TESTS -> "What the company reports is not enough for them."
        1 -> "Four tests on the company’s own numbers. One of them can’t be done with what it reports."
        else -> "Four tests on the company’s own numbers. ${DeepDiveOfferCopy.count(view.unknown)} of them can’t be done with what it reports."
    }

    /** What the colours mean; null when all four lamps are dark. */
    fun colours(view: BeforeYouBuyView): String? =
        "Gold is a pass, red is a warning.".takeIf { view.unknown < OfferPreview.TESTS }

    const val FACT_KICKER = "One thing worth knowing"
    fun customer(company: String, percent: Int, before: Int?): String =
        "One customer brought in $percent% of the sales of $company." +
            if (before == null) "" else " A year earlier, the largest one brought in $before%."
    const val FACT_SOURCE = "From the company’s yearly report."

    const val ANSWERED = "Answered in the Deep Dive"
    fun question(question: DeepDiveQuestion, company: String, failed: Int): String = when (question) {
        DeepDiveQuestion.StrongestArgument -> "What is the strongest argument against $company?"
        DeepDiveQuestion.WhichLight ->
            if (failed == 1) "Which warning light is on, and what does it mean?" else "Which warning lights are on, and what do they mean?"
        DeepDiveQuestion.GoodsAndBills -> "Do unsold goods or unpaid bills grow faster than sales?"
        DeepDiveQuestion.LargestCustomer -> "What if the largest customer orders a fifth less?"
    }

    const val SEE_ANSWERS = "See the answers"
}
