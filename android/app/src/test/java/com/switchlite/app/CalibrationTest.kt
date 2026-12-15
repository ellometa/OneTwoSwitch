package com.switchlite.app

import com.switchlite.app.calibration.Calibration
import com.switchlite.app.calibration.Calibrator
import com.switchlite.app.calibration.elevationDeg
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class CalibrationTest {
    private fun feed(c: Calibrator, gx: Float, gy: Float, gz: Float, wobble: Float = 0f) {
        repeat(100) { c.gyro(if (it % 2 == 0) wobble else -wobble, 0.001f, 0f); c.gravity(gx, gy, gz) }
    }

    @Test
    fun elevationFollowsTheTopEdge() {
        val none = Calibration.NONE
        assertEquals(-90.0, elevationDeg(0f, -9.8f, 0f, none)!!, 0.01) // rest: hanging down
        assertEquals(0.0, elevationDeg(0f, 0f, 9.8f, none)!!, 0.01)
        assertEquals(90.0, elevationDeg(0f, 9.8f, 0f, none)!!, 0.01)
        assertNull(elevationDeg(0f, 0f, 0.1f, none)) // free fall
    }

    @Test
    fun flatAndStillGivesALevelOffsetThatMakesFlatReadZero() {
        val c = Calibrator()
        feed(c, 0.2f, 0.5f, 9.78f) // sits a little tilted
        val (cal, _) = c.finish()
        assertNotNull(cal)
        assertEquals(0.0, elevationDeg(0.2f, 0.5f, 9.78f, cal!!)!!, 0.01)
    }

    @Test
    fun rejectsMovingOrTiltedPhones() {
        val moving = Calibrator().also { feed(it, 0f, 0f, 9.8f, wobble = 0.5f) }
        assertNull(moving.finish().first)
        val tilted = Calibrator().also { feed(it, 0f, 3f, 9.3f) } // about 18 degrees
        assertNull(tilted.finish().first)
        assertNull(Calibrator().finish().first)
    }
}
