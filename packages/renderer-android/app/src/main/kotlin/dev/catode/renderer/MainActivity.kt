package dev.catode.renderer

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.graphics.Color
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.util.Log
import android.view.Gravity
import android.view.PixelCopy
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

/**
 * The renderer: the page of plugin-renderer in a transparent WebView over the whole screen, and below
 * it the channels that page asks for. The page decides everything; this only draws.
 */
class MainActivity : Activity() {
    private val trustedCerts = TrustedCerts()
    private val encoder = Executors.newSingleThreadExecutor()
    private var page: WebView? = null
    private var channels: ChannelSurfaces? = null
    private var toPage: JavaScriptReplyProxy? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        RendererConfig.saveFrom(intent, this)
        val config = RendererConfig.load(this)
        if (!config.isComplete) {
            startActivity(Intent(this, SettingsActivity::class.java))
            finish()
            return
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val problem = webViewProblem()
        if (problem != null) {
            showProblem(problem)
            return
        }
        WebView.setWebContentsDebuggingEnabled(applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0)
        show(config)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (RendererConfig.saveFrom(intent, this)) {
            restart()
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            hideSystemBars()
        }
    }

    override fun onDestroy() {
        destroyViews()
        encoder.shutdown()
        super.onDestroy()
    }

    @SuppressLint("SetJavaScriptEnabled", "RequiresFeature")
    private fun show(config: RendererConfig) {
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        val channelLayer = FrameLayout(this)
        val surfaces = ChannelSurfaces(channelLayer, trustedCerts, ::postToPage, ::restart)
        val assets = WebViewAssetLoader.Builder()
            .setDomain(PAGE_HOST)
            // http, not https: the page may then open the ws:// and http:// URLs of a gateway without TLS.
            .setHttpAllowed(true)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val view = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = PageClient(assets)
        }
        // Before the page's own scripts: what Electron's preload script does.
        WebViewCompat.addDocumentStartJavaScript(
            view,
            "window.catode = { config: ${config.toPageConfig()} };",
            setOf(PAGE_ORIGIN),
        )
        WebViewCompat.addWebMessageListener(view, "catodeAndroid", setOf(PAGE_ORIGIN)) { _, message, _, isMainFrame, reply ->
            val text = message.data
            if (isMainFrame && text != null) {
                toPage = reply
                handle(text, surfaces)
            }
        }

        root.addView(channelLayer, MATCH_PARENT, MATCH_PARENT)
        root.addView(view, MATCH_PARENT, MATCH_PARENT)
        setContentView(root)
        page = view
        channels = surfaces
        view.loadUrl("$PAGE_ORIGIN/renderer/index.html")
    }

    private fun handle(text: String, surfaces: ChannelSurfaces) {
        when (val message = parseFromPage(text)) {
            is FromPage.SetSurface -> surfaces.set(message)
            is FromPage.RemoveSurface -> surfaces.remove(message.id)
            is FromPage.ReloadSurface -> surfaces.reload(message.id)
            is FromPage.ExecuteInSurface -> surfaces.execute(message.id, message.code)
            is FromPage.TrustCerts -> trustedCerts.replace(message.fingerprints)
            FromPage.Capture -> capture()
            FromPage.Restart -> restart()
            null -> Log.w(TAG, "not a message of the protocol: ${text.take(200)}")
        }
    }

    @SuppressLint("RequiresFeature")
    private fun postToPage(message: String) {
        toPage?.postMessage(message)
    }

    /** The window's own pixels, channels included. No permission and no prompt, unlike a capture of the screen. */
    private fun capture() {
        val root = window.decorView
        if (root.width == 0 || root.height == 0) {
            return
        }
        val bitmap = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        PixelCopy.request(
            window,
            bitmap,
            { result ->
                if (result != PixelCopy.SUCCESS) {
                    Log.e(TAG, "capture failed: $result")
                    return@request
                }
                encoder.execute {
                    val png = ByteArrayOutputStream()
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, png)
                    bitmap.recycle()
                    val encoded = Base64.encodeToString(png.toByteArray(), Base64.NO_WRAP)
                    runOnUiThread { postToPage(captured(encoded)) }
                }
            },
            Handler(Looper.getMainLooper()),
        )
    }

    /** Everything anew. Also after a crash of the process all WebViews of an app share: none of them is usable then. */
    private fun restart() {
        destroyViews()
        recreate()
    }

    private fun destroyViews() {
        channels?.destroyAll()
        channels = null
        toPage = null
        page?.let {
            (it.parent as? FrameLayout)?.removeView(it)
            it.destroy()
        }
        page = null
    }

    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.let {
                it.hide(WindowInsets.Type.systemBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        }
    }

    /** Why the device's WebView cannot run the renderer, or null when it can. */
    private fun webViewProblem(): String? {
        val version = WebViewCompat.getCurrentWebViewPackage(this)?.versionName
            ?: return "This device has no Android System WebView."
        val major = version.substringBefore('.').toIntOrNull() ?: 0
        if (major < MINIMUM_WEBVIEW) {
            return "Android System WebView $version is too old. catode needs version $MINIMUM_WEBVIEW or newer: update it in the app store of this device."
        }
        val missing = listOf(WebViewFeature.DOCUMENT_START_SCRIPT, WebViewFeature.WEB_MESSAGE_LISTENER)
            .filterNot(WebViewFeature::isFeatureSupported)
        if (missing.isNotEmpty()) {
            return "Android System WebView $version lacks ${missing.joinToString()}."
        }
        return null
    }

    private fun showProblem(problem: String) {
        setContentView(
            TextView(this).apply {
                text = problem
                textSize = 20f
                gravity = Gravity.CENTER
                setTextColor(Color.WHITE)
                setBackgroundColor(Color.BLACK)
                setPadding(48, 48, 48, 48)
            },
        )
    }

    private inner class PageClient(private val assets: WebViewAssetLoader) : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            assets.shouldInterceptRequest(request.url)

        // For the pages of layers, which are frames of the page.
        @SuppressLint("WebViewClientOnReceivedSslError")
        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            val certificate = error.certificate.x509Certificate?.encoded
            if (certificate != null && trustedCerts.trusts(certificate)) {
                handler.proceed()
            } else {
                handler.cancel()
            }
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            restart()
            return true
        }
    }

    private companion object {
        const val TAG = "catode"
        const val PAGE_HOST = "appassets.androidplatform.net"
        const val PAGE_ORIGIN = "http://$PAGE_HOST"
        const val MATCH_PARENT = FrameLayout.LayoutParams.MATCH_PARENT

        /** The Chromium the page is built for: `build.target` in plugin-renderer's vite.config.ts. */
        const val MINIMUM_WEBVIEW = 130
    }
}
