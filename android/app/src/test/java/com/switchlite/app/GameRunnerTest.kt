package com.switchlite.app

import org.junit.Assert.assertEquals
import org.junit.Test

class GameRunnerTest {
    private val ms = 1_000_000L
    private val sent = mutableListOf<String>()
    private val runner = GameRunner({ 1000 * ms }) { game, kind, round, phone, server, value ->
        sent += "$game $kind r$round phone=${phone / ms} server=${server / ms}" + (value?.let { " v=%.1f".format(it) } ?: "")
    }

    private fun round(game: String, role: String? = null, endNs: Long = 0) =
        PhoneView("round", 1, "", null, false, game, 7, role, endNs)

    @Test
    fun quickDrawFlickIsStampedInServerTime() {
        runner.onPhone(round("quickDraw"))
        runner.onSample(true, 0, 0f, 0f, 0f)
        runner.onSample(true, 5 * ms, 12f, 0f, 0f)
        assertEquals(listOf("quickDraw flick r7 phone=5 server=1005"), sent)
    }

    @Test
    fun volumeButtonFiresQuickDrawOnly() {
        runner.onButton(3 * ms) // no round yet
        runner.onPhone(round("quickDraw"))
        runner.onButton(9 * ms)
        assertEquals(listOf("quickDraw flick r7 phone=9 server=1009"), sent)
        sent.clear()
        runner.onPhone(round("zen").copy(roundId = 8))
        runner.onButton(9 * ms)
        assertEquals(emptyList<String>(), sent)
    }

    @Test
    fun quickDrawRoundSendsItsMotionOnceWhenItEnds() {
        var replays = 0
        var rows = listOf<DoubleArray>()
        var events = listOf<ReplayEvent>()
        val r = GameRunner({ 1000 * ms }, onReplay = { _, s, e -> replays++; rows = s; events = e }) { _, _, _, _, _, _, -> }
        r.onPhone(round("quickDraw").copy(startNs = 1000 * ms))
        r.onGravity(0f, -9.8f, 0f) // hanging straight down
        r.onSample(true, 0, 0f, 0f, 0f)
        r.onSample(true, 5 * ms, 0f, 0f, 0f) // under 9.5 ms after the last row: skipped
        r.onGravity(0f, 0f, 9.8f) // level
        r.onSample(true, 12 * ms, 12f, 0f, 0f) // a flick
        r.onButton(20 * ms)
        r.onPhone(round("quickDraw").copy(mode = "result"))
        r.onPhone(round("quickDraw").copy(mode = "result")) // sent only once
        assertEquals(1, replays)
        assertEquals(2, rows.size)
        assertEquals(-90.0, rows[0][2], 0.01)
        assertEquals(12.0, rows[1][0], 0.001) // ms from the round start, server time
        assertEquals(12.0, rows[1][1], 0.001) // spin speed
        assertEquals(listOf("flick" to 12.0), events.map { it.kind to it.tMs }) // the later button press is not a second shot
        assertEquals(0.0, events[0].deg!!, 0.01)
    }

    @Test
    fun oneShotPerRoundEvenIfTheButtonPressJoltsTheGyro() {
        runner.onPhone(round("quickDraw").copy(startNs = 1000 * ms))
        assertEquals(true, runner.onButton(9 * ms))
        runner.onSample(true, 0, 0f, 0f, 0f)
        runner.onSample(true, 12 * ms, 12f, 0f, 0f) // the jolt crosses the flick threshold
        assertEquals(false, runner.onButton(30 * ms)) // a second press does nothing, no second click
        assertEquals(listOf("quickDraw flick r7 phone=9 server=1009"), sent)
        sent.clear()
        runner.onPhone(round("quickDraw").copy(roundId = 8, startNs = 1000 * ms)) // next round shoots again
        assertEquals(true, runner.onButton(40 * ms))
    }

    @Test
    fun shotsCarryTheBarrelAngle() {
        runner.onPhone(round("quickDraw").copy(startNs = 1000 * ms))
        runner.onGravity(0f, 9.8f * 0.5f, 9.8f * 0.866f) // top edge 30 degrees above level
        runner.onButton(9 * ms)
        assertEquals(listOf("quickDraw flick r7 phone=9 server=1009 v=30.0"), sent)
    }

    @Test
    fun samuraiAttackerSwingsAndDefenderClaps() {
        runner.onPhone(round("samurai", "attacker"))
        runner.onSample(false, 0, 0f, 0f, 0f)
        for ((i, s) in listOf(0f, 8f, 12f, 3f, 0f).withIndex()) runner.onSample(true, (i * 5) * ms, s, 0f, 0f)
        assertEquals(listOf("samurai swing r7 phone=10 server=1010"), sent)

        sent.clear()
        runner.onPhone(round("samurai", "defender").copy(roundId = 8))
        runner.onSample(true, 0, 20f, 0f, 0f) // the defender ignores the gyro
        runner.onSample(false, 0, 0f, 0f, 0f)
        runner.onSample(false, 5 * ms, 30f, 0f, 0f)
        assertEquals(listOf("samurai clap r8 phone=5 server=1005"), sent)
    }

    @Test
    fun zenStreamsThenSendsOneFinalAndStops() {
        runner.onPhone(round("zen", endNs = 1300 * ms)) // 300 ms of server time from sensor time 0
        for (i in 0..80) runner.onSample(true, i * 5 * ms, 1f, 0f, 0f)
        assertEquals(listOf("zen motion", "zen motion", "zen motion", "zen final"), sent.map { it.substringBefore(" r7") })
        runner.onPhone(PhoneView("result", 1, "", null, false, "zen", 0, null, 0))
        runner.onSample(true, 500 * ms, 1f, 0f, 0f)
        assertEquals(4, sent.size)
    }

    @Test
    fun ignoresSamplesOutsideARound() {
        runner.onSample(true, 0, 20f, 0f, 0f)
        runner.onPhone(PhoneView("ready", 1, "", null, false, "quickDraw", 0, null, 0))
        runner.onSample(true, 5 * ms, 20f, 0f, 0f)
        assertEquals(0, sent.size)
    }
}
