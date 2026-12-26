package com.switchlite.app.host

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/** All TUNABLE referee numbers live here (same values as the laptop's games/config.ts). */
object HostConfig {
    const val CUE_MIN_MS = 2000
    const val CUE_MAX_MS = 5000
    const val MIN_REACTION_MS = 80 // faster than this is a false start
    const val CONE_HALF_ANGLE_DEG = 22.5
    const val TIE_WINDOW_MS = 5
    const val FLICK_TIMEOUT_MS = 3000
    const val SWING_LIMIT_MS = 6000
    const val CLAP_WINDOW_MS = 300
    const val MAX_POINTS = 10
    const val SAMURAI_ROUNDS = 4
    const val ZEN_DURATION_MS = 20_000
    const val ZEN_MISMATCH = 0.2
    const val ZEN_CALM_SCALE = 15
    const val DECIDE_GRACE_MS = 500
    const val HEARTBEAT_MS = 1000L
    const val HEARTBEAT_SILENCE_MS = 2000L
    const val TICK_MS = 20L
    const val COUNTDOWN_MS = 3000
    const val RESULT_MS = 5000
    const val QUICKDRAW_RESULT_MS = 10_000
    const val REPLAY_MS = 2000
    const val WINS_NEEDED = 2
    const val SPEAKER_DELAY_MAX_MS = 300
    const val SYNC_WARN_UNCERTAINTY_MS = 10
    const val INPUT_FUTURE_LIMIT_MS = 1000 // an event stamped later than this has a broken clock
    const val PLAYERS_NEEDED = 3 // two play, one judges
}

const val MS = 1_000_000L

/** An event already in server time. [player] is the slot: 1 left, 2 right. */
data class InputEvent(val player: Int, val kind: String, val timeNs: Long, val value: Double? = null)

sealed interface RoundResult {
    data class Win(val winner: Int, val detail: Map<String, Double>) : RoundResult
    data class Points(val player: Int, val points: Int, val gapMs: Double) : RoundResult
    data class Replay(val reason: String, val by: Int? = null) : RoundResult
}

/** One instance per round. Pure logic: no network, no Android. */
interface GameModule {
    val result: RoundResult?
    fun onInput(e: InputEvent)
    fun onTick(nowNs: Long)
}

class QuickDraw(private val startNs: Long, random: Double, speakerDelayNs: Long) : GameModule {
    val cueScheduledNs = startNs + ((HostConfig.CUE_MIN_MS + random * (HostConfig.CUE_MAX_MS - HostConfig.CUE_MIN_MS)) * MS).toLong()
    private val cueNs = cueScheduledNs + speakerDelayNs
    private class Shot(val reactionNs: Long, val deg: Double?, val hit: Boolean)
    private val shots = LinkedHashMap<Int, Shot>()
    private var decideAtNs = Long.MAX_VALUE
    override var result: RoundResult? = null
        private set

    /** value: degrees of the barrel above level at the shot, if the phone knows. A miss uses up the shot. */
    override fun onInput(e: InputEvent) {
        if (result != null || e.kind != "flick" || e.timeNs < startNs || e.player in shots) return
        val reaction = e.timeNs - cueNs
        if (reaction < HostConfig.MIN_REACTION_MS * MS) {
            result = RoundResult.Replay("false start", e.player)
            return
        }
        val hit = e.value == null || abs(e.value) <= HostConfig.CONE_HALF_ANGLE_DEG
        shots[e.player] = Shot(reaction, e.value, hit)
        if (hit) decideAtNs = minOf(decideAtNs, e.timeNs + HostConfig.DECIDE_GRACE_MS * MS) // the other shot may still be on its way
    }

    override fun onTick(nowNs: Long) {
        if (result != null) return
        if (shots.size < 2 && nowNs < decideAtNs) {
            if (shots.values.none { it.hit } && nowNs > cueNs + HostConfig.FLICK_TIMEOUT_MS * MS) {
                result = RoundResult.Replay(if (shots.isEmpty()) "nobody fired" else "nobody hit")
            }
            return
        }
        val hits = shots.entries.filter { it.value.hit }.sortedBy { it.value.reactionNs }
        result = when {
            hits.isEmpty() -> RoundResult.Replay("nobody hit")
            hits.size > 1 && hits[1].value.reactionNs - hits[0].value.reactionNs <= HostConfig.TIE_WINDOW_MS * MS -> RoundResult.Replay("tie")
            else -> RoundResult.Win(
                hits[0].key,
                buildMap {
                    for ((p, s) in shots) {
                        put("p${p}Ms", s.reactionNs.toDouble() / MS)
                        s.deg?.let { put("p${p}Deg", it) }
                        if (!s.hit) put("p${p}Miss", 1.0)
                    }
                },
            )
        }
    }
}

fun defencePoints(gapMs: Double): Int = max(0, (HostConfig.MAX_POINTS * (1 - gapMs / HostConfig.CLAP_WINDOW_MS)).roundToInt())

/** Match winner, or null to keep playing. Ties go on in pairs so both defend equally often. */
fun samuraiWinner(totals: IntArray, roundsPlayed: Int): Int? = when {
    roundsPlayed < HostConfig.SAMURAI_ROUNDS || roundsPlayed % 2 != 0 || totals[0] == totals[1] -> null
    totals[0] > totals[1] -> 1
    else -> 2
}

class Samurai(private val startNs: Long, private val attacker: Int) : GameModule {
    private var swingNs: Long? = null
    private var clapNs: Long? = null
    override var result: RoundResult? = null
        private set

    override fun onInput(e: InputEvent) {
        if (result != null || e.timeNs < startNs) return
        if (e.kind == "swing" && e.player == attacker && e.timeNs <= startNs + HostConfig.SWING_LIMIT_MS * MS) swingNs = swingNs ?: e.timeNs
        // only the first clap counts, so clapping non-stop cannot win
        if (e.kind == "clap" && e.player != attacker) clapNs = clapNs ?: e.timeNs
    }

    override fun onTick(nowNs: Long) {
        if (result != null) return
        val swing = swingNs
        if (swing == null) {
            if (nowNs > startNs + (HostConfig.SWING_LIMIT_MS + HostConfig.DECIDE_GRACE_MS) * MS) result = RoundResult.Replay("no swing", attacker)
            return
        }
        if (nowNs < swing + (HostConfig.CLAP_WINDOW_MS + HostConfig.DECIDE_GRACE_MS) * MS) return
        val gapMs = clapNs?.let { abs(it - swing).toDouble() / MS } ?: HostConfig.CLAP_WINDOW_MS.toDouble()
        result = RoundResult.Points(3 - attacker, defencePoints(gapMs), gapMs)
    }
}

class Zen(private val startNs: Long) : GameModule {
    private val endNs = startNs + HostConfig.ZEN_DURATION_MS * MS
    val live = HashMap<Int, Double>() // running totals for the calm meters
    private val finals = HashMap<Int, Double>()
    override var result: RoundResult? = null
        private set

    override fun onInput(e: InputEvent) {
        val value = e.value ?: return
        if (result != null || e.timeNs < startNs) return
        if (e.kind == "motion" && e.timeNs <= endNs) live[e.player] = value
        if (e.kind == "final") finals[e.player] = value
    }

    override fun onTick(nowNs: Long) {
        if (result != null || nowNs < endNs) return
        if (finals.size < 2 && nowNs < endNs + HostConfig.DECIDE_GRACE_MS * MS) return
        val a = finals[1] ?: live[1]
        val b = finals[2] ?: live[2]
        result = when {
            a == null || b == null -> RoundResult.Replay("missing motion data", if (a == null) 1 else 2)
            a == b -> RoundResult.Replay("tie")
            else -> RoundResult.Win(if (a < b) 1 else 2, mapOf("p1" to a, "p2" to b))
        }
    }

    /** Players whose final total disagrees with what they streamed. */
    fun suspicious(): List<Int> = finals.filter { (p, f) -> abs(f - (live[p] ?: f)) > HostConfig.ZEN_MISMATCH * max(f, 1.0) }.keys.toList()
}
