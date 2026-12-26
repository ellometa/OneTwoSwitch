package com.switchlite.app.host

import java.util.Locale
import kotlin.math.abs

/** Drops the entries that have no value, so messages never carry a null. */
fun fields(vararg pairs: Pair<String, Any?>): Map<String, Any> =
    buildMap { for ((k, v) in pairs) if (v != null) put(k, v) }

private val TITLES = mapOf("quickDraw" to "Quick Draw", "samurai" to "Samurai", "zen" to "Zen")
private val RULES = mapOf(
    "quickDraw" to "Hang the phone down. On the beep, raise it level and press a volume button.",
    "samurai" to "The attacker swings the phone. The defender claps to catch the blade.",
    "zen" to "Stand as still as you can for 20 seconds. Least movement wins.",
)

private class Seat {
    var connected = false
    var ready = false
    var sync: Map<String, Any>? = null
}

/**
 * Match flow, rounds, scores and whose turn it is to judge. Pure logic: time and randomness come in.
 * Three phones sit in fixed seats. Two play, the third is the judge: it shows the big screen.
 * Game modules only see slots 1 and 2, the two seats now playing. A port of server/src/referee.ts.
 */
class Referee(
    private val now: () -> Long,
    private val random: () -> Double,
    private var speakerDelayMs: Int = 0,
    private val log: (String) -> Unit = {},
    private val onSpeakerChange: (Int) -> Unit = {},
) {
    var phase = "menu" // menu | ready | countdown | round | result | match
        private set
    private var game: String? = null
    private val seats = List(3) { Seat() }
    private var pairs = listOf<Pair<Int, Int>>()
    private var pairIndex = 0
    private var slots = 1 to 2
    private val standings = IntArray(3)
    private var seriesDone = false
    private var wins = IntArray(2)
    private var points = IntArray(2)
    private var played = 0
    var roundId = 0
        private set
    private var module: GameModule? = null
    private var roundStartNs = 0L
    private var attacker = 1
    private var until = 0L
    private var replaying = false
    private var matchWinner: Int? = null
    private var undo: Triple<IntArray, IntArray, Int>? = null
    var lastCueMs: Double? = null
        private set
    private var headline = "Pick a game"
    private var sub = ""

    private fun slotOf(seat: Int) = when (seat) {
        slots.first -> 1
        slots.second -> 2
        else -> null
    }
    private fun seatOf(slot: Int) = if (slot == 1) slots.first else slots.second
    private fun name(slot: Int) = "Player ${seatOf(slot)}"
    private fun nextAttacker() = if (played % 2 == 0) 1 else 2

    /** The seat that shows the big screen: whoever sits out, or the host (seat 1) in the menu. */
    fun judge(): Int = if (game == null) 1 else 6 - slots.first - slots.second

    fun setConnected(seat: Int, on: Boolean) {
        val s = seats[seat - 1]
        s.connected = on
        s.sync = null // a new connection must sync again
        s.ready = false
        if (game == null) return
        for (slot in 1..2) seats[seatOf(slot) - 1].ready = false
        if (phase == "countdown" || phase == "round") goReady("Player $seat ${if (on) "reconnected" else "disconnected"}. Round restarts.")
    }

    fun setSync(seat: Int, sync: Map<String, Any>) { seats[seat - 1].sync = sync }

    fun ready(seat: Int) {
        if (phase == "ready" && slotOf(seat) != null) seats[seat - 1].ready = true
    }

    fun input(seat: Int, kind: String, timeNs: Long, value: Double? = null) {
        val slot = slotOf(seat) ?: return
        if (phase == "round") module?.onInput(InputEvent(slot, kind, timeNs, value))
    }

    fun command(cmd: String, pickGame: String? = null, deltaMs: Int = 0) {
        when (cmd) {
            "pick" -> if (phase == "menu" && pickGame != null && pickGame in TITLES) pick(pickGame)
            "continue" -> if (phase == "result") advance() else if (phase == "match") afterMatch()
            "restart" -> if (phase == "countdown" || phase == "round" || phase == "result") {
                undo?.let { (w, p, n) -> wins = w; points = p; played = n }
                undo = null
                matchWinner = null
                goReady("Round restarted.")
            }
            "menu" -> toMenu()
            "speaker" -> {
                speakerDelayMs = (speakerDelayMs + deltaMs.coerceIn(-1000, 1000)).coerceIn(0, HostConfig.SPEAKER_DELAY_MAX_MS)
                onSpeakerChange(speakerDelayMs)
            }
        }
    }

    fun tick() {
        val t = now()
        when (phase) {
            "ready" -> {
                val (a, b) = seats[slots.first - 1] to seats[slots.second - 1]
                // the judge must be there too: it plays the beep
                if (a.ready && b.ready && a.connected && b.connected && a.sync != null && b.sync != null && seats[judge() - 1].connected) {
                    phase = "countdown"
                    until = t + HostConfig.COUNTDOWN_MS * MS
                    headline = "Get ready"
                    sub = if (game == "samurai") "${name(nextAttacker())} attacks" else ""
                }
            }
            "countdown" -> if (t >= until) startRound(t)
            "round" -> {
                val m = module!!
                m.onTick(t)
                m.result?.let { finishRound(it, t) }
            }
            "result" -> if (t >= until) advance()
        }
    }

    fun snapshot(): Map<String, Any> {
        val round = if (phase == "round") module else null
        val unit = if (game == "samurai") "points" else "wins"
        val warnings = seats.mapIndexedNotNull { i, s ->
            val uncertainty = (s.sync?.get("uncertaintyNs") as? Long)
            when {
                !s.connected -> null
                uncertainty == null -> "Player ${i + 1} not synced yet"
                uncertainty > HostConfig.SYNC_WARN_UNCERTAINTY_MS * MS -> "Player ${i + 1} clock sync is rough (±${uncertainty / MS} ms)"
                else -> null
            }
        }
        val needed = if (game == null) listOf() else listOf(slots.first, slots.second, judge())
        val away = needed.firstOrNull { !seats[it - 1].connected }
        val paused = phase == "ready" && away != null
        val g = game
        return fields(
            "phase" to phase,
            "game" to game,
            "title" to (g?.let { TITLES[it] } ?: "Switch-Lite"),
            "rule" to (if (g != null && (phase == "ready" || phase == "countdown")) RULES[g] else ""),
            "headline" to (if (paused) "Player $away reconnecting…" else headline),
            "sub" to (if (paused) "Match paused. Scores are kept." else sub),
            "scoreUnit" to unit,
            "scores" to (if (unit == "points") points else wins).toList(),
            "players" to seats.map { fields("connected" to it.connected, "ready" to it.ready, "sync" to it.sync) },
            "pair" to listOf(slots.first, slots.second),
            "watching" to (if (g == null) listOf() else listOf(judge()).filter { seats[it - 1].connected }),
            "series" to fields("index" to pairIndex, "total" to maxOf(1, pairs.size), "done" to seriesDone),
            "cueAtNs" to (round as? QuickDraw)?.cueScheduledNs,
            "countdownEndNs" to if (phase == "countdown") until else null,
            "zen" to (round as? Zen)?.let {
                fields(
                    "live" to listOf(it.live[1] ?: 0.0, it.live[2] ?: 0.0),
                    "endNs" to roundStartNs + HostConfig.ZEN_DURATION_MS * MS,
                    "calmScale" to HostConfig.ZEN_CALM_SCALE,
                )
            },
            "attacker" to if (g == "samurai" && (phase == "countdown" || phase == "round")) seatOf(attacker) else null,
            "speakerDelayMs" to speakerDelayMs,
            "warnings" to warnings,
        )
    }

    fun phoneView(seat: Int): Map<String, Any> {
        val s = seats[seat - 1]
        val slot = slotOf(seat)
        val g = game
        var mode = phase
        var text = ""
        var line: String? = null
        var ready: Boolean? = null
        var role: String? = null
        var round: Int? = null
        var startNs: Long? = null
        var endNs: Long? = null
        if (g != null && slot == null) {
            mode = "watch"
            text = "You are the judge"
            line = "Set this phone down where the players can see it."
        } else when (phase) {
            "menu" -> {
                text = "You are in!"
                line = if (seats.count { it.connected } < HostConfig.PLAYERS_NEEDED) "Waiting for three phones." else "Pick a game on the judge phone."
            }
            "ready" -> {
                text = if (s.ready) "Waiting for the other player" else "Tap Ready"
                line = if (g != "samurai") RULES[g] else if (nextAttacker() == slot) "You attack: swing the phone like a sword." else "You defend: clap as the blade comes."
                ready = s.ready
                // say who is missing, or the players tap Ready and nothing happens
                listOf(slots.first, slots.second, judge()).firstOrNull { !seats[it - 1].connected }?.let {
                    text = "Player $it dropped out"
                    line = "Waiting for their phone to come back."
                    ready = true // nothing to tap yet
                }
            }
            "countdown" -> {
                if (g == "samurai") role = if (nextAttacker() == slot) "attacker" else "defender"
                text = when (role) {
                    "attacker" -> "You attack. Swing when the round starts."
                    "defender" -> "You defend. Get ready to clap."
                    else -> "Get ready"
                }
            }
            "round" -> {
                round = roundId
                startNs = roundStartNs
                if (g == "samurai") role = if (attacker == slot) "attacker" else "defender"
                text = when {
                    g == "quickDraw" -> "Wait for the beep, then shoot!"
                    g == "samurai" -> if (role == "attacker") "SWING!" else "Clap to catch the blade!"
                    else -> "Stand still"
                }
                if (g == "zen") endNs = roundStartNs + HostConfig.ZEN_DURATION_MS * MS
            }
            "result" -> {
                text = headline
                line = sub
            }
            "match" -> {
                text = if (seriesDone && pairs.size > 1) headline else if (matchWinner == slot) "You win!" else "You lose"
                line = if (seriesDone) "The next game is picked on the judge phone." else "Stay close: the judge swaps for the next match."
            }
        }
        return fields(
            "type" to "phone", "mode" to mode, "player" to seat, "text" to text, "game" to game, "sub" to line,
            "ready" to ready, "role" to role, "roundId" to round, "startNs" to startNs, "endNs" to endNs,
            // the judge phone shows the big screen instead of this view
            "judge" to (seat == judge() && (g != null || seats.count { it.connected } >= 1)),
        )
    }

    private fun pick(g: String) {
        if (seats.count { it.connected } < HostConfig.PLAYERS_NEEDED) return
        game = g
        pairs = listOf(1 to 2, 1 to 3, 2 to 3) // the judge is 3, then 2, then 1
        standings.fill(0)
        seriesDone = false
        startPair(0)
    }

    private fun startPair(i: Int) {
        pairIndex = i
        slots = pairs[i]
        wins = IntArray(2)
        points = IntArray(2)
        played = 0
        matchWinner = null
        undo = null
        goReady("")
    }

    private fun toMenu() {
        phase = "menu"
        game = null
        module = null
        matchWinner = null
        pairs = listOf()
        seriesDone = false
        headline = "Pick a game"
        sub = ""
    }

    private fun goReady(note: String) {
        phase = "ready"
        module = null
        replaying = false
        for (s in seats) s.ready = false
        headline = "${TITLES[game]}: round ${played + 1}"
        sub = note.ifEmpty { "Player ${slots.first} vs Player ${slots.second}. Player ${judge()} judges." }
    }

    private fun startRound(t: Long) {
        roundId++
        undo = null
        roundStartNs = t
        attacker = nextAttacker()
        module = when (game) {
            "quickDraw" -> QuickDraw(t, random(), speakerDelayMs * MS)
            "samurai" -> Samurai(t, attacker)
            else -> Zen(t)
        }
        phase = "round"
        headline = if (game == "samurai") "${name(attacker)} attacks" else TITLES.getValue(game!!)
        sub = ""
    }

    private fun finishRound(r: RoundResult, t: Long) {
        log("judged $game round $roundId (seats ${slots.first} vs ${slots.second}): $r")
        val m = module
        if (m is Zen) for (p in m.suspicious()) log("check: ${name(p)} final motion disagrees with the streamed values")
        val resultMs = if (game == "quickDraw") HostConfig.QUICKDRAW_RESULT_MS else HostConfig.RESULT_MS
        lastCueMs = (m as? QuickDraw)?.let { (it.cueScheduledNs - roundStartNs).toDouble() / MS + speakerDelayMs }
        phase = "result"
        module = null
        replaying = r is RoundResult.Replay
        if (r is RoundResult.Replay) {
            until = t + (if (game == "quickDraw") resultMs else HostConfig.REPLAY_MS) * MS
            headline = when {
                r.by != null -> "${mapOf("false start" to "False start", "no swing" to "No swing")[r.reason] ?: "Replay"}: ${name(r.by)}"
                r.reason == "nobody hit" -> "Draw: nobody hit"
                else -> "Replay: ${r.reason}"
            }
            sub = "Same round again"
            return
        }
        undo = Triple(wins.copyOf(), points.copyOf(), played)
        played++
        until = t + resultMs * MS
        val winner = when (r) {
            is RoundResult.Points -> {
                points[r.player - 1] += r.points
                matchWinner = samuraiWinner(points, played)
                headline = "${name(r.player)} scores ${r.points}"
                sub = "Clap was ${whole(r.gapMs)} ms from the swing"
                return
            }
            is RoundResult.Win -> r
            is RoundResult.Replay -> return
        }
        wins[winner.winner - 1]++
        matchWinner = if (wins[winner.winner - 1] >= HostConfig.WINS_NEEDED) winner.winner else null
        val d = winner.detail
        if (game == "quickDraw") {
            fun shot(p: Int): String {
                val ms = d["p${p}Ms"] ?: return "no shot"
                val angle = d["p${p}Deg"]?.let { " (${whole(abs(it))}° from level)" } ?: ""
                return if ("p${p}Miss" in d) "missed$angle" else "${whole(ms)} ms$angle"
            }
            headline = "${name(winner.winner)} wins the round"
            sub = "${name(1)}: ${shot(1)}   ${name(2)}: ${shot(2)}"
        } else {
            headline = "${name(winner.winner)} is calmest"
            sub = "Motion: ${name(1)} ${one(d.getValue("p1"))}   ${name(2)} ${one(d.getValue("p2"))}"
        }
    }

    private fun whole(v: Double) = String.format(Locale.US, "%.0f", v)
    private fun one(v: Double) = String.format(Locale.US, "%.1f", v)

    private fun advance() {
        val winner = matchWinner
        if (replaying || winner == null) return goReady("")
        phase = "match"
        standings[seatOf(winner) - 1]++
        headline = "${name(winner)} wins ${TITLES[game]}!"
        sub = if (game == "samurai") "${points[0]} to ${points[1]} points" else "${wins[0]} to ${wins[1]} rounds"
        sub += ". Next: " + (pairs.getOrNull(pairIndex + 1)?.let { "Player ${it.first} vs Player ${it.second}" } ?: "standings")
    }

    private fun afterMatch() {
        if (seriesDone) return toMenu()
        if (pairIndex + 1 < pairs.size) return startPair(pairIndex + 1)
        seriesDone = true
        val best = standings.max()
        val leaders = (1..3).filter { standings[it - 1] == best }
        headline = if (leaders.size == 1) "Player ${leaders[0]} wins the round-robin!"
        else "Round-robin tied: ${leaders.joinToString { "Player $it" }}"
        sub = (1..3).joinToString("   ") { "Player $it: ${standings[it - 1]}" }
    }
}
