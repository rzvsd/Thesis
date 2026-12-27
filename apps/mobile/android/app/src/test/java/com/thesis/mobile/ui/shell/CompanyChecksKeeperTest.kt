package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.CheckChange
import com.thesis.mobile.model.CheckDraft
import com.thesis.mobile.model.CheckDirection
import com.thesis.mobile.model.CheckMetric
import com.thesis.mobile.model.CheckStatus
import com.thesis.mobile.model.CompanyCheckView
import com.thesis.mobile.model.CompanyChecksView
import com.thesis.mobile.model.CompanyLoad
import com.thesis.mobile.network.ProductApiException
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class CompanyChecksKeeperTest {
    private var clock = 1_000_000L
    private var reads = 0
    private var readAnswer: () -> CompanyChecksView = { list() }
    private val writes = mutableListOf<List<CheckDraft>>()
    private val lost = mutableListOf<String>()
    /** What the next saves wait for; one that ends with an error fails its save. */
    private val gates = ArrayDeque<CompletableDeferred<Unit>>()

    private fun list(vararg drafts: CheckDraft) = CompanyChecksView(
        ticker = "MSFT",
        checks = drafts.map { d ->
            CompanyCheckView(
                d.id ?: "id-${d.metric}", CheckMetric.of(d.metric)!!, CheckDirection.entries.first { it.key == d.direction },
                d.limit, CheckStatus.NotReported, null,
            )
        },
        readings = emptyMap(), currency = "USD", maxChecks = 5, alerts = true,
    )

    private fun add(metric: String) = CheckChange.Put(CheckDraft(null, metric, "above", 10.0))
    private fun metrics(list: List<CheckDraft>) = list.map { it.metric }

    /** The keeper outlives the page, as the ViewModel's scope does. */
    private fun test(block: suspend CoroutineScope.(CompanyChecksKeeper) -> Unit) = runBlocking {
        val life = SupervisorJob()
        val keeper = CompanyChecksKeeper(
            scope = CoroutineScope(coroutineContext + life),
            read = { reads++; readAnswer() },
            write = { _, drafts ->
                writes += drafts
                gates.removeFirstOrNull()?.await()
                list(*drafts.toTypedArray())
            },
            onChange = {},
            onLost = { symbol, _ -> lost += symbol },
            now = { clock },
        )
        block(keeper)
        life.cancelAndJoin()
    }

    private suspend fun settle() = repeat(20) { yield() }

    @Test
    fun aPageOpenedAgainReadsOnlyWhatIsOld() = test { keeper ->
        keeper.loadIfOld("MSFT")
        settle()
        clock += 4 * 60_000
        keeper.loadIfOld("MSFT")
        settle()
        assertEquals(1, reads)
        clock += 61_000
        keeper.loadIfOld("MSFT")
        settle()
        assertEquals(2, reads)
        // An alert about new results does not wait for that.
        keeper.load("MSFT")
        settle()
        assertEquals(3, reads)
    }

    @Test
    fun aFailedReadKeepsTheOldNumbersAndIsTriedAgain() = test { keeper ->
        keeper.load("MSFT")
        settle()
        readAnswer = { throw IOException() }
        keeper.load("MSFT")
        settle()
        assertEquals(CompanyLoad.Failed, keeper.loadOf("MSFT"))
        assertNotNull(keeper.checks("MSFT"))
        readAnswer = { throw ProductApiException(404, "no") }
        keeper.loadIfOld("MSFT")
        settle()
        assertEquals(3, reads)
        assertEquals("a company the server does not know is no failure", CompanyLoad.Idle, keeper.loadOf("MSFT"))
    }

    @Test
    fun aSecondSaveWaitsForTheFirstAndKeepsItsLine() = test { keeper ->
        keeper.load("MSFT")
        settle()
        val first = CompletableDeferred<Unit>().also { gates += it }
        val one = async { keeper.save("MSFT", add("gross_margin")) }
        val two = async { keeper.save("MSFT", add("net_margin")) }
        settle()
        assertEquals("the second waits", 1, writes.size)
        first.complete(Unit)
        assertNull(one.await())
        assertNull(two.await())
        assertEquals(listOf("gross_margin", "net_margin"), metrics(writes.last()))
        assertEquals(2, keeper.checks("MSFT")!!.checks.size)
    }

    @Test
    fun aFailureIsToldToThePageOrElseToThePerson() = test { keeper ->
        keeper.load("MSFT")
        settle()
        gates += CompletableDeferred<Unit>().apply { completeExceptionally(IOException()) }
        assertNotNull("the page is there", keeper.save("MSFT", add("gross_margin")))
        assertEquals(emptyList<String>(), lost)

        val answer = CompletableDeferred<Unit>().also { gates += it }
        val page: Job = launch { keeper.save("MSFT", add("gross_margin")) }
        settle()
        page.cancelAndJoin()
        answer.completeExceptionally(IOException())
        settle()
        assertEquals(listOf("MSFT"), lost)

        // Saved after the page went: nothing to say.
        val fine = CompletableDeferred<Unit>().also { gates += it }
        val next = launch { keeper.save("MSFT", add("gross_margin")) }
        settle()
        next.cancelAndJoin()
        fine.complete(Unit)
        settle()
        assertEquals(1, lost.size)
        assertEquals(1, keeper.checks("MSFT")!!.checks.size)
    }

    @Test
    fun aCheckAddedOnAnotherPhoneSurvivesASaveOfAnOlderList() = test { keeper ->
        keeper.load("MSFT")
        settle()
        readAnswer = { list(CheckDraft("id-1", "net_margin", "above", 5.0)) }
        clock += 60_000
        assertNull(keeper.save("MSFT", add("gross_margin")))
        assertEquals(listOf("net_margin", "gross_margin"), metrics(writes.last()))
    }

    @Test
    fun aSaveThatWaitedNeverReachesAnotherId() = test { keeper ->
        keeper.load("MSFT")
        settle()
        val first = CompletableDeferred<Unit>().also { gates += it }
        val one = async { keeper.save("MSFT", add("gross_margin")) }
        val two = async { keeper.save("MSFT", add("net_margin")) }
        settle()
        keeper.clear()
        first.complete(Unit)
        one.await()
        assertNotNull(two.await())
        assertEquals(1, writes.size)
        assertNull(keeper.checks("MSFT"))
    }
}
