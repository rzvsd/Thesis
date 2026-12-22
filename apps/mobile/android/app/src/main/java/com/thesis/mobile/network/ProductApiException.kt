package com.thesis.mobile.network

class ProductApiException(
    val code: Int,
    override val message: String,
    val errorCode: String? = null,
    val feature: String? = null
) : RuntimeException(message)
