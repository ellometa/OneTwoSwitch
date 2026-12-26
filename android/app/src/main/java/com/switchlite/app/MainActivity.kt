package com.switchlite.app

import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.os.Vibrator
import android.os.VibrationEffect
import android.view.KeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.switchlite.app.host.HostServer
import com.switchlite.app.host.hostAddresses
import com.switchlite.app.net.SyncClient
import com.switchlite.app.net.WifiBinding
import com.switchlite.app.timesync.Estimate
import com.switchlite.app.ui.AppScreen
import org.json.JSONArray
import org.json.JSONObject

private const val LOOPBACK = "127.0.0.1" // the host phone plays against its own server

class MainActivity : ComponentActivity() {
    private var status by mutableStateOf("Not connected")
    private var estimate by mutableStateOf<Estimate?>(null)
    private var wifiBound by mutableStateOf(false)

    private lateinit var wifi: WifiBinding
    private var phoneView by mutableStateOf<PhoneView?>(null)

    private val sync: SyncClient = SyncClient(
        onStatus = { status = it },
        onEstimate = { estimate = it },
        onMessage = ::onServerMessage,
        onLost = {
            phoneView = null
            runner.stop()
        },
    )
    private val runner = GameRunner(offsetNs = { sync.offsetNs }, onReplay = { round, rows, events ->
        sync.send(
            JSONObject().put("type", "replay").put("round", round)
                .put("samples", JSONArray(rows.map { r -> JSONArray(r.toList()) }))
                .put("events", JSONArray(events.map { e -> JSONObject().put("kind", e.kind).put("t", e.tMs).apply { e.deg?.let { put("deg", it) } } })),
        )
    }) { game, kind, round, phoneNs, serverNs, value ->
        sync.send(
            JSONObject().put("type", "input").put("game", game).put("kind", kind).put("round", round)
                .put("phoneTimeNs", phoneNs).put("serverTimeNs", serverNs).apply { value?.let { put("value", it) } },
        )
    }
    private lateinit var debug: DebugSession
    private var updateText by mutableStateOf<String?>(null)
    private val updater = Updater(this) { updateText = it }
    private var host by mutableStateOf("") // "" while not in a game
    private var server: HostServer? = null // set while this phone is the referee
    private var hostIp by mutableStateOf<String?>(null)
    private val vibrator by lazy { getSystemService(Vibrator::class.java) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        wifi = WifiBinding(this) { wifiBound = it }
        wifi.start()
        debug = DebugSession(this, { sync }, runner)
        if (Build.VERSION.SDK_INT >= 37) requestPermissions(arrayOf("android.permission.ACCESS_LOCAL_NETWORK"), 0)

        val prefs = getPreferences(MODE_PRIVATE)
        val savedIp = prefs.getString("ip", Config.DEFAULT_SERVER_IP)!!
        fun connect(ip: String) {
            if (ip != LOOPBACK) {
                stopHosting()
                prefs.edit().putString("ip", ip).putBoolean("rejoin", true).apply()
            }
            host = ip
            sync.connect(ip)
            updater.check(ip)
        }
        fun startHosting() {
            stopHosting()
            server = HostServer(this) { error -> runOnUiThread { status = error; stopHosting() } }.also { it.start() }
            hostIp = addressText()
            // the server needs a moment to listen; the client retries by itself if it is not up yet
            connect(LOOPBACK)
            prefs.edit().putBoolean("rejoin", false).apply() // next launch starts at the Join screen, not the old address
        }
        fun leave() {
            sync.close()
            stopHosting()
            host = ""
            phoneView = null
            estimate = null
            updateText = null
            status = "Not connected"
            runner.stop()
            prefs.edit().putBoolean("rejoin", false).apply()
        }
        setContent {
            AppScreen(
                savedIp, status, wifiBound, estimate, debug, phoneView, updateText,
                onUpdate = { updater.install(host) },
                onReady = { sync.send(JSONObject().put("type", "ready")) },
                onConnect = ::connect,
                onHost = ::startHosting,
                onLeave = ::leave,
                connected = host.isNotEmpty(),
                hostIp = hostIp,
                judgeServer = host,
                join = hostIp ?: host,
            )
        }
        if (prefs.contains("ip") && prefs.getBoolean("rejoin", true)) connect(savedIp) // no typing needed, unless the player left
    }

    private fun addressText() = hostAddresses().joinToString(" or ").ifEmpty { "(turn the hotspot on)" }

    private fun stopHosting() {
        server?.shutdown()
        server = null
        hostIp = null
    }

    private fun onServerMessage(m: JSONObject) {
        when (m.optString("type")) {
            "scheduled" -> sync.offsetNs?.let { debug.flash(m.getLong("atNs"), it) }
            "phone" -> PhoneView.parse(m).let {
                phoneView = it
                runner.onPhone(it)
            }
            "full" -> status = "All three seats are taken"
        }
    }

    /** Volume keys act as a trigger and never change the volume. */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode != KeyEvent.KEYCODE_VOLUME_DOWN && event.keyCode != KeyEvent.KEYCODE_VOLUME_UP) return super.dispatchKeyEvent(event)
        if (phoneView?.judge == true) return super.dispatchKeyEvent(event) // the judge's volume buttons set how loud the beep is
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            // Key times use the uptime clock; shift them onto the elapsedRealtime clock the offset belongs to.
            val shift = SystemClock.elapsedRealtimeNanos() - SystemClock.uptimeMillis() * 1_000_000L
            if (runner.onButton(event.eventTime * 1_000_000L + shift)) {
                vibrator.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)) // a click so the player feels the shot register
            }
        }
        return true
    }

    override fun onResume() {
        super.onResume()
        if (server != null) hostIp = addressText() // the hotspot may have been switched on in Settings just now
        debug.start()
    }

    override fun onPause() {
        debug.stop()
        super.onPause()
    }

    override fun onDestroy() {
        sync.close()
        stopHosting()
        wifi.stop()
        super.onDestroy()
    }
}
