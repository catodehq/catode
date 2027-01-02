package dev.catode.renderer

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Which gateway to show, and under which name. Opened by itself while there is no gateway, else from its own icon. */
class SettingsActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val config = RendererConfig.load(this)

        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
        }
        val bridgeUrl = form.field("Bridge URL", "ws://192.168.1.20:5100/", config.bridgeUrl, InputType.TYPE_TEXT_VARIATION_URI)
        val name = form.field("Renderer name", "main", config.rendererName, InputType.TYPE_TEXT_VARIATION_NORMAL)
        val token = form.field("Access token (optional)", "", config.token, InputType.TYPE_TEXT_VARIATION_PASSWORD)
        form.addView(
            Button(this).apply {
                text = "Save and show"
                setOnClickListener {
                    val next = RendererConfig(
                        bridgeUrl = bridgeUrl.text.toString().trim(),
                        rendererName = name.text.toString().trim(),
                        token = token.text.toString().trim(),
                    )
                    if (!next.bridgeUrl.startsWith("ws://") && !next.bridgeUrl.startsWith("wss://")) {
                        bridgeUrl.error = "A WebSocket URL: ws://… or wss://…"
                    } else if (next.rendererName.isEmpty()) {
                        name.error = "A name"
                    } else {
                        next.save(this@SettingsActivity)
                        startActivity(
                            Intent(this@SettingsActivity, MainActivity::class.java)
                                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NEW_TASK),
                        )
                        finish()
                    }
                }
            },
        )
        setContentView(ScrollView(this).apply { addView(form) })
    }

    private fun LinearLayout.field(label: String, example: String, value: String, variation: Int): EditText {
        addView(TextView(context).apply { text = label })
        return EditText(context).apply {
            hint = example
            inputType = InputType.TYPE_CLASS_TEXT or variation
            setSingleLine()
            setText(value)
        }.also(::addView)
    }
}
