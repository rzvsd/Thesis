package com.thesis.mobile.model

import java.security.SecureRandom

/**
 * The recovery code: the one secret behind this phone's data (DECISIONS D8, no accounts). The app makes it on first
 * open; the server works the login out from it and keeps no copy. 26 characters of Crockford base32 (130 random
 * bits). The rules match `_lib/auth/device.ts` on the server.
 */
object RecoveryCode {
    private const val ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    const val LENGTH = 26
    private const val GROUP = 4

    fun generate(random: SecureRandom = SecureRandom()): String =
        buildString(LENGTH) { repeat(LENGTH) { append(ALPHABET[random.nextInt(ALPHABET.length)]) } }

    /** [typed] as the server reads it (dashes, spaces and case do not matter; O is 0, I and L are 1), or null. */
    fun normalize(typed: String): String? {
        val code = buildString {
            typed.uppercase().forEach { c ->
                when {
                    c == '-' || c.isWhitespace() -> Unit
                    c == 'O' -> append('0')
                    c == 'I' || c == 'L' -> append('1')
                    else -> append(c)
                }
            }
        }
        return code.takeIf { it.length == LENGTH && it.all { c -> c in ALPHABET } }
    }

    /** In groups of four, for reading and copying by hand: "7K2M-9QXA-...". */
    fun display(code: String): String = code.chunked(GROUP).joinToString("-")
}
