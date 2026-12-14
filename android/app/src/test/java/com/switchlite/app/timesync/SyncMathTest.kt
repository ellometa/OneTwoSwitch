package com.switchlite.app.timesync

import org.junit.Assert.assertEquals
import org.junit.Test

class SyncMathTest {
    private val ms = 1_000_000L
    private val offset = 5_000 * ms

    private fun exchange(t1: Long, upMs: Long, downMs: Long): Sample {
        val t2 = t1 + upMs * ms + offset
        val t3 = t2 + ms / 10
        return Sample(t1, t2, t3, t3 - offset + downMs * ms)
    }

    @Test
    fun symmetricDelayIsExact() {
        val r = estimateOffset(listOf(exchange(0, 3, 3)))
        assertEquals(offset, r.offsetNs)
        assertEquals(6 * ms, r.bestRttNs)
        assertEquals(3 * ms, r.uncertaintyNs)
    }

    @Test
    fun slowSamplesAreDropped() {
        val samples = List(8) { exchange(it * 20 * ms, 30, 5) } + List(2) { exchange(it * ms, 2, 2) }
        assertEquals(offset, estimateOffset(samples).offsetNs)
    }

    @Test
    fun smoothingLimitsTheStep() {
        assertEquals(2 * ms, smooth(0, 50 * ms, 2 * ms))
        assertEquals(-2 * ms, smooth(0, -50 * ms, 2 * ms))
        assertEquals(ms, smooth(0, ms, 2 * ms))
    }
}
