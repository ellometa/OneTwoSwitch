package com.switchlite.app.host

import org.json.JSONArray
import org.json.JSONObject

/** One socket: a phone's player connection, or a judge's big screen. */
class Conn(val from: String, val send: (Map<String, Any>) -> Unit, val close: () -> Unit = {}) {
    var role: String? = null
    var player = 0 // seat, 0 until assigned
    var device: String? = null
    var client: String? = null // random id per app run
}

private val INPUT_KINDS = setOf("flick", "swing", "clap", "motion", "final")

/** A JSON number that is a real, finite number. Strings and booleans do not count. */
private fun JSONObject.number(key: String): Number? = (opt(key) as? Number)?.takeIf { it.toDouble().isFinite() }
private fun JSONObject.text(key: String): String? = opt(key) as? String

/**
 * Knows who is connected, passes messages to the referee and pushes changes to screens.
 * A port of server/src/clients.ts. Not thread safe: the server calls it from one thread.
 */
class Hub(private val referee: Referee, private val now: () -> Long, private val log: (String) -> Unit = {}) {
    private val lobbies = LinkedHashSet<Conn>()
    private val phones = arrayOfNulls<Conn>(3)
    private var lastLobby = ""
    private val lastPhone = arrayOf("", "", "")

    fun onMessage(conn: Conn, msg: JSONObject, t2: Long) {
        when (msg.text("type")) {
            "ping" -> {
                val id = msg.number("id")
                val t1 = msg.number("t1")
                if (id != null && t1 != null) conn.send(mapOf("type" to "pong", "id" to id, "t1" to t1, "t2" to t2, "t3" to now()))
                return // nothing on any screen changed
            }
            "hello" -> hello(conn, msg)
            "ready" -> if (conn.player > 0) referee.ready(conn.player)
            "command" -> if (conn.role == "lobby") {
                referee.command(msg.text("cmd") ?: "", msg.text("game"), msg.number("deltaMs")?.toInt() ?: 0)
            }
            "syncReport" -> {
                conn.device = (msg.text("device") ?: "phone").take(60)
                val values = listOf("offsetNs", "bestRttNs", "jitterNs", "uncertaintyNs").associateWith { msg.number(it)?.toLong() }
                if (conn.player > 0 && values.values.all { it != null }) {
                    referee.setSync(conn.player, fields("device" to conn.device, "atNs" to now(), *values.toList().toTypedArray()))
                }
            }
            "replay" -> replay(conn, msg)
            "input" -> {
                val kind = msg.text("kind")
                val at = msg.number("serverTimeNs")?.toLong()
                val value = msg.number("value")?.toDouble()
                val ok = conn.player > 0 && kind in INPUT_KINDS && msg.number("phoneTimeNs") != null && at != null &&
                    at >= 0 && at <= t2 + HostConfig.INPUT_FUTURE_LIMIT_MS * MS &&
                    msg.number("round")?.toInt() == referee.roundId && (!msg.has("value") || value != null)
                // Every judged event is logged with the numbers needed to debug it.
                log("input P${conn.player} $kind round ${msg.opt("round")}${if (ok) "" else " (rejected)"}: phone ${msg.opt("phoneTimeNs")}, server ${msg.opt("serverTimeNs")}")
                if (ok) referee.input(conn.player, kind!!, at!!, value)
            }
        }
        flush()
    }

    private fun hello(conn: Conn, msg: JSONObject) {
        if (conn.role != null) return
        if (msg.text("role") == "lobby") {
            conn.role = "lobby"
            lobbies += conn
            lastLobby = "" // everyone gets a fresh copy, harmless
            return
        }
        if (msg.text("role") != "phone") return
        // A phone coming back asks for its old seat. Only its own old socket is replaced:
        // two phones claiming one seat would otherwise kick each other forever.
        var want = msg.number("player")?.toInt()?.takeIf { it in 1..3 }?.minus(1)
        conn.client = msg.text("client")
        if (want != null && phones[want] != null && phones[want]!!.client != conn.client) want = null
        if (want != null) {
            val old = phones[want]
            phones[want] = null
            old?.close?.invoke()
        }
        val slot = want ?: phones.indexOfFirst { it == null }
        if (slot < 0) {
            conn.send(mapOf("type" to "full"))
            return
        }
        conn.role = "phone"
        conn.player = slot + 1
        phones[slot] = conn
        referee.setConnected(conn.player, true)
        lastPhone[slot] = ""
        conn.send(mapOf("type" to "assigned", "player" to conn.player))
        log("Player ${conn.player} joined from ${conn.from}")
    }

    /** Quick Draw motion replay: checked, then passed to the big screens. */
    private fun replay(conn: Conn, msg: JSONObject) {
        val samples = msg.opt("samples") as? JSONArray ?: return
        val events = msg.opt("events") as? JSONArray ?: return
        fun finite(v: Any?) = v is Number && v.toDouble().isFinite()
        if (conn.player == 0 || msg.number("round")?.toInt() != referee.roundId || samples.length() > 3000 || events.length() > 20) return
        val rows = (0 until samples.length()).map { i ->
            val row = samples.opt(i) as? JSONArray ?: return
            if (row.length() != 3 || (0..2).any { !finite(row.opt(it)) }) return
            (0..2).map { row.opt(it) as Number }
        }
        val presses = (0 until events.length()).map { i ->
            val e = events.opt(i) as? JSONObject ?: return
            val kind = e.text("kind")
            val t = e.number("t")
            if ((kind != "flick" && kind != "button") || t == null || (e.has("deg") && e.number("deg") == null)) return
            fields("kind" to kind, "t" to t, "deg" to e.number("deg"))
        }
        val out = fields(
            "type" to "replay", "player" to conn.player, "round" to referee.roundId, "cueMs" to referee.lastCueMs,
            "coneDeg" to HostConfig.CONE_HALF_ANGLE_DEG, "samples" to rows, "events" to presses,
        )
        for (l in lobbies) l.send(out)
    }

    fun onClose(conn: Conn) {
        lobbies -= conn
        if (conn.player > 0 && phones[conn.player - 1] === conn) {
            phones[conn.player - 1] = null
            referee.setConnected(conn.player, false)
            log("Player ${conn.player} left")
        }
        flush()
    }

    /** Sends screens whatever changed since last time. */
    fun flush() {
        val snapshot = referee.snapshot()
        val text = snapshot.toString()
        if (text != lastLobby) {
            lastLobby = text
            val message = mapOf("type" to "state", "snapshot" to snapshot)
            for (l in lobbies) l.send(message)
        }
        for (i in 0..2) {
            val conn = phones[i] ?: continue
            val view = referee.phoneView(i + 1)
            val viewText = view.toString()
            if (viewText != lastPhone[i]) {
                lastPhone[i] = viewText
                conn.send(view)
            }
        }
    }
}
