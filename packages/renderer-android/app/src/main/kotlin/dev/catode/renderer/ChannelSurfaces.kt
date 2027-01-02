package dev.catode.renderer

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.graphics.Color
import android.net.http.SslError
import android.view.View
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

/**
 * The channels: one WebView each, placed and stacked as the page says. They are below the page's own
 * view, which is transparent where a channel is, so they get no touches.
 */
class ChannelSurfaces(
    private val container: FrameLayout,
    private val trustedCerts: TrustedCerts,
    private val postToPage: (String) -> Unit,
    private val onRendererGone: () -> Unit,
) {
    private class Surface(val view: WebView, var state: FromPage.SetSurface)

    private val surfaces = mutableMapOf<Int, Surface>()

    init {
        container.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            if (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop) {
                surfaces.values.forEach(::place)
            }
        }
    }

    fun set(state: FromPage.SetSurface) {
        val existing = surfaces[state.id]
        if (existing == null) {
            val surface = Surface(createView(state.id), state)
            surfaces[state.id] = surface
            container.addView(surface.view)
            place(surface)
            surface.view.loadUrl(state.url)
        } else {
            val previous = existing.state
            existing.state = state
            place(existing)
            if (previous.url != state.url) {
                existing.view.loadUrl(state.url)
            }
        }
        restack()
    }

    fun remove(id: Int) {
        val surface = surfaces.remove(id) ?: return
        container.removeView(surface.view)
        surface.view.destroy()
    }

    fun reload(id: Int) {
        val view = surfaces[id]?.view ?: return
        // For this load only: the client sets it back when the page has finished.
        view.settings.cacheMode = WebSettings.LOAD_NO_CACHE
        view.reload()
    }

    fun execute(id: Int, code: String) {
        surfaces[id]?.view?.evaluateJavascript(code, null)
    }

    fun destroyAll() {
        surfaces.values.forEach {
            container.removeView(it.view)
            it.view.destroy()
        }
        surfaces.clear()
    }

    private fun place(surface: Surface) {
        val rect = surface.state.frame.toPixels(container.width, container.height)
        surface.view.layoutParams = FrameLayout.LayoutParams(rect.width, rect.height).apply {
            leftMargin = rect.left
            topMargin = rect.top
        }
        surface.view.visibility = if (surface.state.hidden) View.INVISIBLE else View.VISIBLE
    }

    private fun restack() {
        stackingOf(surfaces.mapValues { it.value.state.order }).forEachIndexed { index, id ->
            surfaces.getValue(id).view.translationZ = index.toFloat()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createView(id: Int): WebView =
        WebView(container.context).apply {
            // As a <webview> in Electron: a page with no background of its own is over black.
            setBackgroundColor(Color.TRANSPARENT)
            // A view with a Z casts a shadow on the ones below it.
            outlineProvider = null
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = Client(id)
        }

    private inner class Client(private val id: Int) : WebViewClient() {
        private var failed = false

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            failed = false
        }

        override fun onPageFinished(view: WebView, url: String?) {
            view.settings.cacheMode = WebSettings.LOAD_DEFAULT
            // Also called for the error page of a load that failed.
            if (!failed) {
                postToPage(surfaceEvent(id, "dom-ready"))
                postToPage(surfaceEvent(id, "did-finish-load"))
            }
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) {
                failed = true
            }
            postToPage(failedLoad(id, error.description.toString(), request.isForMainFrame))
        }

        @SuppressLint("WebViewClientOnReceivedSslError")
        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            val certificate = error.certificate.x509Certificate?.encoded
            if (certificate != null && trustedCerts.trusts(certificate)) {
                handler.proceed()
                return
            }
            handler.cancel()
            if (error.url == surfaces[id]?.state?.url) {
                failed = true
                postToPage(failedLoad(id, certErrorName(error), isMainFrame = true))
            }
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            onRendererGone()
            return true
        }
    }
}

/** Chromium's name for what Android reports as a number. */
fun certErrorName(error: SslError): String =
    when (error.primaryError) {
        SslError.SSL_UNTRUSTED -> "ERR_CERT_AUTHORITY_INVALID"
        SslError.SSL_EXPIRED, SslError.SSL_NOTYETVALID, SslError.SSL_DATE_INVALID -> "ERR_CERT_DATE_INVALID"
        SslError.SSL_IDMISMATCH -> "ERR_CERT_COMMON_NAME_INVALID"
        else -> "ERR_CERT_INVALID"
    }
