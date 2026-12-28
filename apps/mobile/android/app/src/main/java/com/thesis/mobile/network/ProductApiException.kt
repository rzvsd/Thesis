package com.thesis.mobile.network

class ProductApiException(
    val code: Int,
    override val message: String,
    val errorCode: String? = null,
    val feature: String? = null,
    /** With 402 `payment_required`: what it is sold as in Google Play. */
    val product: String? = null
) : RuntimeException(message) {
    /** The answer was not from Thesis, or came only in part ([ApiAnswer]). */
    val isUnreadable: Boolean get() = errorCode == ApiAnswer.UNREADABLE
}
