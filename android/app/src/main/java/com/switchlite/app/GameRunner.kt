package com.switchlite.app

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
        )
    }
}

/** Runs the right detector for the current round and reports what it finds. */
class GameRunner(
    private val offsetNs: () -> Long?,
    private val emit: (game: String, kind: String, round: Int, phoneNs: Long, serverNs: Long, value: Double?) -> Unit,
) {
    private var round: PhoneView? = null
    private var flick = FlickDetector()
    private var swing = SwingDetector()
    private var clap = ClapDetector()
    private var meter = MotionMeter()
    private var swung = false
    private var nextMotionNs = 0L

    @Synchronized
    fun onPhone(v: PhoneView) {
        if (v.mode != "round") {
            round = null
        } else if (round?.roundId != v.roundId) {
            round = v
            flick = FlickDetector()
            swing = SwingDetector()
            clap = ClapDetector()
            meter = MotionMeter()
            swung = false
            nextMotionNs = 0
        }
    }

    @Synchronized
    fun stop() {
        round = null
    }

    /** A volume button press fires in Quick Draw, like a flick. [tNs] is on the elapsedRealtimeNanos clock. */
    @Synchronized
    fun onButton(tNs: Long) {
        val r = round ?: return
        val offset = offsetNs() ?: return
        if (r.game == "quickDraw") emit(r.game, "flick", r.roundId, tNs, tNs + offset, null)
    }

    @Synchronized
    fun onSample(isGyro: Boolean, tNs: Long, x: Float, y: Float, z: Float) {
        val r = round ?: return
        val offset = offsetNs() ?: return
        val size = magnitude(x, y, z)
        fun send(kind: String, value: Double? = null) = emit(r.game!!, kind, r.roundId, tNs, tNs + offset, value)
        when (r.game) {
            "quickDraw" -> if (isGyro) flick.onSample(tNs, size)?.let { send("flick") }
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
