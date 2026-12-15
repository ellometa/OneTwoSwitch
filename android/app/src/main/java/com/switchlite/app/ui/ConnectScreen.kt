package com.switchlite.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.switchlite.app.Config
import com.switchlite.app.DebugSession
import com.switchlite.app.PhoneView
import com.switchlite.app.timesync.Estimate

@Composable
fun ConnectScreen(
    savedIp: String,
    status: String,
    wifiBound: Boolean,
    estimate: Estimate?,
    debug: DebugSession,
    phoneView: PhoneView?,
    updateText: String?,
    onUpdate: () -> Unit,
    onReady: () -> Unit,
    onConnect: (String) -> Unit,
) {
    var ip by rememberSaveable { mutableStateOf(savedIp) }
    MaterialTheme {
        Surface(Modifier.fillMaxSize(), color = if (debug.flashing) Color.Yellow else MaterialTheme.colorScheme.surface) {
            Column(
                Modifier.safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                OutlinedTextField(ip, { ip = it }, label = { Text("Server IP") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Button(onClick = { onConnect(ip.trim()) }, modifier = Modifier.fillMaxWidth()) { Text("Connect") }
                Text(status)
                if (updateText != null) {
                    Text(updateText)
                    if (updateText == "Update available") Button(onClick = onUpdate, modifier = Modifier.fillMaxWidth()) { Text("Install update") }
                }
                if (phoneView != null) PlayPanel(phoneView, onReady)
                Text("Wi-Fi bound: ${if (wifiBound) "yes" else "no"}")
                if (estimate != null) SyncStats(estimate)
                Button(onClick = debug::calibrate, modifier = Modifier.fillMaxWidth()) { Text("Calibrate level (phone flat, screen up)") }
                Text(debug.calibrationText)
                Text("Gyro: %.1f rad/s at %.0f Hz".format(debug.gyro, debug.rateHz))
                Text("Flicks: ${debug.flicks}", fontSize = 32.sp)
                Button(onClick = debug::toggleRecording, modifier = Modifier.fillMaxWidth()) {
                    Text(if (debug.recording) "Stop and send trace" else "Record sensor trace")
                }
            }
        }
    }
}

@Composable
private fun SyncStats(e: Estimate) {
    val uncertaintyMs = e.uncertaintyNs / 1e6
    val (color, label) = when {
        uncertaintyMs < Config.WARN_UNCERTAINTY_MS -> Color(0xFF1B7F3A) to "GOOD"
        uncertaintyMs <= Config.BAD_UNCERTAINTY_MS -> Color(0xFFF2B01E) to "WARNING"
        else -> Color(0xFFC62828) to "BAD"
    }
    val onColor = if (label == "WARNING") Color.Black else Color.White
    Column(
        Modifier.fillMaxWidth().background(color).padding(vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(label, color = onColor, fontSize = 48.sp, fontWeight = FontWeight.Bold)
        Text("±%.1f ms".format(uncertaintyMs), color = onColor, fontSize = 32.sp)
    }
    Text("Offset: %.3f ms".format(e.offsetNs / 1e6))
    Text("Best round trip: %.2f ms".format(e.bestRttNs / 1e6))
    Text("Jitter: %.2f ms".format(e.jitterNs / 1e6))
}

// Placeholder colours, same as the lobby page.
private val PLAYER_COLORS = listOf(Color(0xFF3B82F6), Color(0xFFF59E0B), Color(0xFFA855F7))

@Composable
private fun PlayPanel(v: PhoneView, onReady: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().background(PLAYER_COLORS[(v.player - 1).coerceIn(0, 2)]).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Player ${v.player}", color = Color.White, fontSize = 20.sp)
        Text(v.text, color = Color.White, fontSize = 36.sp, fontWeight = FontWeight.Bold)
        v.sub?.let { Text(it, color = Color.White, fontSize = 18.sp) }
        if (v.mode == "ready" && !v.ready) Button(onClick = onReady) { Text("Ready", fontSize = 28.sp) }
    }
}
