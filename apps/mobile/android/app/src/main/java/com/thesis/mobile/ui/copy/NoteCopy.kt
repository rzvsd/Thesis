package com.thesis.mobile.ui.copy

/** The words of one note about several companies. */
object NoteCopy {
    const val ALSO_ABOUT = "This note is also about"
    const val ADD_COMPANY = "Add a company to this note"
    const val CHANGE_COMPANIES = "Change the companies"
    const val ADD = "Add"
    const val ADD_HOW = "The note then shows on that company’s page too. You can also type $ and its ticker in capitals in the note, like \$TSLA."
    fun open(company: String): String = "Open $company"
    fun takeOut(company: String): String = "Take $company out of this note"
    fun fromNoteOn(company: String): String = "From your note on $company"
    const val OPEN_NOTE = "Open the note"
    /** In the Notes list: "also about Tesla, Nvidia". */
    fun alsoAbout(companies: List<String>): String? =
        companies.takeIf { it.isNotEmpty() }?.joinToString(", ", prefix = "also about ")
    fun noteOn(company: String): String = "Note on $company"
}
