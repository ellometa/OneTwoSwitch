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
import com.switchlite.app.timesync.Estimate

@Composable
fun ConnectScreen(
    savedIp: String,
    status: String,
    wifiBound: Boolean,
    estimate: Estimate?,
    debug: DebugSession,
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
                Text("Wi-Fi bound: ${if (wifiBound) "yes" else "no"}")
                if (estimate != null) SyncStats(estimate)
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
