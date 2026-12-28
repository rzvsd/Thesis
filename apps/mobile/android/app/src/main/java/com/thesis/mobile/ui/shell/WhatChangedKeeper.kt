package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.model.WhatChangedView
import com.thesis.mobile.model.isFresh
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * "What changed" by ticker, read this session. An extra on the page: when it does not load, nothing is said. Google Play
 * is asked for a price only when the server sells the update. Everything runs on [scope]'s one thread (the ViewModel's).
 */
class WhatChangedKeeper(
    private val scope: CoroutineScope,
    /** Null: nothing is newer than the person's last Deep Dive. */
    private val read: suspend (symbol: String) -> WhatChangedView?,
    private val readPrice: suspend (DeepDiveProduct) -> String,
    private val onChange: (symbol: String) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private class Answer(val view: WhatChangedView?, val atMs: Long, val reports: Set<String>)

    private val answers = mutableMapOf<String, Answer>()
    private val loading = mutableSetOf<String>()

    fun of(symbol: String): WhatChangedView? = answers[symbol]?.view

    /**
     * Reads [symbol] unless the last answer is younger than about five minutes. [reports] are the person's Deep Dives on
     * it: with a new one the last answer is old. Without any there is nothing to compare, and nothing is asked.
     */
    fun load(symbol: String, reports: Set<String>) {
        val held = answers[symbol]
        if (reports.isEmpty()) return
        if (held != null && held.reports == reports && isFresh(held.atMs, now()) || !loading.add(symbol)) return
        scope.launch {
            try {
                val view = read(symbol)
                keep(symbol, Answer(view?.copy(price = held?.view?.takeIf { it.product == view.product }?.price), now(), reports))
                val product = view?.product ?: return@launch
                val price = readPrice(product)
                answers[symbol]?.let { keep(symbol, Answer(it.view?.copy(price = price), it.atMs, it.reports)) }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // The button works without a price: the next screen asks Google again.
            } finally {
                loading.remove(symbol)
            }
        }
    }

    /** Another ID is on this phone now. */
    fun clear() = answers.clear()

    private fun keep(symbol: String, answer: Answer) {
        answers[symbol] = answer
        onChange(symbol)
    }
}
