package com.switchlite.app.host

import android.content.Context
import android.os.SystemClock
import android.util.Log
import com.switchlite.app.Config
import org.java_websocket.WebSocket
import org.java_websocket.framing.Framedata
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import org.json.JSONObject
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import kotlin.random.Random

private const val TAG = "host"

/**
 * The referee running inside one phone: that phone is the time master and the others connect to it.
 * All game state is touched on one thread ([loop]); the socket threads only stamp and hand over.
 */
class HostServer(context: Context, private val onError: (String) -> Unit) : WebSocketServer(InetSocketAddress(Config.SERVER_PORT)) {
    private val startNs = SystemClock.elapsedRealtimeNanos()
    private fun nowNs() = SystemClock.elapsedRealtimeNanos() - startNs
    private val prefs = context.getSharedPreferences("host", Context.MODE_PRIVATE)
    // ponytail: one speaker delay for all judge phones; store one per device model if the beeps differ
    private val referee = Referee(::nowNs, Random::nextDouble, prefs.getInt("speakerDelayMs", 0), { Log.i(TAG, it) }) {
        prefs.edit().putInt("speakerDelayMs", it).apply()
    }
    private val hub = Hub(referee, ::nowNs) { Log.i(TAG, it) }
    private val loop = Executors.newSingleThreadScheduledExecutor()
    private val heard = ConcurrentHashMap<WebSocket, Long>() // last time anything arrived

    init {
        isReuseAddr = true
        isTcpNoDelay = true
        connectionLostTimeout = 0 // the heartbeat below is stricter
    }

    /** Runs on the game thread. A broken message must never stop the game. */
    private fun game(work: () -> Unit) {
        try {
            loop.execute { guarded(work) }
        } catch (_: RejectedExecutionException) {
            // a socket spoke while hosting was being shut down
        }
    }

    private fun guarded(work: () -> Unit) {
        try {
            work()
        } catch (e: Exception) {
            Log.w(TAG, "bad message: $e")
        }
    }

    override fun onStart() {
        loop.scheduleAtFixedRate({ guarded { referee.tick(); hub.flush() } }, 0, HostConfig.TICK_MS, TimeUnit.MILLISECONDS)
        loop.scheduleAtFixedRate({
            guarded {
                for (ws in connections) {
                    if (nowNs() - (heard[ws] ?: nowNs()) > HostConfig.HEARTBEAT_SILENCE_MS * MS) ws.closeConnection(1001, "silent")
                    else if (ws.isOpen) ws.sendPing()
                }
            }
        }, HostConfig.HEARTBEAT_MS, HostConfig.HEARTBEAT_MS, TimeUnit.MILLISECONDS)
    }

    override fun onOpen(ws: WebSocket, handshake: ClientHandshake) {
        heard[ws] = nowNs()
        ws.setAttachment(
            Conn(
                ws.remoteSocketAddress?.address?.hostAddress ?: "?",
                send = { if (ws.isOpen) ws.send(JSONObject(it).toString()) },
                close = { ws.closeConnection(1000, "replaced") },
            ),
        )
    }

    override fun onMessage(ws: WebSocket, message: String) {
        val t2 = nowNs()
        heard[ws] = t2
        val conn = ws.getAttachment<Conn>() ?: return
        if (message.length > 1_000_000) return
        game { hub.onMessage(conn, JSONObject(message), t2) }
    }

    override fun onWebsocketPong(conn: WebSocket, f: Framedata) {
        heard[conn] = nowNs()
    }

    override fun onClose(ws: WebSocket, code: Int, reason: String?, remote: Boolean) {
        heard.remove(ws)
        val conn = ws.getAttachment<Conn>() ?: return
        game { hub.onClose(conn) }
    }

    override fun onError(ws: WebSocket?, ex: Exception) {
        Log.w(TAG, "socket error: $ex")
        if (ws == null) onError("Could not host: ${ex.message}") // the server itself failed, e.g. port in use
    }

    fun shutdown() {
        loop.shutdownNow()
        try {
            stop(500)
        } catch (_: InterruptedException) {
        }
    }
}

/** What the other phones type to join: this phone's home-network addresses, hotspot or Wi-Fi. */
fun hostAddresses(): List<String> =
    NetworkInterface.getNetworkInterfaces().asSequence()
        .filter { it.isUp && !it.isLoopback && !it.name.startsWith("rmnet") && !it.name.startsWith("tun") } // not mobile data, not VPN
        .flatMap { it.inetAddresses.asSequence() }
        .filter { it.isSiteLocalAddress && it.address.size == 4 }
        .map { it.hostAddress!! }
        .toList()
