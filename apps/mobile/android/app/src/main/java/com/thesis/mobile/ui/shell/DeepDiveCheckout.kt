package com.thesis.mobile.ui.shell

import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.model.DeepDiveQuestion
import com.thesis.mobile.network.ProductApiException
import com.thesis.mobile.ui.RefreshFailure
import java.io.IOException
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

/*
 * Buying one Deep Dive (docs/rebuild/DECISIONS.md D9). The server decides whether Deep Dives cost anything: while sales
 * are off `POST /jobs` never answers 402 `payment_required`, so none of this runs and the app shows no price. The phone
 * only shows Google's payment window and hands the purchase to the server, which asks Google, stores it and consumes it.
 */

/** The server's answer to a build that has to be paid for first. */
const val PAYMENT_REQUIRED = "payment_required"

/** Where the offer on a `DeepDiveRunning` entry stands. */
enum class OfferStep {
    /** Asking Google Play for the price, or whether an earlier payment is waiting. */
    Loading,
    ForSale,
    /** Google's payment window is open. */
    Paying,
    /** Paid; the server is asking Google. */
    Confirming,
    /** Google has not received the money yet (cash, bank transfer). */
    Pending,
    /** Paid, but the server could not confirm it yet. Nobody is asked to pay again from here. */
    Unconfirmed,
    /** Google Play gave no price. */
    Unavailable;

    /** A payment was started and its end is not known. */
    val isPaymentOpen: Boolean get() = this == Pending || this == Unconfirmed

    /** No payment runs or waits, so an earlier purchase may be looked up. */
    val canRestore: Boolean get() = this == Loading || this == ForSale || this == Unavailable
}

/** The offer to buy the Deep Dive on one [period] of [ticker] (null: the newest). [price] is Google's own text ("€9.99"), never made in the app. */
data class DeepDiveOffer(
    val ticker: String,
    val step: OfferStep = OfferStep.Loading,
    val price: String? = null,
    val notice: OfferNotice? = null,
    val period: String? = null,
    /** The server's own sentence when it said no to the last try. */
    val refusal: String? = null,
    /** What it is sold as, as the server said (D35). */
    val product: DeepDiveProduct = DeepDiveProduct.Full
) {
    val dive: DeepDiveKey get() = DeepDiveKey(ticker, period)

    /** Opened while the payment for [other] ran, so nobody has asked for its price yet. */
    fun waitedFor(other: DeepDiveKey): Boolean = dive != other && step == OfferStep.Loading

    /** This offer after a try to buy ended with [error]. Only a call that did not come through is about the connection. */
    fun failedWith(error: Throwable): DeepDiveOffer = when (error) {
        is PlayStoreException -> copy(notice = error.notice, refusal = null)
        is IOException -> copy(notice = OfferNotice.Offline, refusal = null)
        else -> copy(notice = null, refusal = RefreshFailure.messageFor(error))
    }

    companion object {
        fun of(
            dive: DeepDiveKey,
            step: OfferStep = OfferStep.Loading,
            notice: OfferNotice? = null,
            product: DeepDiveProduct = DeepDiveProduct.Full
        ) = DeepDiveOffer(dive.ticker, step, notice = notice, period = dive.period, product = product)
    }
}

/**
 * What the offer says about the company (`GET /v1/purchases/deep-dive/:ticker`), counted by the report's own rules:
 * [failed] of its four tests fail and [unknown] of them have no numbers. A number that is not reported is null.
 */
data class OfferPreview(
    val ticker: String,
    val company: String,
    val failed: Int,
    val unknown: Int,
    val currency: String,
    val sales: Double?,
    /** Net profit out of every 100 of sales; below zero for a loss. */
    val profitPer100: Int?,
    val salesBefore: Double?,
    val salesBeforeYears: Int?,
    /** The period that was asked about; null for the newest. */
    val period: String? = null,
    /** The full year the numbers are of: for a quarter the last one before it. */
    val fiscalYear: Int? = null,
    /** What the report answers from these numbers. */
    val questions: List<DeepDiveQuestion> = emptyList(),
    /** Whether the report can say what a share could be worth; null when the server did not say. */
    val hasValueEstimate: Boolean? = null
) {
    val dive: DeepDiveKey get() = DeepDiveKey(ticker, period)

    companion object {
        const val TESTS = 4
    }
}

/** What a found purchase paid for. [reportId] is null when its Deep Dive was never made, so it can still be started. */
data class RestoredPurchase(val dive: DeepDiveKey, val reportId: String?)

fun restoredPurchase(ticker: String, answer: JSONObject): RestoredPurchase {
    val data = answer.optJSONObject("data")
    fun text(key: String) = data?.takeUnless { it.isNull(key) }?.optString(key)?.trim()?.ifBlank { null }
    return RestoredPurchase(DeepDiveKey.of(ticker, text("period")), text("report_id"))
}

/** Looking up an earlier purchase by its order number: [error] is null while it runs, else what went wrong, in words. */
data class RestoreTry(val error: String? = null) {
    val isBusy: Boolean get() = error == null
}

/** Why the last try did not end in a Deep Dive. */
enum class OfferNotice { Offline, NoGooglePlay, PaymentFailed, EarlierPaymentOpen, OtherCode, SecondPayment }

/** Google Play does not answer: with a working connection it is missing or switched off, and checking the connection is no help. */
fun silentStore(online: Boolean): OfferNotice = if (online) OfferNotice.NoGooglePlay else OfferNotice.Offline

/**
 * Whether the server still wants a payment, asked with [order] (`POST /jobs`) when Buy is tapped: the same Deep Dive may
 * have been paid for on another phone since the price was shown. What it is sold as now; null when it needs no payment. Any other failure is thrown.
 */
suspend fun stillForSale(order: suspend () -> Unit): DeepDiveProduct? = try {
    order()
    null
} catch (error: ProductApiException) {
    if (error.errorCode != PAYMENT_REQUIRED) throw error
    DeepDiveProduct.of(error.product)
}

/** A purchase Google Play lists on this phone: not yet handed out by the server. [dive]: what it pays for. */
data class PlayPurchase(
    val token: String,
    val userId: String?,
    val dive: DeepDiveKey?,
    val paid: Boolean,
    val product: DeepDiveProduct = DeepDiveProduct.Full
)

/** Google Play could not answer. */
class PlayStoreException(val notice: OfferNotice) : Exception(notice.name)

/** What the app asks Google Play (`PlayBilling`; a fake in tests). Every call may throw [PlayStoreException]. */
interface PlayPurchases {
    suspend fun price(product: DeepDiveProduct): String
    suspend fun owned(): List<PlayPurchase>
}

/** `POST /v1/purchases/deep-dive`: true when paid, false while Google waits for the money. */
fun interface PurchaseRecorder {
    suspend fun record(dive: DeepDiveKey, token: String, product: DeepDiveProduct): Boolean
}

/** What handing the phone's purchases to the server gave. */
data class Delivery(
    val paid: Set<DeepDiveKey> = emptySet(),
    val pending: Set<DeepDiveKey> = emptySet(),
    /** Paid on this phone, but the server could not confirm it now. */
    val unconfirmed: Set<DeepDiveKey> = emptySet(),
    /** A purchase made with another recovery code. */
    val otherCode: Boolean = false,
    /** Not taken by the server (paid a second time, or it cannot be made), so Google gives the money back. */
    val alreadyPaid: Set<DeepDiveKey> = emptySet()
) {
    /** Something has to be looked at again later. */
    val open: Boolean get() = pending.isNotEmpty() || unconfirmed.isNotEmpty()

    /** A payment for the company of [dive] was handed in: maybe the one for [dive], under its other name. */
    fun paysCompanyOf(dive: DeepDiveKey): Boolean = paid.any { it.ticker == dive.ticker }

    /** What the person has to know about a payment on this phone that opens nothing. */
    val notice: OfferNotice?
        get() = when {
            alreadyPaid.isNotEmpty() -> OfferNotice.SecondPayment
            otherCode -> OfferNotice.OtherCode
            else -> null
        }
}

class DeepDiveCheckout(
    private val play: PlayPurchases,
    private val server: PurchaseRecorder,
    private val pause: suspend (Long) -> Unit = { delay(it) }
) {
    private val oneAtATime = Mutex()

    /**
     * Hands every purchase Google still lists to the server. Safe to repeat: the server knows a purchase it has seen,
     * and Google stops listing it once the server has consumed it. [fresh] are the purchases a payment just gave,
     * which Google may not list yet.
     */
    suspend fun deliver(userId: String, fresh: List<PlayPurchase> = emptyList()): Delivery = oneAtATime.withLock {
        val listed = try {
            play.owned()
        } catch (error: PlayStoreException) {
            if (fresh.isEmpty()) throw error
            emptyList()
        }
        // Google's list is the newer word on a purchase that is in both.
        (listed + fresh).distinctBy { it.token }.fold(Delivery()) { sum, purchase ->
            val dive = purchase.dive
            when {
                dive == null || purchase.userId != userId -> sum.copy(otherCode = true)
                !purchase.paid -> sum.copy(pending = sum.pending + dive)
                else -> when (record(dive, purchase)) {
                    Answer.Paid -> sum.copy(paid = sum.paid + dive)
                    Answer.Pending -> sum.copy(pending = sum.pending + dive)
                    Answer.Unconfirmed -> sum.copy(unconfirmed = sum.unconfirmed + dive)
                    Answer.OtherCode -> sum.copy(otherCode = true)
                    Answer.AlreadyPaid -> sum.copy(alreadyPaid = sum.alreadyPaid + dive)
                    // Google took it back (refunded or canceled).
                    Answer.Void -> sum
                }
            }
        }
    }

    /**
     * The offer for [dive]: null when it turns out to be paid already, so the build can start. [newest] and [asked] as in
     * [after]; [product] is what the server sells it as.
     */
    suspend fun open(
        dive: DeepDiveKey,
        userId: String,
        newest: String? = null,
        asked: Boolean = true,
        product: DeepDiveProduct = DeepDiveProduct.Full
    ): DeepDiveOffer? {
        val offer = DeepDiveOffer.of(dive, product = product)
        return try {
            val delivery = deliver(userId)
            after(offer, delivery, newest, asked) {
                offer.copy(step = OfferStep.ForSale, price = play.price(product), notice = delivery.notice)
            }
        } catch (error: PlayStoreException) {
            offer.copy(step = OfferStep.Unavailable, notice = error.notice)
        }
    }

    /**
     * What [offer] becomes after [delivery]; [otherwise] when nothing on this phone is for it. The newest
     * period is paid for with or without its name ([newest], when known), and only the server knows which period a payment
     * was used for. So a payment for this company that was handed in just now leaves the offer [OfferStep.Loading]: the build
     * has to be asked for again before a price is shown. [asked]: that was done, and the answer was "payment required".
     */
    suspend fun after(
        offer: DeepDiveOffer,
        delivery: Delivery,
        newest: String? = null,
        asked: Boolean = true,
        otherwise: suspend () -> DeepDiveOffer
    ): DeepDiveOffer? {
        val dive = offer.dive
        fun at(step: OfferStep) = DeepDiveOffer.of(dive, step, product = offer.product)
        fun Set<DeepDiveKey>.mayPayFor() = any { it.mayBe(dive, newest) }
        return when {
            dive in delivery.paid -> null
            // Bought before, mostly: asking for the build opens it, or says why not.
            !asked && dive in delivery.alreadyPaid -> at(OfferStep.Loading)
            !asked && delivery.paysCompanyOf(dive) -> at(OfferStep.Loading)
            delivery.unconfirmed.mayPayFor() -> at(OfferStep.Unconfirmed)
            delivery.pending.mayPayFor() -> at(OfferStep.Pending)
            else -> otherwise()
        }
    }

    private enum class Answer { Paid, Pending, Unconfirmed, OtherCode, AlreadyPaid, Void }

    private suspend fun record(dive: DeepDiveKey, purchase: PlayPurchase): Answer {
        var tries = 0
        while (true) {
            try {
                return if (server.record(dive, purchase.token, purchase.product)) Answer.Paid else Answer.Pending
            } catch (error: ProductApiException) {
                when (error.errorCode) {
                    "purchase_not_valid" -> return Answer.Void
                    "purchase_mismatch" -> return Answer.OtherCode
                    "already_paid" -> return Answer.AlreadyPaid
                }
            } catch (_: IOException) {
                // No connection: the purchase stays on the phone and is sent again.
            }
            if (++tries == TRIES) return Answer.Unconfirmed
            pause(RETRY_MS * tries)
        }
    }

    private companion object {
        const val TRIES = 3
        const val RETRY_MS = 1_500L
    }
}
