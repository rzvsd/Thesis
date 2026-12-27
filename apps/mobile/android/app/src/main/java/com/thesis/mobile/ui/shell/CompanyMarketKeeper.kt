package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.BeforeYouBuyView
import com.thesis.mobile.model.CompanyInsidersView
import com.thesis.mobile.model.CompanyPricesView
import com.thesis.mobile.model.isFresh
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Share prices, boss trades and "Before you buy" by ticker, read this session. All are public figures, an extra on the page: when one
 * does not load, its section stays as it was, or away. Everything runs on [scope]'s one thread (the ViewModel's).
 */
class CompanyMarketKeeper(
    private val scope: CoroutineScope,
    /** Null: the server has no prices to show for the company. */
    private val readPrices: suspend (symbol: String) -> CompanyPricesView?,
    private val readInsiders: suspend (symbol: String) -> CompanyInsidersView,
    private val readBeforeBuy: suspend (symbol: String) -> BeforeYouBuyView?,
    /** Something of [symbol] changed. */
    private val onChange: (symbol: String) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val prices = mutableMapOf<String, CompanyPricesView>()
    private val insiders = mutableMapOf<String, CompanyInsidersView>()
    private val beforeBuy = mutableMapOf<String, BeforeYouBuyView>()
    private val readAtMs = mutableMapOf<String, Long>()
    private val loading = mutableSetOf<String>()

    fun prices(symbol: String): CompanyPricesView? = prices[symbol]

    fun insiders(symbol: String): CompanyInsidersView? = insiders[symbol]

    fun beforeBuy(symbol: String): BeforeYouBuyView? = beforeBuy[symbol]

    /** Reads [symbol] unless the last answer is younger than about five minutes. One read at a time per company. */
    fun load(symbol: String) {
        if (isFresh(readAtMs[symbol], now()) || !loading.add(symbol)) return
        scope.launch {
            val pricesRead = scope.launch {
                attempt {
                    val answer = readPrices(symbol)
                    if (answer != null) prices[symbol] = answer else prices.remove(symbol)
                    onChange(symbol)
                }
            }
            val beforeBuyRead = scope.async {
                attempt {
                    val answer = readBeforeBuy(symbol)
                    if (answer != null) beforeBuy[symbol] = answer else beforeBuy.remove(symbol)
                    onChange(symbol)
                }
            }
            val done = attempt { readAllInsiders(symbol) }
            // Not done: a part of the count is not shown as if it were all.
            if (insiders[symbol]?.reading == true) {
                insiders.remove(symbol)
                onChange(symbol)
            }
            pricesRead.join()
            if (beforeBuyRead.await() && done) readAtMs[symbol] = now()
            loading.remove(symbol)
        }
    }

    /** The first look at a company takes several calls: the server reads a part of the reports in each. */
    private suspend fun readAllInsiders(symbol: String) {
        repeat(MAX_CALLS) { call ->
            if (call > 0) delay(PAUSE_MS)
            val answer = readInsiders(symbol)
            // A complete older answer stays on the page while the new reports are read.
            if (!answer.reading || insiders[symbol]?.reading != false) {
                insiders[symbol] = answer
                onChange(symbol)
            }
            if (!answer.reading) return
        }
    }

    private suspend fun attempt(block: suspend () -> Unit): Boolean = try {
        block()
        true
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Throwable) {
        false
    }

    private companion object {
        /** 240 reports at most, 24 a call, and some room for a slow answer. */
        const val MAX_CALLS = 20
        const val PAUSE_MS = 500L
    }
}
