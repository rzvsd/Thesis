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
    fun normalize(typed: String): String? = clean(typed).takeIf { it.length == LENGTH && foreignSign(typed) == null }

    /** How many of the code's [LENGTH] characters [typed] has: without its dashes and spaces. */
    fun count(typed: String): Int = clean(typed).length

    /** The first sign in [typed] that no code has ("U", "."); null when there is none. */
    fun foreignSign(typed: String): Char? = clean(typed).firstOrNull { it !in ALPHABET }

    private fun clean(typed: String): String = buildString {
        typed.uppercase().forEach { c ->
            when {
                isGap(c) -> Unit
                c == 'O' -> append('0')
                c == 'I' || c == 'L' -> append('1')
                else -> append(c)
            }
        }
    }

    /** Spaces and every kind of dash: notes apps turn "-" into a longer one, and add signs that nobody sees. */
    private fun isGap(c: Char): Boolean = c.isWhitespace() || c == '\u2212' ||
        c.category == CharCategory.DASH_PUNCTUATION || c.category == CharCategory.FORMAT

    /** In groups of four, for reading and copying by hand: "7K2M-9QXA-...". */
    fun display(code: String): String = code.chunked(GROUP).joinToString("-")
}
