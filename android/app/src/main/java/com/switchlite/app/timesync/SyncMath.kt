package com.switchlite.app.timesync

import com.switchlite.app.Config
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt

data class Sample(val t1: Long, val t2: Long, val t3: Long, val t4: Long)

/** serverTime = phoneTime + offsetNs */
data class Estimate(val offsetNs: Long, val bestRttNs: Long, val jitterNs: Long, val uncertaintyNs: Long)

/** Same math as server/src/timesync.ts. */
fun estimateOffset(samples: List<Sample>): Estimate {
    require(samples.isNotEmpty())
    val all = samples
        .map { ((it.t2 - it.t1) + (it.t3 - it.t4)) / 2 to (it.t4 - it.t1) - (it.t3 - it.t2) }
        .sortedBy { it.second }
    val kept = all.take(max(1, (all.size * Config.KEEP_FRACTION).roundToInt())).map { it.first }.sorted()
    val mid = kept.size / 2
    val median = if (kept.size % 2 == 1) kept[mid] else (kept[mid - 1] + kept[mid]) / 2
    val bestRtt = all.first().second
    val mean = all.sumOf { it.second.toDouble() } / all.size
    val jitter = sqrt(all.sumOf { (it.second - mean) * (it.second - mean) } / all.size)
    return Estimate(median, bestRtt, jitter.toLong(), bestRtt / 2 + (kept.last() - kept.first()))
}

/** Moves from [current] toward [next] by at most [maxStep], so one bad estimate cannot jump the clock. */
fun smooth(current: Long, next: Long, maxStep: Long = Config.MAX_OFFSET_STEP_NS): Long =
    current + (next - current).coerceIn(-maxStep, maxStep)
