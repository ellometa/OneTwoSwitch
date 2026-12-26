package com.switchlite.app.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.net.Uri
import android.view.ViewGroup.LayoutParams
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.compose.ui.graphics.Color as ComposeColor
import com.switchlite.app.Config
import java.io.IOException

private const val PAGE_HOST = "judge.switchlite.local" // never looked up: every request is answered from the app

/**
 * The big screen on a phone: the same lobby page the laptop shows, in landscape.
 * [server] is the hosting phone; [join] is what to type on the other phones.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun JudgeScreen(server: String, join: String, onSetup: () -> Unit) {
    val activity = LocalContext.current as Activity
    var announce by remember { mutableStateOf(true) }
    DisposableEffect(Unit) {
        val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
        activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        bars.hide(WindowInsetsCompat.Type.systemBars())
        onDispose {
            activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            bars.show(WindowInsetsCompat.Type.systemBars())
        }
    }
    LaunchedEffect(Unit) {
        kotlinx.coroutines.delay(3500)
        announce = false
    }
    Box(Modifier.fillMaxSize().background(ComposeColor.Black)) {
        key(join) { AndroidView( // a new address (hotspot switched on) reloads the page
            modifier = Modifier.fillMaxSize(),
            factory = { context ->
                WebView(context).apply {
                    // without a real size the page thinks the screen is 0 high, and the 3D backdrop vanishes
                    layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
                    setBackgroundColor(Color.BLACK)
                    settings.javaScriptEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = false // the cue must sound without a tap
                    settings.useWideViewPort = true
                    settings.loadWithOverviewMode = true
                    webViewClient = AssetClient
                    webChromeClient = object : WebChromeClient() { // page errors show up in logcat
                        override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                            Log.i("judge", "${m.message()} (${m.sourceId().substringAfterLast('/')}:${m.lineNumber()})")
                            return true
                        }
                    }
                    loadUrl("http://$PAGE_HOST/lobby.html?server=$server:${Config.SERVER_PORT}&join=${Uri.encode(join)}")
                }
            },
            onRelease = { it.destroy() },
        ) }
        // the way out of the big screen: bottom right is the one corner the page leaves empty
        TextButton(onClick = onSetup, modifier = Modifier.align(Alignment.BottomEnd)) {
            Text("☰ Setup", color = ComposeColor.White, fontSize = 16.sp, modifier = Modifier.background(ComposeColor(0xB0000000)).padding(horizontal = 10.dp, vertical = 4.dp))
        }
        if (announce) Text(
            "You are the judge. Set this phone down.",
            color = ComposeColor.White, fontSize = 22.sp, fontWeight = FontWeight.Bold,
            modifier = Modifier.align(Alignment.Center).background(ComposeColor(0xF0000000)).padding(28.dp),
        )
    }
}

private object AssetClient : WebViewClient() {
    private val TYPES = mapOf("html" to "text/html", "css" to "text/css", "js" to "text/javascript")

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        if (request.url.host != PAGE_HOST) return null // the WebSocket to the host goes over the network
        val path = request.url.path!!.removePrefix("/")
        val type = TYPES[path.substringAfterLast('.')] ?: "application/octet-stream"
        return try {
            var bytes = view.context.assets.open("web/$path").readBytes()
            // lay the page out as a 1400 wide screen and let the WebView scale it to the phone
            if (path == "lobby.html") bytes = String(bytes).replace("width=device-width, initial-scale=1", "width=1400").toByteArray()
            WebResourceResponse(type, "utf-8", bytes.inputStream())
        } catch (_: IOException) {
            WebResourceResponse(type, "utf-8", 404, "Not found", emptyMap(), "".byteInputStream())
        }
    }
}
