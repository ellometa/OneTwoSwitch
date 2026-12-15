// The big screen. It shows what the server says and plays the cue sound. It decides nothing.
// Plain TypeScript with erasable types only: the server strips them before sending.
import type { LobbySnapshot, ServerMessage } from "../src/protocol.ts";

const $ = (id: string) => document.getElementById(id)!;
const ws = new WebSocket(`ws://${location.host}`);
const send = (m: object) => ws.send(JSON.stringify(m));
const nowNs = () => performance.now() * 1e6;

let snap: LobbySnapshot | undefined;

// ---- clock: how far this page's clock is from server time ----
let offsetNs = 0; // server = page + offset
let synced = false;
let bestRtt = Infinity;
let burstOffset = 0;
let nextId = 0;
const sent = new Map<number, number>();

function ping() {
  const id = ++nextId;
  sent.set(id, nowNs());
  send({ type: "ping", id, t1: sent.get(id) });
}

function burst(n: number) {
  bestRtt = Infinity;
  for (let i = 0; i < n; i++) setTimeout(ping, i * 30);
  setTimeout(() => {
    if (bestRtt < Infinity) {
      offsetNs = burstOffset;
      synced = true;
    }
  }, n * 30 + 300);
}

function onPong(m: { id: number; t2: number; t3: number }) {
  const t1 = sent.get(m.id);
  const t4 = nowNs();
  if (t1 === undefined) return;
  sent.delete(m.id);
  const rtt = t4 - t1 - (m.t3 - m.t2);
  if (rtt < bestRtt) {
    bestRtt = rtt;
    burstOffset = (m.t2 - t1 + (m.t3 - t4)) / 2;
  }
}

// ---- sound ----
let audio: AudioContext | undefined;
function unlock() {
  audio ??= new AudioContext({ latencyHint: "interactive" });
  void audio.resume();
  $("sound").classList.add("on");
}

/** Beep at a server time, using the audio clock for the exact start. */
function cueAt(serverNs: number) {
  const targetMs = (serverNs - offsetNs) / 1e6; // on performance.now()
  if (audio) {
    const t = audio.getOutputTimestamp();
    const when = Math.max(audio.currentTime, (t.contextTime ?? audio.currentTime) + (targetMs - (t.performanceTime ?? performance.now())) / 1000);
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 1000;
    gain.gain.setValueAtTime(0, when - 0.001);
    gain.gain.setValueAtTime(1, when); // instant start, so the onset is easy to time
    gain.gain.setValueAtTime(0, when + 0.25);
    osc.connect(gain).connect(audio.destination);
    osc.start(when);
    osc.stop(when + 0.3);
  }
  setTimeout(() => {
    document.body.classList.add("flash");
    setTimeout(() => document.body.classList.remove("flash"), 200);
  }, Math.max(0, targetMs - performance.now()));
}

// ---- screen ----
let lastCue: number | undefined;

function render(s: LobbySnapshot) {
  if (s.cueAtNs !== undefined && s.cueAtNs !== lastCue) cueAt(s.cueAtNs);
  lastCue = s.cueAtNs;
  document.body.className = [
    s.zen ? "zen" : "",
    s.phase === "match" ? `win${s.headline.includes("Player 1") ? 1 : 2}` : "",
    document.body.classList.contains("flash") ? "flash" : "",
  ].join(" ");
  $("title").textContent = s.game ? `${s.title}${s.phase === "menu" ? "" : s.scoreUnit === "wins" ? " · best of 3" : ""}` : s.title;
  $("headline").textContent = s.headline;
  $("sub").textContent = s.sub;
  for (const i of [0, 1]) {
    const n = i + 1;
    const p = s.players[i];
    $(`score${n}`).textContent = s.game ? String(s.scores[i]) : "";
    $(`chip${n}`).textContent = !p.connected ? "not connected" : p.ready ? "READY" : "connected";
    $(`chip${n}`).className = "chip" + (p.connected && p.ready ? " ok" : "");
    const calm = s.zen ? Math.max(0, 1 - s.zen.live[i] / s.zen.calmScale) : 1;
    ($(`meter${n}`).firstElementChild as HTMLElement).style.width = `${calm * 100}%`;
  }
  $("warn").textContent = s.warnings.join("   ");
  renderDiag(s);
}

function renderDiag(s: LobbySnapshot) {
  const serverNow = nowNs() + offsetNs;
  const lines = [
    "DIAGNOSTICS (D to close)",
    `lobby clock: ${synced ? `synced, best rtt ${(bestRtt / 1e6).toFixed(2)} ms` : "not synced"}`,
    `speaker delay: ${s.speakerDelayMs} ms (- and = to change)`,
    "",
  ];
  s.players.forEach((p, i) => {
    const y = p.sync;
    lines.push(
      y
        ? `P${i + 1} ${y.device}: offset ${(y.offsetNs / 1e6).toFixed(1)} ms, rtt ${(y.bestRttNs / 1e6).toFixed(1)} ms, ` +
            `jitter ${(y.jitterNs / 1e6).toFixed(1)} ms, ±${(y.uncertaintyNs / 1e6).toFixed(1)} ms, last sync ${((serverNow - y.atNs) / 1e9).toFixed(0)} s ago`
        : `P${i + 1}: ${p.connected ? "no sync yet" : "not connected"}`,
    );
  });
  $("diag").textContent = lines.join("\n");
}

// ---- wiring ----
ws.onopen = () => {
  send({ type: "hello", role: "lobby" });
  burst(20);
  setInterval(() => {
    if (snap?.phase !== "round") burst(10);
  }, 5000);
};
ws.onclose = () => {
  $("headline").textContent = "Server disconnected. Reconnecting…";
  setTimeout(() => location.reload(), 1000);
};
ws.onmessage = (e) => {
  const m = JSON.parse(e.data) as ServerMessage;
  if (m.type === "pong") onPong(m);
  else if (m.type === "state") {
    snap = m.snapshot;
    render(snap);
  }
};
setInterval(() => {
  if (snap) {
    renderDiag(snap);
    // Countdown number, from the server's end time on this page's clock.
    const end = snap.countdownEndNs;
    $("count").textContent = end === undefined ? "" : String(Math.max(1, Math.ceil((end - nowNs() - offsetNs) / 1e9)));
  }
}, 100);

const KEYS: Record<string, object> = {
  "1": { cmd: "pick", game: "quickDraw" },
  "2": { cmd: "pick", game: "samurai" },
  "3": { cmd: "pick", game: "zen" },
  " ": { cmd: "continue" },
  r: { cmd: "restart" },
  Escape: { cmd: "menu" },
  "-": { cmd: "speaker", deltaMs: -5 },
  "=": { cmd: "speaker", deltaMs: 5 },
};
addEventListener("keydown", (e) => {
  unlock();
  if (e.key.toLowerCase() === "d") $("diag").hidden = !$("diag").hidden;
  const cmd = KEYS[e.key.toLowerCase() === "r" ? "r" : e.key];
  if (cmd) {
    e.preventDefault();
    send({ type: "command", ...cmd });
  }
});
addEventListener("click", unlock);
