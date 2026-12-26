package com.switchlite.app.net

import android.os.Build
import android.os.SystemClock
import com.switchlite.app.Config
import com.switchlite.app.timesync.Estimate
import com.switchlite.app.timesync.Sample
import com.switchlite.app.timesync.estimateOffset
import com.switchlite.app.timesync.smooth
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Connects to the laptop and keeps the clock offset up to date on its own thread.
 * Messages mirror server/src/protocol.ts. [onStatus] and [onEstimate] run off the main thread.
 */
class SyncClient(
    private val onStatus: (String) -> Unit,
    private val onEstimate: (Estimate?) -> Unit, // null: no current sync
    private val onMessage: (JSONObject) -> Unit, // everything except sync replies
    private val onLost: () -> Unit = {}, // the connection is gone: what the server showed is stale
) {
    private val http = OkHttpClient.Builder().pingInterval(Config.HEARTBEAT_MS, TimeUnit.MILLISECONDS).build()
    private val clientId = UUID.randomUUID().toString() // lets the server tell this app run from another phone
    private var socket: WebSocket? = null
    private var worker: Thread? = null
    @Volatile private var host: String? = null // set while the user wants to be connected
    @Volatile private var player = 0 // seat from the server, asked for again after a reconnect

    /** Latest clock offset, or null while not synced. */
    @Volatile var offsetNs: Long? = null
        private set

    /** Sends a message if connected. Safe from any thread. */
    fun send(message: JSONObject) {
        socket?.send(message.toString())
    }

    fun connect(host: String) {
        if (host != this.host) player = 0 // a seat number belongs to one server: do not carry it to another
        this.host = host
        onLost()
        onEstimate(null)
        open(host)
    }

    private fun open(host: String) {
        teardown()
        onStatus("Connecting to $host…")
        val replies = LinkedBlockingQueue<Pair<JSONObject, Long>>()
        val request = Request.Builder().url("http://$host:${Config.SERVER_PORT}").build()
        socket = http.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (webSocket !== socket) return
                webSocket.send(JSONObject().put("type", "hello").put("role", "phone").put("client", clientId).apply { if (player > 0) put("player", player) }.toString())
                onStatus("Syncing…")
                worker = thread(name = "timesync") { syncLoop(webSocket, replies) }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val t4 = SystemClock.elapsedRealtimeNanos() // stamp before parsing
                val message = JSONObject(text)
                when (message.optString("type")) {
                    "pong" -> replies.put(message to t4)
                    "assigned" -> { player = message.optInt("player"); onMessage(message) }
                    "full" -> { this@SyncClient.host = null; teardown(); onMessage(message) } // do not keep knocking
                    else -> onMessage(message)
                }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) = lost(webSocket, "server closed")

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) =
                lost(webSocket, t.message ?: t.javaClass.simpleName)
        })
    }

    fun close() {
        host = null
        player = 0
        teardown()
    }

    private fun teardown() {
        worker?.interrupt()
        worker = null
        socket?.cancel()
        socket = null
        offsetNs = null
    }

    private fun lost(webSocket: WebSocket, why: String) {
        if (webSocket !== socket) return
        worker?.interrupt()
        offsetNs = null
        onEstimate(null)
        onLost()
        socket = null
        webSocket.cancel()
        val h = host ?: return onStatus("Disconnected: $why")
        onStatus("Lost connection ($why). Reconnecting…")
        thread(name = "reconnect") {
            Thread.sleep(Config.RECONNECT_MS)
            if (host == h && socket == null) open(h)
        }
    }

    private fun syncLoop(ws: WebSocket, replies: LinkedBlockingQueue<Pair<JSONObject, Long>>) {
        var offset: Long? = null
        var rounds = Config.SYNC_ROUNDS
        var nextId = 0
        try {
            while (true) {
                val samples = ArrayList<Sample>(rounds)
                repeat(rounds) {
                    val id = ++nextId
                    val ping = JSONObject().put("type", "ping").put("id", id)
                    ws.send(ping.put("t1", SystemClock.elapsedRealtimeNanos()).toString())
                    while (true) { // skip late replies to earlier pings
                        val (msg, t4) = replies.poll(Config.REPLY_TIMEOUT_MS, TimeUnit.MILLISECONDS) ?: break
                        if (msg.optString("type") == "pong" && msg.optInt("id") == id) {
                            samples += Sample(msg.getLong("t1"), msg.getLong("t2"), msg.getLong("t3"), t4)
                            break
                        }
                    }
                    Thread.sleep(Config.SYNC_GAP_MS)
                }
                if (samples.isEmpty()) {
                    offsetNs = null
                    onEstimate(null)
                    onStatus("No replies from server")
                } else {
                    val estimate = estimateOffset(samples)
                    val applied = offset?.let { smooth(it, estimate.offsetNs) } ?: estimate.offsetNs
                    offset = applied
                    offsetNs = applied
                    val result = estimate.copy(offsetNs = applied)
                    onStatus("Synced (${samples.size}/$rounds replies)")
                    onEstimate(result)
                    ws.send(report(result))
                }
                rounds = Config.RESYNC_ROUNDS
                Thread.sleep(Config.RESYNC_INTERVAL_MS)
            }
        } catch (_: InterruptedException) {
            // closed
        }
    }

    private fun report(e: Estimate) = JSONObject()
        .put("type", "syncReport")
        .put("device", "${Build.MANUFACTURER} ${Build.MODEL}")
        .put("offsetNs", e.offsetNs)
        .put("bestRttNs", e.bestRttNs)
        .put("jitterNs", e.jitterNs)
        .put("uncertaintyNs", e.uncertaintyNs)
        .toString()
}
