package dev.catode.renderer

import org.json.JSONException
import org.json.JSONObject

/*
 * What the renderer page and this app say to each other, each message one JSON text. The page's side
 * and the meaning of each message: packages/plugin-renderer/src/renderer/host/android/protocol.ts.
 */

sealed interface FromPage {
    data class SetSurface(
        val id: Int,
        val url: String,
        val frame: Frame,
        val order: List<Double>,
        val hidden: Boolean,
    ) : FromPage

    data class RemoveSurface(val id: Int) : FromPage

    data class ReloadSurface(val id: Int) : FromPage

    data class ExecuteInSurface(val id: Int, val code: String) : FromPage

    data class TrustCerts(val fingerprints: Set<String>) : FromPage

    data object Capture : FromPage

    data object Restart : FromPage
}

/** Null for what is not a message of the protocol. */
fun parseFromPage(text: String): FromPage? =
    try {
        val json = JSONObject(text)
        when (json.getString("type")) {
            "surface:set" -> FromPage.SetSurface(
                id = json.getInt("id"),
                url = json.getString("url"),
                frame = json.getJSONObject("frame").let {
                    Frame(it.getDouble("x"), it.getDouble("y"), it.getDouble("width"), it.getDouble("height"))
                },
                order = json.getJSONArray("order").let { order -> List(order.length(), order::getDouble) },
                hidden = json.getBoolean("hidden"),
            )
            "surface:remove" -> FromPage.RemoveSurface(json.getInt("id"))
            "surface:reload" -> FromPage.ReloadSurface(json.getInt("id"))
            "surface:execute" -> FromPage.ExecuteInSurface(json.getInt("id"), json.getString("code"))
            "trusted-certs" -> FromPage.TrustCerts(
                json.getJSONArray("fingerprints").let { all -> List(all.length(), all::getString).toSet() },
            )
            "capture" -> FromPage.Capture
            "restart" -> FromPage.Restart
            else -> null
        }
    } catch (_: JSONException) {
        null
    }

fun surfaceEvent(id: Int, event: String): String =
    JSONObject().put("type", "surface:event").put("id", id).put("event", event).toString()

fun failedLoad(id: Int, errorDescription: String, isMainFrame: Boolean): String =
    JSONObject()
        .put("type", "surface:event")
        .put("id", id)
        .put("event", "did-fail-load")
        .put("errorDescription", errorDescription)
        .put("isMainFrame", isMainFrame)
        .toString()

fun captured(png: String): String = JSONObject().put("type", "captured").put("png", png).toString()
