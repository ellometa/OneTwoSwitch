package com.switchlite.app.detectors

import com.switchlite.app.DetectorConfig as C
import kotlin.math.sqrt

fun magnitude(x: Float, y: Float, z: Float): Double = sqrt((x * x + y * y + z * z).toDouble())

/** Gyroscope. Returns the time of the first sample that crossed the threshold. */
class FlickDetector(private val threshold: Double = C.FLICK_RAD_S) {
    private var armed = true
    private var lastNs: Long? = null

    fun onSample(tNs: Long, speed: Double): Long? {
        if (speed < threshold / 2) armed = true
        val rested = lastNs?.let { tNs - it >= C.FLICK_REFRACTORY_NS } ?: true
        if (!armed || !rested || speed < threshold) return null
        armed = false
        lastNs = tNs
        return tNs
    }
}

/** Gyroscope. Returns the time of the fastest sample, once the swing is over. */
class SwingDetector(private val threshold: Double = C.SWING_RAD_S) {
    private var startNs: Long? = null
    private var peakNs = 0L
    private var peak = 0.0
    private var armed = true

    fun onSample(tNs: Long, speed: Double): Long? {
        val start = startNs
        if (start == null) {
            if (speed < threshold / 2) armed = true
            if (armed && speed >= threshold) {
                startNs = tNs
                peakNs = tNs
                peak = speed
                armed = false
            }
            return null
        }
        if (speed > peak) {
            peak = speed
            peakNs = tNs
        }
        if (speed >= threshold / 2 && tNs - start < C.SWING_MAX_NS) return null
        startNs = null
        return peakNs
    }
}

/** Linear acceleration. A clap is a sharp jerk: acceleration changing very fast. */
class ClapDetector(private val threshold: Double = C.CLAP_JERK) {
    private var previous: FloatArray? = null
    private var previousNs = 0L
    private var lastNs: Long? = null

    fun onSample(tNs: Long, x: Float, y: Float, z: Float): Long? {
        val before = previous
        val dt = (tNs - previousNs) / 1e9
        previous = floatArrayOf(x, y, z)
        previousNs = tNs
        if (before == null || dt <= 0) return null
        val jerk = magnitude(x - before[0], y - before[1], z - before[2]) / dt
        val rested = lastNs?.let { tNs - it >= C.CLAP_REFRACTORY_NS } ?: true
        if (jerk < threshold || !rested) return null
        lastNs = tNs
        return tNs
    }
}

/** Running total of movement for Zen. Gyro and linear acceleration are summed separately. */
class MotionMeter {
    var total = 0.0
        private set
    private var gyroNs: Long? = null
    private var accelNs: Long? = null

    fun onGyro(tNs: Long, speed: Double) {
        gyroNs?.let { add(speed, C.ZEN_GYRO_FLOOR, tNs - it) }
        gyroNs = tNs
    }

    fun onAccel(tNs: Long, accel: Double) {
        accelNs?.let { add(accel, C.ZEN_ACCEL_FLOOR, tNs - it) }
        accelNs = tNs
    }

    private fun add(value: Double, floor: Double, dtNs: Long) {
        if (value > floor) total += value * dtNs / 1e9
    }
}
