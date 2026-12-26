package com.switchlite.app

/** All TUNABLE phone numbers live here. */
object Config {
    const val SERVER_PORT = 8080
    const val DEFAULT_SERVER_IP = "192.168.2.1" // usual macOS hotspot gateway
    const val SYNC_ROUNDS = 50
    const val RESYNC_ROUNDS = 20
    const val SYNC_GAP_MS = 20L
    const val RESYNC_INTERVAL_MS = 5_000L
    const val REPLY_TIMEOUT_MS = 1_000L
    const val HEARTBEAT_MS = 1_000L // OkHttp pings the server this often and fails the socket if no pong
    const val RECONNECT_MS = 500L // wait between connection attempts, retried until the user disconnects
    const val KEEP_FRACTION = 0.2
    const val MAX_OFFSET_STEP_NS = 2_000_000L // smoothing: largest jump per re-sync
    const val WARN_UNCERTAINTY_MS = 10.0
    const val BAD_UNCERTAINTY_MS = 20.0
}

/** Detector thresholds. All untuned: set them from real traces. */
object DetectorConfig {
    const val ANGLE_HISTORY_NS = 1_000_000_000L // how far back a button press can look up the barrel angle
    const val FLICK_RAD_S = 8.0
    const val FLICK_REFRACTORY_NS = 500_000_000L
    const val SWING_RAD_S = 6.0
    const val SWING_MAX_NS = 500_000_000L // longest wait for the peak
    const val CLAP_JERK = 2000.0 // m/s^3
    const val CLAP_REFRACTORY_NS = 300_000_000L
    const val ZEN_GYRO_FLOOR = 0.03 // rad/s, ignored as noise
    const val ZEN_ACCEL_FLOOR = 0.15 // m/s^2
    const val MAX_TRACE_ROWS = 40_000 // about 30 s of both sensors
}
