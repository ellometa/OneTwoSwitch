package com.switchlite.app

import android.hardware.Sensor
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.switchlite.app.detectors.FlickDetector
import com.switchlite.app.detectors.magnitude
import com.switchlite.app.net.SyncClient
import com.switchlite.app.sensors.SensorSampler
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.locks.LockSupport
import kotlin.concurrent.thread

/** The step 2 and 3 test tools: scheduled flash, live flicks and trace recording. */
class DebugSession(context: Context, private val sync: () -> SyncClient, private val runner: GameRunner) {
    var flashing by mutableStateOf(false)
        private set
    var gyro by mutableStateOf(0.0)
        private set
    var flicks by mutableStateOf(0)
        private set
    var rateHz by mutableStateOf(0.0)
        private set
    var recording by mutableStateOf(false)
        private set

    private val vibrator = context.getSystemService(Vibrator::class.java)
    private val flick = FlickDetector()
    private var trace = JSONArray()
    private var windowStartNs = 0L
    private var windowCount = 0
    private var windowPeak = 0.0
    private val sampler = SensorSampler(context, ::onSample)

    fun start() = sampler.start()

    fun stop() = sampler.stop()

    fun flash(atServerNs: Long, offsetNs: Long) {
        thread(name = "flash") {
            val target = atServerNs - offsetNs
            // Sleep most of the way, then spin: sleep alone wakes a few ms late.
            val early = target - SystemClock.elapsedRealtimeNanos() - 3_000_000
            if (early > 0) LockSupport.parkNanos(early)
            while (SystemClock.elapsedRealtimeNanos() < target) Thread.onSpinWait()
            val acted = SystemClock.elapsedRealtimeNanos()
            vibrator.vibrate(VibrationEffect.createOneShot(150, VibrationEffect.DEFAULT_AMPLITUDE))
            flashing = true
            sync().send(JSONObject().put("type", "acted").put("atNs", atServerNs).put("actedNs", acted + offsetNs))
            Thread.sleep(300)
            flashing = false
        }
    }

    @Synchronized
    fun toggleRecording() {
        if (recording) {
            sync().send(JSONObject().put("type", "trace").put("rows", trace))
        } else {
            trace = JSONArray()
        }
        recording = !recording
    }

    @Synchronized
    private fun onSample(type: Int, tNs: Long, x: Float, y: Float, z: Float) {
        val isGyro = type == Sensor.TYPE_GYROSCOPE
        runner.onSample(isGyro, tNs, x, y, z)
        if (recording && trace.length() < DetectorConfig.MAX_TRACE_ROWS) {
            trace.put(JSONArray().put(if (isGyro) "gyro" else "linear").put(tNs).put(x.toDouble()).put(y.toDouble()).put(z.toDouble()))
        }
        if (!isGyro) return
        val speed = magnitude(x, y, z)
        flick.onSample(tNs, speed)?.let(::onFlick)
        windowCount++
        windowPeak = maxOf(windowPeak, speed)
        if (tNs - windowStartNs < 200_000_000) return
        // Refresh the screen 5 times a second, not on every sample.
        if (windowStartNs != 0L) {
            rateHz = windowCount * 1e9 / (tNs - windowStartNs)
            gyro = windowPeak
            // Should be a few ms. A huge value means sensor times use a different clock.
            sensorCheck(SystemClock.elapsedRealtimeNanos() - tNs)
        }
        windowStartNs = tNs
        windowCount = 0
        windowPeak = 0.0
    }

    private var checkedAtNs = 0L

    private fun sensorCheck(ageNs: Long) {
        val now = SystemClock.elapsedRealtimeNanos()
        if (sync().offsetNs == null || now - checkedAtNs < 10_000_000_000) return
        checkedAtNs = now
        sync().send(JSONObject().put("type", "sensorCheck").put("deltaNs", ageNs).put("rateHz", rateHz))
    }

    private fun onFlick(tNs: Long) {
        flicks++
        val offset = sync().offsetNs ?: return
        sync().send(
            JSONObject().put("type", "input").put("game", "quickDraw").put("kind", "flick")
                .put("phoneTimeNs", tNs).put("serverTimeNs", tNs + offset).put("round", 0),
        )
    }
}
