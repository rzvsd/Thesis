package com.thesis.mobile.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The same rules as the server's `_lib/auth/device.ts`: a code the app accepts, the server accepts. */
class RecoveryCodeTest {
    @Test
    fun `a new code is complete and each one is different`() {
        val code = RecoveryCode.generate()
        assertEquals(RecoveryCode.LENGTH, code.length)
        assertEquals(code, RecoveryCode.normalize(code))
        assertNotEquals(code, RecoveryCode.generate())
    }

    @Test
    fun `the shown form reads back as the same code`() {
        val code = "7K2M9QXA0123456789ABCDEFGH"
        assertEquals("7K2M-9QXA-0123-4567-89AB-CDEF-GH", RecoveryCode.display(code))
        assertEquals(code, RecoveryCode.normalize(RecoveryCode.display(code)))
    }

    @Test
    fun `case, spaces and look-alike letters do not matter`() {
        assertEquals("7K2M9QXA0011456789ABCDEFGH", RecoveryCode.normalize(" 7k2m 9qxa oOil 4567 89ab cdef gh\n"))
    }

    @Test
    fun `an incomplete code or a foreign character is refused`() {
        assertNull(RecoveryCode.normalize(""))
        assertNull(RecoveryCode.normalize("7K2M9QXA0123456789ABCDEFG"))
        assertNull(RecoveryCode.normalize("7K2M9QXA0123456789ABCDEFGHJ"))
        assertNull(RecoveryCode.normalize("7K2M9QXA0123456789ABCDEFGU"))
    }
}
