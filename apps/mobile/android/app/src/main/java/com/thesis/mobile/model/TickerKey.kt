package com.thesis.mobile.model

/** One spelling to compare tickers by: BRK-B and BRK.B are one company. Never shown and never sent. */
fun tickerKey(ticker: String): String = ticker.trim().uppercase().replace('-', '.')
