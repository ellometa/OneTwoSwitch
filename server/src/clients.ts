import { CONE_HALF_ANGLE_DEG } from "./games/config.ts";
import type { Seat } from "./games/types.ts";
import type { ClientMessage, ServerMessage, SyncInfo } from "./protocol.ts";
import type { Referee } from "./referee.ts";
import { pong, serverNowNs } from "./timesync.ts";

export interface Conn {
  from: string;
  send(m: ServerMessage): void;
  role?: "phone" | "lobby";
  player?: Seat;
  device?: string;
  client?: string; // random id per app run
  close?(): void; // drops the socket
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const ms = (ns: number) => (ns / 1e6).toFixed(2);
const INPUT_KINDS = new Set(["flick", "swing", "clap", "motion", "final"]);

/** Knows who is connected, passes messages to the referee and pushes changes to screens. */
export class Hub {
  private lobbies = new Set<Conn>();
  private phones: (Conn | undefined)[] = [undefined, undefined, undefined]; // by seat
  private lastLobby = "";
  private lastPhone = ["", "", ""];
  private lastSync: (SyncInfo | undefined)[] = [];

  constructor(private referee: Referee, private log: (line: string) => void = console.log) {}

  onMessage(conn: Conn, msg: ClientMessage, t2: number) {
    const who = () => conn.device ?? conn.from;
    switch (msg.type) {
      case "ping":
        if (isNum(msg.id) && isNum(msg.t1)) conn.send(pong(msg, t2));
        break;
      case "hello":
        if (conn.role) break;
        if (msg.role === "lobby") {
          conn.role = "lobby";
          this.lobbies.add(conn);
          this.lastLobby = ""; // everyone gets a fresh copy, harmless
        } else if (msg.role === "phone") {
          // A phone coming back asks for its old seat. The old socket may not have timed out yet: replace it.
          // Only its own old socket: two phones claiming one seat would otherwise kick each other forever.
          let want = msg.player === 1 || msg.player === 2 || msg.player === 3 ? msg.player - 1 : undefined;
          conn.client = typeof msg.client === "string" ? msg.client : undefined;
          if (want !== undefined && this.phones[want] && this.phones[want]!.client !== conn.client) want = undefined;
          if (want !== undefined) {
            const old = this.phones[want];
            this.phones[want] = undefined;
            old?.close?.();
          }
          const free = this.phones.findIndex((p) => !p);
          const slot = want ?? (free < 0 ? undefined : free);
          if (slot === undefined) {
            conn.send({ type: "full" });
            this.log(`rejected ${conn.from}: all seats taken`);
            break;
          }
          conn.role = "phone";
          conn.player = (slot + 1) as Seat;
          this.phones[slot] = conn;
          this.referee.setConnected(conn.player, true);
          this.lastPhone[slot] = "";
          conn.send({ type: "assigned", player: conn.player });
          this.log(`Player ${conn.player} ${want === undefined ? "joined" : "is back"} from ${conn.from}`);
        }
        break;
      case "ready":
        if (conn.player) this.referee.ready(conn.player);
        break;
      case "command":
        if (conn.role === "lobby") this.referee.command(msg);
        break;
      case "syncReport":
        conn.device = String(msg.device).slice(0, 60);
        if (conn.player && [msg.offsetNs, msg.bestRttNs, msg.jitterNs, msg.uncertaintyNs].every(isNum)) {
          const info = { ...msg, device: conn.device, atNs: serverNowNs() };
          this.lastSync[conn.player - 1] = info;
          this.referee.setSync(conn.player, info);
        }
        this.log(
          `sync ${who()}: offset ${ms(msg.offsetNs)} ms, best rtt ${ms(msg.bestRttNs)} ms, ` +
            `jitter ${ms(msg.jitterNs)} ms, uncertainty ${ms(msg.uncertaintyNs)} ms`,
        );
        break;
      case "acted":
        this.log(`acted ${who()}: ${ms(msg.actedNs - msg.atNs)} ms after the scheduled time`);
        break;
      case "sensorCheck":
        this.log(`sensors ${who()}: event age ${ms(msg.deltaNs)} ms, ${msg.rateHz.toFixed(0)} Hz`);
        break;
      case "replay": {
        const good = (a: unknown, n: number, max: number) => Array.isArray(a) && a.length <= max && a.every((r) => Array.isArray(r) && r.length === n && r.every(isNum));
        const events = Array.isArray(msg.events) ? msg.events : [];
        const ok = conn.player && msg.round === this.referee.roundId() && good(msg.samples, 3, 3000) && events.length <= 20 &&
          events.every((e) => (e.kind === "flick" || e.kind === "button") && isNum(e.t) && (e.deg === undefined || isNum(e.deg)));
        this.log(`replay P${conn.player ?? "?"} round ${msg.round}: ${Array.isArray(msg.samples) ? msg.samples.length : "?"} samples, ${events.length} events${ok ? "" : " (rejected)"}`);
        if (ok) {
          const out = { type: "replay", player: conn.player!, round: msg.round, cueMs: this.referee.lastCueMs(), coneDeg: CONE_HALF_ANGLE_DEG, samples: msg.samples, events } as const;
          for (const l of this.lobbies) l.send(out);
        }
        break;
      }
      case "input": {
        const sync = conn.player ? this.lastSync[conn.player - 1] : undefined;
        const ok = conn.player && INPUT_KINDS.has(msg.kind) && isNum(msg.phoneTimeNs) && isNum(msg.serverTimeNs) &&
          msg.round === this.referee.roundId() && (msg.value === undefined || isNum(msg.value));
        // Every judged event is logged with the numbers needed to debug it.
        this.log(
          `input P${conn.player ?? "?"} ${msg.game} ${msg.kind} round ${msg.round}${ok ? "" : " (rejected)"}: phone ${msg.phoneTimeNs}, ` +
            `server ${msg.serverTimeNs}, offset ${sync?.offsetNs}, uncertainty ${sync?.uncertaintyNs}, ` +
            `arrived ${ms(t2 - msg.serverTimeNs)} ms later`,
        );
        if (ok) this.referee.input(conn.player!, { kind: msg.kind, timeNs: msg.serverTimeNs, value: msg.value });
        break;
      }
    }
    this.flush();
  }

  onClose(conn: Conn) {
    this.lobbies.delete(conn);
    if (conn.player && this.phones[conn.player - 1] === conn) {
      this.phones[conn.player - 1] = undefined;
      this.lastSync[conn.player - 1] = undefined;
      this.referee.setConnected(conn.player, false);
      this.log(`Player ${conn.player} left`);
    }
    this.flush();
  }

  /** Step 2 test: every phone flashes at the same server time. */
  scheduleFlash(atNs: number) {
    for (const p of this.phones) p?.send({ type: "scheduled", action: "flash", atNs });
    return this.phones.filter(Boolean).length;
  }

  /** Sends screens whatever changed since last time. */
  flush() {
    const snapshot = JSON.stringify(this.referee.snapshot());
    if (snapshot !== this.lastLobby) {
      this.lastLobby = snapshot;
      const message = { type: "state", snapshot: JSON.parse(snapshot) } as const;
      for (const l of this.lobbies) l.send(message);
    }
    for (const p of [1, 2, 3] as const) {
      const conn = this.phones[p - 1];
      if (!conn) continue;
      const view = this.referee.phoneView(p);
      const text = JSON.stringify(view);
      if (text !== this.lastPhone[p - 1]) {
        this.lastPhone[p - 1] = text;
        conn.send(view);
      }
    }
  }
}
