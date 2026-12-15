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
