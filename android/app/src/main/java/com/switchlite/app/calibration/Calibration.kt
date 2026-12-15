package com.switchlite.app.calibration

import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.sqrt

/**
 * Where "level" and "still" are for this phone, measured with it lying flat, screen up.
 * levelX and levelY are how far gravity leans off the screen's normal on each axis (unit vector parts).
 */
class Calibration(val levelX: Double = 0.0, val levelY: Double = 0.0, val gyroBias: DoubleArray = DoubleArray(3)) {
    companion object {
        val NONE = Calibration()
    }
}

/** Degrees the top edge points above level (negative = below). Null if gravity is unusable. */
fun elevationDeg(gx: Float, gy: Float, gz: Float, c: Calibration): Double? {
    val n = sqrt((gx * gx + gy * gy + gz * gz).toDouble())
    if (n < 1.0) return null // free fall or a bad reading
    val up = (gy / n - c.levelY).coerceIn(-1.0, 1.0)
    return Math.toDegrees(asin(up))
}

/** Collects readings while the phone lies flat and still, then works out the calibration. */
class Calibrator {
    private var gyroN = 0
    private val gSum = DoubleArray(3)
    private val gSq = DoubleArray(3)
    private var gravN = 0
    private val vSum = DoubleArray(3)

    @Synchronized
    fun gyro(x: Float, y: Float, z: Float) {
        gyroN++
        for ((i, v) in floatArrayOf(x, y, z).withIndex()) {
            gSum[i] += v
            gSq[i] += v.toDouble() * v
        }
    }

    @Synchronized
    fun gravity(x: Float, y: Float, z: Float) {
        gravN++
        for ((i, v) in floatArrayOf(x, y, z).withIndex()) vSum[i] += v
    }

    /** The calibration, or a reason it failed. */
    @Synchronized
    fun finish(): Pair<Calibration?, String> {
        if (gyroN < 50 || gravN < 20) return null to "Not enough sensor readings. Try again."
        val mean = DoubleArray(3) { gSum[it] / gyroN }
        val worstStd = (0..2).maxOf { sqrt(maxOf(0.0, gSq[it] / gyroN - mean[it] * mean[it])) }
        if (worstStd > MAX_GYRO_STD) return null to "Phone moved. Keep it still on a table and try again."
        val g = DoubleArray(3) { vSum[it] / gravN }
        val n = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2])
        val tilt = Math.toDegrees(acos((g[2] / n).coerceIn(-1.0, 1.0)))
        if (g[2] < 0 || tilt > MAX_TILT_DEG) return null to "Phone is not flat, screen up (off by %.0f°). Try again.".format(tilt)
        return Calibration(g[0] / n, g[1] / n, mean) to "Level set. Phone was %.1f° off flat, gyro offset %.3f rad/s.".format(tilt, sqrt(mean.sumOf { it * it }))
    }

    companion object {
        const val MAX_GYRO_STD = 0.03 // rad/s: more than this means it was moving
        const val MAX_TILT_DEG = 8.0 // lying on a table should be far closer than this
    }
}
