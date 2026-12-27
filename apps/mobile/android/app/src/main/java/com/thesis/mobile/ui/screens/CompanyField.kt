package com.thesis.mobile.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.thesis.mobile.model.TickerSearchItem
import com.thesis.mobile.ui.components.TickerField
import com.thesis.mobile.ui.copy.ResearchCopy
import com.thesis.mobile.ui.theme.LocalThesisPalette
import com.thesis.mobile.ui.theme.ThesisSpace
import com.thesis.mobile.ui.theme.ThesisType

/** The app's one ticker search: its last [results], the [query] they answer (null before any), and a new search. */
class TickerSearch(val results: List<TickerSearchItem>, val query: String?, val onQuery: (String) -> Unit)

/**
 * The company the text in the field stands for: the exact ticker, the exact name, or the only one that fits. Null when
 * several fit ("Visa" is also in "Grupo Televisa"): then the person picks it from the list. [query] is what [results]
 * answer; for an earlier text they do not prove that there is only one.
 */
internal fun companyFor(
    typed: String,
    results: List<TickerSearchItem>,
    watchlist: List<String>,
    companyNames: Map<String, String>,
    query: String? = null,
): Pair<String, String?>? {
    val symbol = typed.trim().uppercase().ifEmpty { return null }
    val listed = results.firstOrNull { it.symbol.equals(symbol, ignoreCase = true) }
    if (listed != null) return symbol to listed.companyName
    if (watchlist.any { it.equals(symbol, ignoreCase = true) } || symbol in companyNames) return symbol to companyNames[symbol]
    val fitting = tickerSuggestions(typed, results, watchlist, companyNames)
    val found = fitting.singleOrNull { it.name?.trim().equals(symbol, ignoreCase = true) }
        ?: fitting.singleOrNull()?.takeIf { query?.trim().equals(symbol, ignoreCase = true) }
    return found?.let { it.ticker to it.name }
}

/** A field that finds any US company by ticker or name and hands the picked one to [onPick], then empties itself. */
@Composable
internal fun CompanyField(
    label: String,
    actionLabel: String,
    how: String,
    search: TickerSearch,
    watchlist: List<String>,
    companyNames: Map<String, String>,
    onPick: (ticker: String, name: String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = LocalThesisPalette.current
    var typed by rememberSaveable { mutableStateOf("") }
    val matches = remember(typed, search.results, watchlist, companyNames) {
        tickerSuggestions(typed, search.results, watchlist, companyNames)
    }
    val company = remember(typed, search.results, search.query, watchlist, companyNames) {
        companyFor(typed, search.results, watchlist, companyNames, search.query)
    }
    // Search was pressed, and the text does not say which company.
    var asked by rememberSaveable { mutableStateOf(false) }
    val keyboard = LocalSoftwareKeyboardController.current
    val unknown = company == null && matches.isEmpty() &&
        tickerCheck(typed, false, watchlist, companyNames, search.results, search.query) == TickerCheck.Missing
    fun pick(ticker: String, name: String?) {
        typed = ""
        asked = false
        onPick(ticker, name)
    }
    Column(modifier) {
        TickerField(
            value = typed,
            onValueChange = {
                typed = it
                asked = false
                search.onQuery(it)
            },
            onSearch = {
                if (company != null) {
                    pick(company.first, company.second)
                } else if (matches.isNotEmpty()) {
                    // The list may be under the keyboard.
                    asked = true
                    keyboard?.hide()
                }
            },
            label = label,
            suggestions = matches,
            onPickSuggestion = { pick(it.ticker, it.name) },
            actionLabel = actionLabel.takeIf { company != null },
        )
        Spacer(Modifier.height(ThesisSpace.xs))
        Text(
            when {
                unknown -> ResearchCopy.noSuchTicker(typed.trim().uppercase(), hasSuggestions = false)
                asked && matches.isNotEmpty() -> ResearchCopy.TAP_ONE
                else -> how
            },
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            style = ThesisType.caption,
            color = p.ink2,
        )
    }
}
