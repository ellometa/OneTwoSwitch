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
    const val KEEP_FRACTION = 0.2
    const val MAX_OFFSET_STEP_NS = 2_000_000L // smoothing: largest jump per re-sync
    const val WARN_UNCERTAINTY_MS = 10.0
    const val BAD_UNCERTAINTY_MS = 20.0
}
