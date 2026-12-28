package com.thesis.mobile.data

import android.app.Activity
import android.content.Context
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.thesis.mobile.model.DeepDiveProduct
import com.thesis.mobile.ui.shell.DeepDiveKey
import com.thesis.mobile.ui.shell.DeepDiveOffer
import com.thesis.mobile.ui.shell.OfferNotice
import com.thesis.mobile.ui.shell.PlayPurchase
import com.thesis.mobile.ui.shell.PlayPurchases
import com.thesis.mobile.ui.shell.PlayStoreException
import com.thesis.mobile.ui.shell.silentStore
import kotlin.coroutines.resume
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout

/** How Google's payment window closed. */
sealed interface PaymentResult {
    data class Bought(val purchases: List<PlayPurchase>) : PaymentResult
    data object Cancelled : PaymentResult
    /** Google holds an earlier payment that has not been handed out yet: no second one until it is. */
    data object AlreadyOwned : PaymentResult
    data class Failed(val notice: OfferNotice) : PaymentResult
}

/**
 * Google Play's payment window for a Deep Dive (the products of [DeepDiveProduct], bought again for each period of each company). Nothing
 * connects to Google Play before the first call. The app never consumes or confirms a purchase: the server does, after
 * it has stored it (docs/rebuild/DECISIONS.md D9).
 */
class PlayBilling(
    context: Context,
    private val isOnline: () -> Boolean,
    private val onLatePurchase: () -> Unit
) : PlayPurchases {
    private val appContext = context.applicationContext
    private var payment: CompletableDeferred<PaymentResult>? = null
    private val details = mutableMapOf<DeepDiveProduct, ProductDetails>()

    private val client: BillingClient by lazy {
        BillingClient.newBuilder(appContext)
            .setListener { result, purchases -> onPurchases(result, purchases.orEmpty()) }
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build()
    }

    override suspend fun price(product: DeepDiveProduct): String = onGoogle {
        val query = QueryProductDetailsParams.newBuilder().setProductList(
            listOf(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(product.id)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build()
            )
        ).build()
        val (result, found) = suspendCancellableCoroutine { next ->
            client.queryProductDetailsAsync(query) { result, answer ->
                if (next.isActive) next.resume(result to answer.productDetailsList)
            }
        }
        check(result)
        val sold = found.firstOrNull { it.productId == product.id }
        val price = sold?.let(::offerOf)?.formattedPrice
            ?: throw PlayStoreException(OfferNotice.NoGooglePlay)
        details[product] = sold
        price
    }

    override suspend fun owned(): List<PlayPurchase> = onGoogle {
        val query = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build()
        val (result, found) = suspendCancellableCoroutine { next ->
            client.queryPurchasesAsync(query) { result, purchases ->
                if (next.isActive) next.resume(result to purchases)
            }
        }
        check(result)
        found.mapNotNull(::read)
    }

    /**
     * Opens Google's payment window over [activity] and waits until it closes. The purchase carries who bought it and
     * for which company and period; the server refuses one that carries anything else.
     */
    suspend fun buy(activity: Activity, userId: String, offered: DeepDiveOffer): PaymentResult = withContext(Dispatchers.Main.immediate) {
        val product = details[offered.product] ?: return@withContext PaymentResult.Failed(OfferNotice.NoGooglePlay)
        val offer = offerOf(product)
        val item = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(product)
            .apply { offer?.offerToken?.let(::setOfferToken) }
            .build()
        val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(item))
            .setObfuscatedAccountId(userId)
            .setObfuscatedProfileId(offered.dive.profileId)
            .build()
        payment?.cancel()
        val waiting = CompletableDeferred<PaymentResult>().also { payment = it }
        val launched = client.launchBillingFlow(activity, params)
        if (launched.responseCode != BillingResponseCode.OK) {
            payment = null
            return@withContext resultOf(launched, emptyList())
        }
        waiting.await()
    }

    private fun offerOf(product: ProductDetails) =
        product.oneTimePurchaseOfferDetails ?: product.oneTimePurchaseOfferDetailsList?.firstOrNull()

    private fun onPurchases(result: BillingResult, purchases: List<Purchase>) {
        val waiting = payment
        payment = null
        // No window of ours is open: a payment that was waiting for its money has come in.
        if (waiting == null || !waiting.complete(resultOf(result, purchases))) onLatePurchase()
    }

    private fun resultOf(result: BillingResult, purchases: List<Purchase>): PaymentResult = when (result.responseCode) {
        BillingResponseCode.OK -> PaymentResult.Bought(purchases.mapNotNull(::read))
        BillingResponseCode.USER_CANCELED -> PaymentResult.Cancelled
        BillingResponseCode.ITEM_ALREADY_OWNED -> PaymentResult.AlreadyOwned
        else -> PaymentResult.Failed(noticeOf(result).takeIf { it != OfferNotice.NoGooglePlay } ?: OfferNotice.PaymentFailed)
    }

    private fun read(purchase: Purchase): PlayPurchase? {
        val product = purchase.productsList.firstNotNullOfOrNull { DeepDiveProduct.find(it.productId) } ?: return null
        val ids = purchase.accountIdentifiers
        return PlayPurchase(
            token = purchase.purchaseToken,
            userId = ids?.obfuscatedAccountId,
            dive = DeepDiveKey.ofProfileId(ids?.obfuscatedProfileId),
            paid = purchase.purchaseState == Purchase.PurchaseState.PURCHASED,
            product = product
        )
    }

    /** [block] on a connected client. Google not answering ends in a notice, never in an endless wait. */
    private suspend fun <T> onGoogle(block: suspend () -> T): T = withContext(Dispatchers.Main.immediate) {
        try {
            withTimeout(TIMEOUT_MS) {
                connect()
                block()
            }
        } catch (_: TimeoutCancellationException) {
            throw PlayStoreException(silentStore(isOnline()))
        }
    }

    private suspend fun connect() {
        if (client.isReady) return
        val result = suspendCancellableCoroutine { next ->
            client.startConnection(object : BillingClientStateListener {
                override fun onBillingSetupFinished(result: BillingResult) {
                    if (next.isActive) next.resume(result)
                }

                // The client connects again by itself (enableAutoServiceReconnection).
                override fun onBillingServiceDisconnected() = Unit
            })
        }
        check(result)
    }

    private fun check(result: BillingResult) {
        if (result.responseCode != BillingResponseCode.OK) throw PlayStoreException(noticeOf(result))
    }

    private fun noticeOf(result: BillingResult): OfferNotice = when (result.responseCode) {
        BillingResponseCode.NETWORK_ERROR -> OfferNotice.Offline
        BillingResponseCode.SERVICE_UNAVAILABLE,
        BillingResponseCode.SERVICE_DISCONNECTED -> silentStore(isOnline())
        else -> OfferNotice.NoGooglePlay
    }

    private companion object {
        const val TIMEOUT_MS = 15_000L
    }
}
