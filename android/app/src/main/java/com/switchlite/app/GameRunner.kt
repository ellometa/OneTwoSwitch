package com.switchlite.app

import com.switchlite.app.calibration.Calibration
import com.switchlite.app.calibration.Calibrator
import com.switchlite.app.calibration.elevationDeg
import com.switchlite.app.detectors.ClapDetector
import com.switchlite.app.detectors.FlickDetector
import com.switchlite.app.detectors.MotionMeter
import com.switchlite.app.detectors.SwingDetector
import com.switchlite.app.detectors.magnitude
import org.json.JSONObject

/** What the server tells this phone to show and do. Mirrors PhoneView in server/src/protocol.ts. */
data class PhoneView(
    val mode: String,
    val player: Int,
    val text: String,
    val sub: String?,
    val ready: Boolean,
    val game: String?,
    val roundId: Int,
    val role: String?,
    val endNs: Long,
    val startNs: Long = 0,
    val judge: Boolean = false, // this phone shows the big screen (phone hosting only)
) {
    companion object {
        fun parse(m: JSONObject) = PhoneView(
            mode = m.getString("mode"),
            player = m.getInt("player"),
            text = m.getString("text"),
            sub = m.optString("sub").ifEmpty { null },
            ready = m.optBoolean("ready"),
            game = m.optString("game").ifEmpty { null },
            roundId = m.optInt("roundId"),
            role = m.optString("role").ifEmpty { null },
            endNs = m.optLong("endNs"),
            startNs = m.optLong("startNs"),
            judge = m.optBoolean("judge"),
        )
    }
}

/** A flick or button press, [tMs] after the round start in server time, with the barrel angle above level at that moment. */
data class ReplayEvent(val kind: String, val tMs: Double, val deg: Double?)

/** Runs the right detector for the current round and reports what it finds. */
class GameRunner(
    private val offsetNs: () -> Long?,
    /** Called once when a Quick Draw round ends: rows [t ms from round start, spin rad/s, barrel degrees above level] and the presses. */
    private val onReplay: (round: Int, samples: List<DoubleArray>, events: List<ReplayEvent>) -> Unit = { _, _, _ -> },
    private val emit: (game: String, kind: String, round: Int, phoneNs: Long, serverNs: Long, value: Double?) -> Unit,
) {
    private var round: PhoneView? = null
    private var flick = FlickDetector()
    private var swing = SwingDetector()
    private var clap = ClapDetector()
    private var meter = MotionMeter()
    private var swung = false
    private var shot = false // Quick Draw: one shot per round
    private var nextMotionNs = 0L
    private val samples = ArrayList<DoubleArray>()
    private val events = ArrayList<ReplayEvent>()
    @Volatile var calibration: Calibration = Calibration.NONE
    @Volatile var calibrator: Calibrator? = null // while set, the sensor readings feed the calibration
    @Volatile private var elevation = Double.NaN // degrees the top edge is above level, NaN until gravity arrives
    private var lastSampleNs = Long.MIN_VALUE / 2
    private val angles = ArrayDeque<Pair<Long, Double>>() // the last second of (time, elevation)

    @Synchronized
    fun onPhone(v: PhoneView) {
        if (v.mode != "round") {
            round?.let { if (it.game == "quickDraw" && samples.isNotEmpty()) onReplay(it.roundId, ArrayList(samples), ArrayList(events)) }
            round = null
            samples.clear()
            events.clear()
        } else if (round?.roundId != v.roundId) {
            round = v
            flick = FlickDetector()
            swing = SwingDetector()
            clap = ClapDetector()
            meter = MotionMeter()
            swung = false
            shot = false
            nextMotionNs = 0
            samples.clear()
            events.clear()
            lastSampleNs = Long.MIN_VALUE / 2
        }
    }

    /** Gravity direction in the phone's own axes, so the angle needs no integration and cannot drift. */
    @Synchronized
    fun onGravity(tNs: Long, x: Float, y: Float, z: Float) {
        calibrator?.gravity(x, y, z)
        elevation = elevationDeg(x, y, z, calibration) ?: Double.NaN
        angles.addLast(tNs to elevation)
        while (angles.first().first < tNs - DetectorConfig.ANGLE_HISTORY_NS) angles.removeFirst()
    }

    @Synchronized
    fun stop() {
        round = null // no replay: the phone lost its connection
        samples.clear()
        events.clear()
    }

    /** A volume button press is the Quick Draw shot. [tNs] is on the elapsedRealtimeNanos clock. */
    @Synchronized
    fun onButton(tNs: Long): Boolean { // true when the press counted as a shot
        val r = round ?: return false
        val offset = offsetNs() ?: return false
        if (r.game == "quickDraw" && !shot) {
            shot = true
            // Android hands a volume press over up to a few hundred ms late, and the arm keeps moving:
            // judge the angle the phone had when the button went down, not the angle now.
            val then = angles.lastOrNull { it.first <= tNs } ?: angles.firstOrNull()
            val deg = then?.second?.takeUnless { it.isNaN() }
            events += ReplayEvent("button", (tNs + offset - r.startNs) / 1e6, deg)
            emit(r.game, "flick", r.roundId, tNs, tNs + offset, deg)
            return true
        }
        return false
    }

    @Synchronized
    fun onSample(isGyro: Boolean, tNs: Long, x: Float, y: Float, z: Float) {
        if (isGyro) calibrator?.gyro(x, y, z)
        val r = round ?: return
        val offset = offsetNs() ?: return
        val size = magnitude(x, y, z)
        fun send(kind: String, value: Double? = null) = emit(r.game!!, kind, r.roundId, tNs, tNs + offset, value)
        when (r.game) {
            "quickDraw" -> if (isGyro) {
                val deg = elevation.takeUnless { it.isNaN() }
                if (deg != null && tNs - lastSampleNs >= 9_500_000L && samples.size < 2500) { // about 100 rows a second is enough to draw
                    lastSampleNs = tNs
                    val b = calibration.gyroBias
                    val spin = magnitude((x - b[0]).toFloat(), (y - b[1]).toFloat(), (z - b[2]).toFloat())
                    samples += doubleArrayOf((tNs + offset - r.startNs) / 1e6, spin.toDouble(), deg)
                }
                // No flick shots: the volume button is the trigger. (Pressing it jolts the gyro and would count twice.)
            }
            "samurai" ->
                if (r.role == "attacker") {
                    if (isGyro && !swung) swing.onSample(tNs, size)?.let {
                        swung = true
                        emit(r.game, "swing", r.roundId, it, it + offset, null)
                    }
                } else if (!isGyro) {
                    clap.onSample(tNs, x, y, z)?.let { emit(r.game, "clap", r.roundId, it, it + offset, null) }
                }
            "zen" -> {
                if (isGyro) meter.onGyro(tNs, size) else meter.onAccel(tNs, size)
                val serverNs = tNs + offset
                if (serverNs >= r.endNs) {
                    send("final", meter.total)
                    round = null
                } else if (serverNs >= nextMotionNs) {
                    send("motion", meter.total)
                    nextMotionNs = serverNs + 100_000_000L // calm meter refresh
                }
            }
        }
    }
}
