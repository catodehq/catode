package dev.catode.renderer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TrustedCertsTest {
    private val certificate = "abc".toByteArray()

    @Test
    fun `a fingerprint is sha256 and the digest in base64`() {
        // printf abc | openssl dgst -sha256 -binary | base64
        assertEquals("sha256/ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=", fingerprintOf(certificate))
    }

    @Test
    fun `trusts the certificates the page last named and no other`() {
        val trusted = TrustedCerts()
        assertFalse(trusted.trusts(certificate))
        trusted.replace(setOf(fingerprintOf(certificate)))
        assertTrue(trusted.trusts(certificate))
        assertFalse(trusted.trusts("abd".toByteArray()))
        trusted.replace(emptySet())
        assertFalse(trusted.trusts(certificate))
    }
}
