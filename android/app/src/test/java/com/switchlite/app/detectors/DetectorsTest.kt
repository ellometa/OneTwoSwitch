package com.switchlite.app.detectors

import org.junit.Assert.assertEquals
import org.junit.Test

class DetectorsTest {
    private val ms = 1_000_000L

    /** Feeds one speed every 5 ms and returns the detected times in ms. */
    private fun run(speeds: List<Double>, detect: (Long, Double) -> Long?) =
        speeds.mapIndexedNotNull { i, s -> detect(i * 5 * ms, s)?.div(ms) }

    @Test
    fun flickReportsTheFirstCrossingOnce() {
        val d = FlickDetector(8.0)
        assertEquals(listOf(10L), run(listOf(0.0, 5.0, 9.0, 14.0, 9.0, 0.0, 9.0), d::onSample))
    }

    @Test
    fun swingReportsThePeak() {
        val d = SwingDetector(6.0)
        assertEquals(listOf(15L), run(listOf(0.0, 7.0, 10.0, 15.0, 9.0, 1.0, 0.0), d::onSample))
    }

    @Test
    fun clapNeedsASuddenChange() {
        val d = ClapDetector(2000.0)
        val slow = listOf(0f, 2f, 4f, 6f) // 400 m/s^3
        val hit = listOf(30f, 0f) // 4800 m/s^3, second spike is inside the rest period
        val times = (slow + hit).mapIndexedNotNull { i, x -> d.onSample(i * 5 * ms, x, 0f, 0f) }
        assertEquals(listOf(20 * ms), times)
    }

    @Test
    fun motionIgnoresNoise() {
        val m = MotionMeter()
        repeat(201) { m.onGyro(it * 5 * ms, 0.01) }
        assertEquals(0.0, m.total, 1e-9)
        repeat(200) { m.onGyro((201 + it) * 5 * ms, 1.0) }
        assertEquals(1.0, m.total, 1e-6)
    }
}
