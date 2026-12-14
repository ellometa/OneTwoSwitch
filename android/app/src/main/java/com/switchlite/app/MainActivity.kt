package com.switchlite.app

import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.switchlite.app.net.SyncClient
import com.switchlite.app.net.WifiBinding
import com.switchlite.app.timesync.Estimate
import com.switchlite.app.ui.ConnectScreen

class MainActivity : ComponentActivity() {
    private var status by mutableStateOf("Not connected")
    private var estimate by mutableStateOf<Estimate?>(null)
    private var wifiBound by mutableStateOf(false)

    private lateinit var wifi: WifiBinding
    private val sync: SyncClient = SyncClient(
        onStatus = { status = it },
        onEstimate = { estimate = it },
        onFlash = { at, offset -> debug.flash(at, offset) },
    )
    private lateinit var debug: DebugSession

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        wifi = WifiBinding(this) { wifiBound = it }
        wifi.start()
        debug = DebugSession(this) { sync }
        if (Build.VERSION.SDK_INT >= 37) requestPermissions(arrayOf("android.permission.ACCESS_LOCAL_NETWORK"), 0)

        val prefs = getPreferences(MODE_PRIVATE)
        val savedIp = prefs.getString("ip", Config.DEFAULT_SERVER_IP)!!
        setContent {
            ConnectScreen(savedIp, status, wifiBound, estimate, debug) { ip ->
                prefs.edit().putString("ip", ip).apply()
                estimate = null
                sync.connect(ip)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        debug.start()
    }

    override fun onPause() {
        debug.stop()
        super.onPause()
    }

    override fun onDestroy() {
        sync.close()
        wifi.stop()
        super.onDestroy()
    }
}
