package com.switchlite.app.host

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

private class Rig {
    var now = 1_000 * MS
    val r = Referee({ now }, { 0.0 }) // Quick Draw cue 2000 ms after the round starts

    init {
        for (s in 1..3) join(s)
    }

    fun join(seat: Int) {
        r.setConnected(seat, true)
        r.setSync(seat, mapOf("uncertaintyNs" to 2 * MS))
    }

    @Suppress("UNCHECKED_CAST")
    val pair get() = r.snapshot()["pair"] as List<Int>
    fun advance(ms: Long) {
        now += ms * MS
        r.tick()
    }

    fun startRound(): Long {
        for (s in pair) r.ready(s)
        r.tick()
        advance(3000)
        assertEquals("round", r.phase)
        return now
    }

    fun shoot(winner: Int) {
        val start = startRound()
        r.input(winner, "flick", start + 2200 * MS, 0.0)
        r.input(pair.first { it != winner }, "flick", start + 2260 * MS, 0.0)
        advance(2800)
        advance(1000)
        advance(HostConfig.QUICKDRAW_RESULT_MS.toLong())
    }
}

class RefereeTest {
    @Test fun `the judge rotates and the winner of the round-robin is named`() {
        val t = Rig()
        t.r.command("pick", "quickDraw")
        val judges = mutableListOf<Int>()
        for (winner in listOf(2, 3, 2)) {
            judges += t.r.judge()
            assertEquals("watch", t.r.phoneView(t.r.judge())["mode"])
            t.shoot(winner)
            t.shoot(winner)
            t.advance(HostConfig.QUICKDRAW_RESULT_MS.toLong())
            assertEquals("match", t.r.phase)
            t.r.command("continue")
        }
        assertEquals(listOf(3, 2, 1), judges)
        assertEquals("Player 2 wins the round-robin!", t.r.snapshot()["headline"])
    }

    @Test fun `a game needs three phones`() {
        val t = Rig()
        t.r.setConnected(3, false)
        t.r.command("pick", "zen")
        assertEquals("menu", t.r.phase)
    }

    @Test fun `no round starts while the judge is away`() {
        val t = Rig()
        t.r.command("pick", "quickDraw")
        t.r.setConnected(3, false)
        for (s in t.pair) t.r.ready(s)
        t.r.tick()
        assertEquals("ready", t.r.phase)
        assertEquals("Player 3 reconnecting…", t.r.snapshot()["headline"])
        assertEquals("Player 3 dropped out", t.r.phoneView(1)["text"])
    }

    @Test fun `a false start replays without scoring and restart keeps earlier rounds`() {
        val t = Rig()
        t.r.command("pick", "quickDraw")
        t.shoot(1)
        val start = t.startRound()
        t.r.input(2, "flick", start + 500 * MS)
        t.advance(10)
        assertEquals("False start: Player 2", t.r.snapshot()["headline"])
        t.r.command("restart")
        assertEquals(listOf(1, 0), t.r.snapshot()["scores"])
    }

    @Test fun `samurai scores the defender and zen takes the stillest`() {
        val s = Rig()
        s.r.command("pick", "samurai")
        var start = s.startRound()
        s.r.input(1, "swing", start + 1000 * MS)
        s.r.input(2, "clap", start + 1150 * MS)
        s.advance(3000)
        assertEquals(listOf(0, 5), s.r.snapshot()["scores"])

        val z = Rig()
        z.r.command("pick", "zen")
        start = z.startRound()
        z.r.input(1, "final", start + 20_000 * MS, 6.0)
        z.r.input(2, "final", start + 20_000 * MS, 9.0)
        z.advance(20_000)
        assertEquals("Player 1 is calmest", z.r.snapshot()["headline"])
    }

    /** Random messages, many of them broken: nothing may throw, and the game must stay playable. */
    @Test fun `survives random and broken messages`() {
        val junk = listOf<Any?>(null, -1, 0, 3, 4, 1.5, 1e300, "", "x", "__proto__", true, JSONObject(), Long.MAX_VALUE)
        repeat(300) { seed ->
            val random = Random(seed)
            var now = 1_000 * MS
            val r = Referee({ now }, random::nextDouble)
            val hub = Hub(r, { now })
            val conns = MutableList(5) { Conn("c$it", {}) }
            fun <T> pick(vararg a: T) = a[random.nextInt(a.size)]
            repeat(1000) {
                val i = random.nextInt(conns.size)
                val roll = random.nextInt(100)
                if (roll < 60) {
                    val m = JSONObject()
                        .put("type", pick("hello", "ready", "ready", "ready", "syncReport", "command", "command", "input", "input", "replay", "ping"))
                        .put("role", pick("phone", "phone", "lobby"))
                        .put("cmd", pick("pick", "continue", "restart", "menu", "speaker"))
                        .put("game", pick("quickDraw", "samurai", "zen"))
                        .put("deltaMs", pick(5, -5))
                        .put("kind", pick("flick", "swing", "clap", "motion", "final"))
                        .put("round", r.roundId)
                        .put("serverTimeNs", now + random.nextInt(-300, 500) * MS).put("phoneTimeNs", now)
                        .put("offsetNs", 1).put("bestRttNs", 1).put("jitterNs", 1).put("uncertaintyNs", 1)
                        .put("id", 1).put("t1", 1)
                    if (random.nextInt(8) == 0) {
                        val key = pick("type", "player", "value", "round", "serverTimeNs", "deltaMs", "samples", "events", "uncertaintyNs", "game", "id")
                        m.put(key, junk[random.nextInt(junk.size)])
                    }
                    hub.onMessage(conns[i], m, now)
                } else if (roll < 62) {
                    hub.onClose(conns[i])
                    conns[i] = Conn("again", {})
                } else {
                    now += pick(1L, 20L, 200L, 1000L, 4000L, 25_000L) * MS
                    r.tick()
                    hub.flush()
                }
                val snap = r.snapshot()
                assertTrue((snap["speakerDelayMs"] as Int) in 0..HostConfig.SPEAKER_DELAY_MAX_MS)
                val text = snap.toString() + (1..3).joinToString { r.phoneView(it).toString() }
                assertTrue("seed $seed: $text", "null" !in text && "NaN" !in text)
            }
            // whatever happened, the game can still be left
            r.command("menu")
            assertEquals("menu", r.phase)
        }
    }
}
