package dev.catode.renderer

import java.security.MessageDigest
import java.util.Base64

/** `sha256/<base64>` of the certificate in DER form: what the gateway's `certs` holds. */
fun fingerprintOf(certificate: ByteArray): String =
    "sha256/" + Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(certificate))

/** The certificates a page may have although no authority signed them. */
class TrustedCerts {
    @Volatile
    private var fingerprints: Set<String> = emptySet()

    fun replace(next: Set<String>) {
        fingerprints = next
    }

    fun trusts(certificate: ByteArray): Boolean = fingerprintOf(certificate) in fingerprints
}
