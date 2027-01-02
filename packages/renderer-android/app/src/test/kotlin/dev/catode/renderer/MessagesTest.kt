package dev.catode.renderer

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class MessagesTest {
    // As the page sends them: see the run of the built page in plugin-renderer.
    @Test
    fun `reads a surface as the page sends it`() {
        val text = """{"type":"surface:set","id":3,"url":"https://c.example/","frame":{"x":10,"y":80,"width":80,"height":20},"order":[4,0],"hidden":false}"""
        assertEquals(
            FromPage.SetSurface(3, "https://c.example/", Frame(10.0, 80.0, 80.0, 20.0), listOf(4.0, 0.0), false),
            parseFromPage(text),
        )
    }

    @Test
    fun `reads the other messages`() {
        assertEquals(FromPage.RemoveSurface(2), parseFromPage("""{"type":"surface:remove","id":2}"""))
        assertEquals(FromPage.ReloadSurface(2), parseFromPage("""{"type":"surface:reload","id":2}"""))
        assertEquals(
            FromPage.ExecuteInSurface(2, "window.ran = 1"),
            parseFromPage("""{"type":"surface:execute","id":2,"code":"window.ran = 1"}"""),
        )
        assertEquals(
            FromPage.TrustCerts(setOf("sha256/YQ==")),
            parseFromPage("""{"type":"trusted-certs","fingerprints":["sha256/YQ=="]}"""),
        )
        assertEquals(FromPage.Capture, parseFromPage("""{"type":"capture"}"""))
        assertEquals(FromPage.Restart, parseFromPage("""{"type":"restart"}"""))
    }

    @Test
    fun `what is not a message of the protocol is null`() {
        assertNull(parseFromPage("not JSON"))
        assertNull(parseFromPage("""{"type":"something else"}"""))
        assertNull(parseFromPage("""{"type":"surface:set","id":1}"""))
        assertNull(parseFromPage("""{"id":1}"""))
    }

    @Test
    fun `writes the events as the page reads them`() {
        val ready = JSONObject(surfaceEvent(7, "dom-ready"))
        assertEquals("surface:event", ready.getString("type"))
        assertEquals(7, ready.getInt("id"))
        assertEquals("dom-ready", ready.getString("event"))

        val failed = JSONObject(failedLoad(7, "net::ERR_CONNECTION_REFUSED", isMainFrame = false))
        assertEquals("did-fail-load", failed.getString("event"))
        assertEquals("net::ERR_CONNECTION_REFUSED", failed.getString("errorDescription"))
        assertFalse(failed.getBoolean("isMainFrame"))

        val png = JSONObject(captured("cG5n"))
        assertEquals("captured", png.getString("type"))
        assertEquals("cG5n", png.getString("png"))
    }
}
