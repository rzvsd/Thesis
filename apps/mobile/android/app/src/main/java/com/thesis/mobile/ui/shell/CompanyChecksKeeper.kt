package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.CheckChange
import com.thesis.mobile.model.CheckDraft
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.model.isFresh
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.ui.copy.AppMessages
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The person's own checks by ticker, read this session: they stay on the page when a refresh fails. A save replaces the
 * whole list on the server, so the saves of one company run one after the other, each on the newest list.
 * Everything runs on [scope]'s one thread (the ViewModel's), so leaving the page does not cut a save off half way.
 */
class CompanyChecksKeeper(
    private val scope: CoroutineScope,
    private val read: suspend (symbol: String) -> CompanyChecksView,
    private val write: suspend (symbol: String, checks: List<CheckDraft>) -> CompanyChecksView,
    /** [symbol]'s checks or their load changed. */
    private val onChange: (symbol: String) -> Unit,
    /** A save failed after the page that asked for it was gone. */
    private val onLost: (symbol: String, change: CheckChange) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
) {
    /** What one ID holds. Another ID gets a new one, so an answer still on its way for the old one lands nowhere. */
    private class Held {
        val checks = mutableMapOf<String, CompanyChecksView>()
        val loads = mutableMapOf<String, CompanyLoad>()
        val readAtMs = mutableMapOf<String, Long>()
        val saving = mutableMapOf<String, Mutex>()
    }

    private var held = Held()

    fun checks(symbol: String): CompanyChecksView? = held.checks[symbol]

    fun loadOf(symbol: String): CompanyLoad = held.loads[symbol] ?: CompanyLoad.Idle

    fun clear() {
        held = Held()
    }

    /** Reads [symbol]'s checks again. One read at a time per company. */
    fun load(symbol: String) {
        val mine = held
        if (mine.loads[symbol] == CompanyLoad.Loading) return
        mine.loads[symbol] = CompanyLoad.Loading
        onChange(symbol)
        scope.launch {
            // A save that ends while this runs is the newer word.
            val before = mine.checks[symbol]
            val answer = attempt { read(symbol) }
            if (mine.checks[symbol] === before) answer.getOrNull()?.let { mine.checks[symbol] = it }
            // The server does not know the company: the page has no checks to show.
            val done = answer.isSuccess || (answer.exceptionOrNull() as? ProductApiException)?.code == 404
            if (done) mine.readAtMs[symbol] = now() else mine.readAtMs.remove(symbol)
            mine.loads[symbol] = if (done) CompanyLoad.Idle else CompanyLoad.Failed
            if (held === mine) onChange(symbol)
        }
    }

    /** The page came back: reads again when the last answer is missing or older than about five minutes. */
    fun loadIfOld(symbol: String) {
        if (!isFresh(held.readAtMs[symbol], now())) load(symbol)
    }

    /** Null once the server has [change], else what went wrong. When the asker is gone by then, [onLost] hears of it. */
    suspend fun save(symbol: String, change: CheckChange): Throwable? {
        val mine = held
        val job = scope.async { mine.saving.getOrPut(symbol) { Mutex() }.withLock { saveNow(mine, symbol, change) } }
        try {
            return job.await()
        } catch (gone: CancellationException) {
            scope.launch { if (job.await() != null && held === mine) onLost(symbol, change) }
            throw gone
        }
    }

    private suspend fun saveNow(mine: Held, symbol: String, change: CheckChange): Throwable? {
        // The list is replaced whole on the server. One that is not fresh is read again first, or a check that another
        // phone added meanwhile would be gone.
        if (held === mine && now() - (mine.readAtMs[symbol] ?: 0L) > SAVE_AFTER_READ_MS) {
            attempt { read(symbol) }.getOrNull()?.let { mine.checks[symbol] = it }
        }
        val newest = mine.checks[symbol]
        // Its turn came after the phone moved to another ID: that one's checks are not touched.
        if (held !== mine || newest == null) return IllegalStateException(AppMessages.UNEXPECTED)
        val answer = attempt { write(symbol, newest.after(change)) }
        val saved = answer.getOrNull() ?: return answer.exceptionOrNull()
        mine.checks[symbol] = saved
        mine.readAtMs[symbol] = now()
        if (mine.loads[symbol] == CompanyLoad.Failed) mine.loads[symbol] = CompanyLoad.Idle
        if (held === mine) onChange(symbol)
        return null
    }

    private companion object {
        const val SAVE_AFTER_READ_MS = 30_000L
    }

    private suspend fun <T> attempt(block: suspend () -> T): Result<T> = try {
        Result.success(block())
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (error: Throwable) {
        Result.failure(error)
    }
}
