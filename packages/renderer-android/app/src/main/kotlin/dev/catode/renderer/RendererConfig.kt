package dev.catode.renderer

import android.content.Context
import android.content.Intent
import org.json.JSONObject

data class RendererConfig(val bridgeUrl: String, val rendererName: String, val token: String) {
    val isComplete: Boolean get() = bridgeUrl.isNotBlank() && rendererName.isNotBlank()

    /** What the page expects as `window.catode.config`: the RendererConfig of plugin-renderer. */
    fun toPageConfig(): JSONObject =
        JSONObject()
            .put("bridgeUrl", bridgeUrl)
            .put("rendererName", rendererName)
            .put("reconnectMs", 1000)
            .put("fullscreen", true)
            .put("kiosk", false)
            .put("width", 0)
            .put("height", 0)
            .put("devtools", false)
            .put("splash", true)
            .apply {
                if (token.isNotEmpty()) {
                    put("token", token)
                }
            }

    fun save(context: Context) {
        preferences(context).edit()
            .putString(BRIDGE_URL, bridgeUrl)
            .putString(NAME, rendererName)
            .putString(TOKEN, token)
            .apply()
    }

    companion object {
        private const val BRIDGE_URL = "bridge-url"
        private const val NAME = "name"
        private const val TOKEN = "token"

        fun load(context: Context): RendererConfig =
            preferences(context).let {
                RendererConfig(
                    bridgeUrl = it.getString(BRIDGE_URL, "") ?: "",
                    rendererName = it.getString(NAME, "main") ?: "main",
                    token = it.getString(TOKEN, "") ?: "",
                )
            }

        /**
         * Settings given with the first start, for setting a tablet up without touching it:
         * `adb shell am start -n dev.catode.renderer/.MainActivity --es bridge-url ws://192.168.1.20:5100/`.
         * Only while no gateway is set: any app on the device can send this intent, and one that
         * could change the gateway would be sent the token. Returns whether anything was saved.
         */
        fun saveFrom(intent: Intent, context: Context): Boolean {
            val current = load(context)
            val bridgeUrl = intent.getStringExtra(BRIDGE_URL)
            if (current.bridgeUrl.isNotBlank() || bridgeUrl.isNullOrBlank()) {
                return false
            }
            RendererConfig(
                bridgeUrl = bridgeUrl,
                rendererName = intent.getStringExtra(NAME) ?: current.rendererName,
                token = intent.getStringExtra(TOKEN) ?: current.token,
            ).save(context)
            return true
        }

        private fun preferences(context: Context) = context.getSharedPreferences("renderer", Context.MODE_PRIVATE)
    }
}
