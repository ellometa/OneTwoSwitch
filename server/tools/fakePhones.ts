// Two pretend phones plus a pretend lobby that play one match against the running server.
//   npm run fake -- quickDraw|samurai|zen
//   npm run fake -- bot      one pretend opponent for a person with a real phone: it only readies and plays
// Each phone has its own clock and syncs it with the real ping-pong math, so the whole timing path runs.
import type { Game, LobbySnapshot, PhoneView, ServerMessage } from "../src/protocol.ts";
import { estimateOffset, type Sample } from "../src/timesync.ts";

const URL = process.env.SERVER ?? "ws://127.0.0.1:8080";
const game = (process.argv[2] ?? "quickDraw") as Game;
const MS = 1e6;
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2; // about -3..3
const FALSE_START_RATE = 0.1;
const BOT = process.argv[2] === "bot";

let snapshot: LobbySnapshot | undefined;
let swingAt: number | undefined; // shared so the defender "reacts" to the attacker (server time)

class FakePhone {
  ws!: WebSocket;
  base = Math.random() * 1e12; // this phone's clock is not the server's
  offset = 0;
  player = 0;
  constructor(public name: string, public reaction: number, public motionRate: number) {
    this.open();
  }
  /** Connects, and reconnects on its own like the real app. */
  open() {
    this.ws = new WebSocket(URL);
    this.ws.onopen = () => {
      this.send({ type: "hello", role: "phone", player: this.player || undefined });
      void this.sync();
    };
    this.ws.onmessage = (e) => this.onMessage(JSON.parse(e.data));
    this.ws.onclose = () => setTimeout(() => this.open(), 500);
  }
  now = () => performance.now() * MS + this.base; // phone time
  send = (m: object) => this.ws.readyState === WebSocket.OPEN && this.ws.send(JSON.stringify(m)); // dropped while reconnecting, like a real phone

  private pending = new Map<number, (m: Extract<ServerMessage, { type: "pong" }>, t4: number) => void>();

  async sync() {
    const samples: Sample[] = [];
    for (let id = 1; id <= 30; id++) {
      const t1 = this.now();
      this.send({ type: "ping", id, t1 });
      await new Promise<void>((done) => this.pending.set(id, (m, t4) => (samples.push({ t1, t2: m.t2, t3: m.t3, t4 }), done())));
      await new Promise((r) => setTimeout(r, 10));
    }
    const e = estimateOffset(samples);
    this.offset = e.offsetNs;
    this.send({ type: "syncReport", device: this.name, ...e });
  }

  /** Runs fn when server time reaches serverNs. */
  at(serverNs: number, fn: () => void) {
    setTimeout(fn, (serverNs - (this.now() + this.offset)) / MS);
  }

  emit(v: PhoneView, kind: string, serverNs: number, value?: number) {
    const phoneTimeNs = serverNs - this.offset;
    this.send({ type: "input", game: v.game, kind, phoneTimeNs, serverTimeNs: serverNs, round: v.roundId, value });
  }

  onMessage(m: ServerMessage) {
    if (m.type === "pong") this.pending.get(m.id)?.(m, this.now());
    else if (m.type === "assigned") this.player = m.player;
    else if (m.type === "phone") this.onView(m);
  }

  private rec?: { round: number; at: number; kind: string; deg: number }; // this round's press, for the replay
  private zenTimer?: ReturnType<typeof setInterval>;

  /** Pretend rows: hanging still, then the barrel swings up to the press angle, then drops back a little. */
  sendReplay() {
    const { round, at, kind, deg } = this.rec!;
    this.rec = undefined;
    const samples: number[][] = [];
    const rise = 260; // ms the swing takes
    let last = -90;
    for (let t = 0; t <= at + 400; t += 10) {
      const k = Math.min(1, Math.max(0, (t - (at - rise)) / rise));
      const eased = k * k * (3 - 2 * k);
      const after = t > at ? Math.min(1, (t - at) / 400) * 20 : 0; // sags after the shot
      const elevation = -90 + (deg + 90) * eased - after + gauss() * 0.4;
      samples.push([t, Math.abs(elevation - last) / 0.01 * (Math.PI / 180), elevation]);
      last = elevation;
    }
    this.send({ type: "replay", round, samples, events: [{ kind, t: at, deg }] });
  }

  onView(v: PhoneView) {
    clearInterval(this.zenTimer); // a new screen cancels the old round's motion stream
    if (v.mode !== "round" && this.rec) this.sendReplay();
    if (v.mode === "ready" && !v.ready) setTimeout(() => this.send({ type: "ready" }), 300);
    if (v.mode !== "round") return;
    const start = v.startNs!;
    if (v.game === "quickDraw") {
      if (BOT) return; // for now the pretend opponent never shoots
      const wait = setInterval(() => {
        if (!snapshot?.cueAtNs) return;
        clearInterval(wait);
        const heard = snapshot.cueAtNs + snapshot.speakerDelayMs * MS;
        const t = Math.random() < FALSE_START_RATE ? heard - 400 * MS : heard + (this.reaction + gauss() * 30) * MS;
        const deg = Math.random() < 0.2 ? (Math.random() < 0.5 ? -1 : 1) * (35 + Math.random() * 25) : gauss() * 7; // 20% miss
        this.rec = { round: v.roundId!, at: (t - start) / MS, kind: Math.random() < 0.5 ? "button" : "flick", deg };
        this.at(t, () => this.emit(v, "flick", t, deg));
      }, 10);
    } else if (v.game === "samurai") {
      if (v.role === "attacker") {
        const t = start + 1500 * MS;
        swingAt = t;
        this.at(t, () => this.emit(v, "swing", t));
      } else if (BOT) {
        // a real person's swing is not announced, so the bot guesses when to clap
        const t = start + (800 + Math.random() * 2000) * MS;
        this.at(t, () => this.emit(v, "clap", t));
      } else {
        const wait = setInterval(() => {
          if (swingAt === undefined) return;
          clearInterval(wait);
          const t = swingAt + (40 + gauss() * 60) * MS;
          this.at(t, () => this.emit(v, "clap", t));
          swingAt = undefined;
        }, 10);
      }
    } else {
      let total = 0;
      const timer = (this.zenTimer = setInterval(() => {
        const t = this.now() + this.offset;
        total += this.motionRate * 0.1 * (1 + gauss() * 0.3);
        if (t >= v.endNs!) {
          clearInterval(timer);
          this.emit(v, "final", t, total);
        } else this.emit(v, "motion", t, total);
      }, 100));
    }
  }
}

const specs: [string, number, number][] = [["Fake A", 220, 0.5], ["Fake B", 270, 0.8], ["Fake C", 245, 0.65]];
const phones = specs.slice(0, BOT ? 1 : Number(process.env.PHONES ?? 2)).map(([n, r, m]) => new FakePhone(n, r, m)); // PHONES=3 for round-robin

// DROP=<seconds>: cut phone A's connection that long after the first round starts
if (process.env.DROP) {
  const timer = setInterval(() => {
    if (snapshot?.phase !== "round") return;
    clearInterval(timer);
    setTimeout(() => {
      console.log("--- cutting Fake A's connection");
      phones[0].ws.close();
    }, Number(process.env.DROP) * 1000);
  }, 50);
}

const lobby = new WebSocket(URL);
let picked = false;
let started = false;
let last = "";
let lastMatch = "";
lobby.onopen = () => lobby.send(JSON.stringify({ type: "hello", role: "lobby" }));
lobby.onmessage = (e) => {
  const m = JSON.parse(e.data) as ServerMessage;
  if (m.type !== "state") return;
  snapshot = m.snapshot;
  const line = `${snapshot.phase.padEnd(9)} [${snapshot.pair.join("v")}] ${snapshot.headline}${snapshot.sub ? `  (${snapshot.sub})` : ""}  [${snapshot.scores.join(" - ")}]`;
  if (snapshot.phase === "round" && snapshot.zen) return; // too chatty
  if (line !== last) console.log(line);
  last = line;
  if (BOT) return; // the person runs the menu
  if (!started) {
    started = true; // start from a clean menu, whatever the last match left behind
    if (snapshot.phase !== "menu") lobby.send(JSON.stringify({ type: "command", cmd: "menu" }));
  }
  if (snapshot.phase === "menu" && !picked) {
    picked = true;
    lobby.send(JSON.stringify({ type: "command", cmd: "pick", game }));
  }
  if (snapshot.phase === "match" && picked) {
    if (snapshot.series.done) {
      console.log("match finished");
      process.exit(0);
    }
    if (snapshot.headline !== lastMatch) { // round-robin: move on to the next pair
      lastMatch = snapshot.headline;
      setTimeout(() => lobby.send(JSON.stringify({ type: "command", cmd: "continue" })), 500);
    }
  }
};
if (!BOT) setTimeout(() => {
  console.log("gave up after 5 minutes");
  process.exit(1);
}, 300_000);
void phones;
