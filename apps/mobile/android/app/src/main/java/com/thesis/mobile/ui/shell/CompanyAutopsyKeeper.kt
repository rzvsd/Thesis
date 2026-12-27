package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.AutopsyPage
import com.thesis.mobile.model.AutopsyStory
import com.thesis.mobile.model.CompanyAutopsyView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.model.PurchaseDraft
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * "What happened since I bought?" of one company at a time: reads and saves it, and asks for the AI's text once the page
 * stands. The page never waits for that text. Everything runs on [scope]'s one thread (the ViewModel's), so leaving the
 * page does not cut a save off half way.
 */
class CompanyAutopsyKeeper(
    private val scope: CoroutineScope,
    /** The page of [day], or of the newest purchase. */
    private val read: suspend (symbol: String, day: LocalDate?) -> CompanyAutopsyView,
    private val write: suspend (symbol: String, draft: PurchaseDraft, replaces: LocalDate?) -> CompanyAutopsyView,
    private val delete: suspend (symbol: String, day: LocalDate) -> Unit,
    /** The text, and whether it is still being written. */
    private val askStory: suspend (symbol: String, day: LocalDate) -> Pair<AutopsyStory?, Boolean>,
    private val words: (Throwable) -> String,
    private val onChange: (AutopsyPage?) -> Unit,
) {
    var page: AutopsyPage? = null
        private set

    /** Goes up with every load, save and change of ID: an answer for an older one lands nowhere. */
    private var turn = 0

    private fun show(next: AutopsyPage?) {
        page = next
        onChange(next)
    }

    fun clear() {
        turn++
        show(null)
    }

    /** Reads the page of [day]; without one, of the day that was open, else of the newest purchase. What is held stays meanwhile. */
    fun load(symbol: String, day: LocalDate? = page?.takeIf { it.ticker == symbol }?.day) {
        val mine = ++turn
        val held = page?.takeIf { it.ticker == symbol }?.view
        show(AutopsyPage(symbol, held, CompanyLoad.Loading, day = day))
        scope.launch {
            val answer = attempt { read(symbol, day) }
            if (mine != turn) return@launch
            val view = answer.getOrNull()
            if (view != null) {
                stand(symbol, view, mine)
            } else {
                show(AutopsyPage(symbol, held, CompanyLoad.Failed, answer.exceptionOrNull()?.let(words), day = day))
            }
        }
    }

    /** Null once the server has it, else what went wrong, in words. */
    suspend fun save(symbol: String, draft: PurchaseDraft, replaces: LocalDate?): String? =
        change(symbol) { write(symbol, draft, replaces) }

    suspend fun remove(symbol: String, day: LocalDate): String? = change(symbol) {
        delete(symbol, day)
        // After the last one the form asks for a day again, with the hint on prices.
        page?.view?.takeIf { it.ticker == symbol && (it.days - day).isEmpty() }
            ?.copy(purchase = null, autopsy = null, story = null, storyWaiting = false, secUnavailable = false, days = emptyList())
            ?: read(symbol, null)
    }

    private suspend fun change(symbol: String, work: suspend () -> CompanyAutopsyView): String? {
        val mine = ++turn
        return scope.async {
            val answer = attempt { work() }
            val view = answer.getOrNull()
            when {
                mine != turn -> Unit
                view != null -> stand(symbol, view, mine)
                // The change ended a load that was under way: read again, or the page would load for ever.
                page?.load == CompanyLoad.Loading -> load(symbol)
            }
            answer.exceptionOrNull()?.let(words)
        }.await()
    }

    private fun stand(symbol: String, view: CompanyAutopsyView, mine: Int) {
        val day = view.purchase?.boughtOn
        val isWriting = view.storyWaiting && day != null
        show(AutopsyPage(symbol, view, CompanyLoad.Idle, isWriting = isWriting, day = day))
        if (isWriting) scope.launch { fetchStory(symbol, day!!, view, mine) }
    }

    /** Asks for the text, and when it takes longer looks again a few times. Without one the page keeps its fixed sentences. */
    private suspend fun fetchStory(symbol: String, day: LocalDate, view: CompanyAutopsyView, mine: Int) {
        val (first, writing) = attempt { askStory(symbol, day) }.getOrNull() ?: (null to true)
        var story = first
        var isWriting = writing
        for (pause in PAUSES_MS) {
            if (story != null || !isWriting || mine != turn) break
            delay(pause)
            val again = attempt { read(symbol, day) }.getOrNull() ?: continue
            // Changed or deleted on another phone meanwhile: this text is about another purchase, so its whole page is shown.
            if (again.purchase != view.purchase) {
                if (mine == turn) stand(symbol, again, mine)
                return
            }
            story = again.story
            isWriting = again.storyWaiting
        }
        if (mine == turn) show(AutopsyPage(symbol, view.copy(story = story, storyWaiting = false), CompanyLoad.Idle, day = day))
    }

    private suspend fun <T> attempt(block: suspend () -> T): Result<T> = try {
        Result.success(block())
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (error: Throwable) {
        Result.failure(error)
    }

    private companion object {
        val PAUSES_MS = listOf(4_000L, 6_000L, 10_000L, 15_000L)
    }
}
