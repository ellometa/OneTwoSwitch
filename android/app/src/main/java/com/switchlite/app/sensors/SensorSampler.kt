package com.switchlite.app.sensors

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread

/** Gyroscope, linear acceleration and gravity direction at the fastest rate, delivered on a background thread. */
class SensorSampler(
    context: Context,
    private val onSample: (type: Int, tNs: Long, x: Float, y: Float, z: Float) -> Unit,
) : SensorEventListener {
    private val manager = context.getSystemService(SensorManager::class.java)
    private var thread: HandlerThread? = null

    fun start() {
        if (thread != null) return
        val t = HandlerThread("sensors").also { it.start() }
        thread = t
        for (type in intArrayOf(Sensor.TYPE_GYROSCOPE, Sensor.TYPE_LINEAR_ACCELERATION, Sensor.TYPE_GRAVITY)) {
            manager.getDefaultSensor(type)?.let {
                manager.registerListener(this, it, SensorManager.SENSOR_DELAY_FASTEST, Handler(t.looper))
            }
        }
    }

    fun stop() {
        manager.unregisterListener(this)
        thread?.quitSafely()
        thread = null
    }

    override fun onSensorChanged(e: SensorEvent) =
        onSample(e.sensor.type, e.timestamp, e.values[0], e.values[1], e.values[2])

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
