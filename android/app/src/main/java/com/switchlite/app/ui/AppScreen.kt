package com.switchlite.app.ui

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import com.switchlite.app.Config
import com.switchlite.app.DebugSession
import com.switchlite.app.PhoneView
import com.switchlite.app.timesync.Estimate

/**
 * Three screens: Join (not connected), Play (connected: one message, at most one big button)
 * and Setup (everything for the operator, out of the players' way).
 */
@Composable
fun AppScreen(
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
    onHost: () -> Unit,
    onLeave: () -> Unit,
    connected: Boolean, // trying or connected: there is something to leave
    hostIp: String?, // what others type when this phone hosts, null when it does not
    judgeServer: String, // where the judge screen connects
    join: String,
) {
    var ip by rememberSaveable { mutableStateOf(savedIp) }
    var setup by rememberSaveable { mutableStateOf(false) }
    val busy = phoneView?.mode == "countdown" || phoneView?.mode == "round" // nothing may cover a live round
    val address = @Composable {
        OutlinedTextField(ip, { ip = it }, label = { Text("Address shown on the big screen") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Button(onClick = { onConnect(ip.trim()) }, enabled = ip.isNotBlank(), modifier = Modifier.fillMaxWidth()) { Text("Connect", fontSize = 22.sp) }
        Text(status)
        if (updateText != null) {
            Text(updateText)
            if (updateText == "Update available") Button(onClick = onUpdate, modifier = Modifier.fillMaxWidth()) { Text("Install update") }
        }
    }

    // dark clock and battery icons on the pale screens, white ones on the player colour
    val view = LocalView.current
    val pale = phoneView == null || (setup && !busy)
    SideEffect {
        (view.context as? Activity)?.window?.let { WindowCompat.getInsetsController(it, view).isAppearanceLightStatusBars = pale }
    }

    if (phoneView?.judge == true && !setup) {
        BackHandler { setup = true }
        JudgeScreen(judgeServer, join, onSetup = { setup = true })
        return
    }

    MaterialTheme {
        Surface(Modifier.fillMaxSize(), color = if (debug.flashing) Color.Yellow else MaterialTheme.colorScheme.surface) {
            when {
                setup && !busy -> {
                    BackHandler { setup = false }
                    Page {
                        TextButton(onClick = { setup = false }) { Text("← Back", fontSize = 20.sp) }
                        Text("Setup", fontSize = 32.sp, fontWeight = FontWeight.Bold)
                        // every way of getting into or out of a game, in one place
                        if (hostIp != null) Text("This phone is hosting. Others type $hostIp", fontSize = 18.sp)
                        if (connected) OutlinedButton(onClick = { setup = false; onLeave() }, modifier = Modifier.fillMaxWidth()) {
                            Text(if (hostIp != null) "Stop hosting (ends the game for everyone)" else "Leave this game")
                        }
                        if (hostIp == null) {
                            Button(onClick = { setup = false; onHost() }, modifier = Modifier.fillMaxWidth()) { Text("Host a game on this phone", fontSize = 20.sp) }
                            Text("Or join another phone or a laptop:")
                            address() // not while hosting: Connect would end everyone's game
                        }
                        SetupTools(wifiBound, estimate, debug)
                    }
                }
                phoneView != null -> PlayScreen(phoneView, estimate, updateText == "Update available", hostIp, onReady) { setup = true }
                else -> Page {
                    Text("Switch-Lite", fontSize = 40.sp, fontWeight = FontWeight.Bold)
                    Text("One phone turns on its hotspot and taps Host. The others join that Wi-Fi, type its address and tap Connect.", fontSize = 18.sp)
                    Button(onClick = onHost, modifier = Modifier.fillMaxWidth()) { Text("Host a game", fontSize = 22.sp) }
                    address()
                    TextButton(onClick = { setup = true }) { Text("Setup") }
                }
            }
        }
    }
}

@Composable
private fun Page(content: @Composable ColumnScope.() -> Unit) = Column(
    Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
    content = content,
)

// Placeholder colours, same as the lobby page.
private val PLAYER_COLORS = listOf(Color(0xFF1D4ED8), Color(0xFFB45309), Color(0xFF7E22CE))

@Composable
private fun PlayScreen(v: PhoneView, estimate: Estimate?, hasUpdate: Boolean, hostIp: String?, onReady: () -> Unit, onSetup: () -> Unit) {
    val color = PLAYER_COLORS[(v.player - 1).coerceIn(0, 2)]
    val live = v.mode == "countdown" || v.mode == "round"
    Column(Modifier.fillMaxSize().background(color).safeDrawingPadding().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Player ${v.player}", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (!live) TextButton(onClick = onSetup) { Text(if (hasUpdate) "Setup • update" else "Setup", color = Color.White) }
        }
        Spacer(Modifier.weight(1f))
        Text(v.text, color = Color.White, fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        v.sub?.let {
            Spacer(Modifier.height(16.dp))
            Text(it, color = Color.White, fontSize = 22.sp, lineHeight = 28.sp, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.weight(1f))
        if (hostIp != null && !live) Text("Hosting. Others type $hostIp", color = Color.White, fontSize = 18.sp)
        if (estimate == null) {
            Text("Syncing clocks…", color = Color.White)
        } else if (estimate.uncertaintyNs / 1e6 > Config.BAD_UNCERTAINTY_MS) {
            Text("Weak Wi-Fi: move closer to the host", color = Color.White)
        }
        if (v.mode == "ready" && !v.ready) {
            Button(
                onClick = onReady,
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = color),
                modifier = Modifier.fillMaxWidth().height(120.dp),
            ) { Text("READY", fontSize = 40.sp, fontWeight = FontWeight.Bold) }
        }
    }
}

@Composable
private fun SetupTools(wifiBound: Boolean, estimate: Estimate?, debug: DebugSession) {
    Button(onClick = debug::calibrate, modifier = Modifier.fillMaxWidth()) { Text("Calibrate level (phone flat, screen up)") }
    Text(debug.calibrationText)
    Text("Wi-Fi bound: ${if (wifiBound) "yes" else "no"}")
    if (estimate != null) SyncStats(estimate)
    Text("Gyro: %.1f rad/s at %.0f Hz · flicks: %d".format(debug.gyro, debug.rateHz, debug.flicks))
    Button(onClick = debug::toggleRecording, modifier = Modifier.fillMaxWidth()) {
        Text(if (debug.recording) "Stop and send trace" else "Record sensor trace")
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
        Modifier.fillMaxWidth().background(color).padding(vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("Clock sync $label", color = onColor, fontSize = 28.sp, fontWeight = FontWeight.Bold)
        Text("±%.1f ms".format(uncertaintyMs), color = onColor, fontSize = 24.sp)
    }
    Text("Offset %.3f ms · best round trip %.2f ms · jitter %.2f ms".format(e.offsetNs / 1e6, e.bestRttNs / 1e6, e.jitterNs / 1e6))
}
