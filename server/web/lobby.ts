// The big screen. It shows what the server says and plays the cue sound. It decides nothing.
// Plain TypeScript with erasable types only: the server strips them before sending.
import type { LobbySnapshot, ReplayEvent, ServerMessage } from "../src/protocol.ts";

const $ = (id: string) => document.getElementById(id)!;
// Inside the phone app the page comes from the app itself and is told where the referee is.
const query = new URLSearchParams(location.search);
const inApp = query.get("server");
const needed = inApp ? 3 : 2; // on phones, two play and the third is this screen
const ws = new WebSocket(`ws://${inApp ?? location.host}`);
const send = (m: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m)); // nothing to say to a closed socket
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

// ---- 3D backdrop and kinetic type. Decoration only: if it fails to load, the plain lobby still works ----
let stage: { set(game: string | null, state: object): void } | undefined;
let type: { say(text: string, o: { kind: string; color?: string }): void; clear(): void } | undefined;
const said: Record<string, string> = {};
let resultAt = 0;
let lastGame = "quickDraw";

const load = (path: string) => import(path); // a variable path: these are served files, not TypeScript modules
load("/stage/stage.js")
  .then((m) => (stage = m.createStage($("stage"))))
  .catch((e) => console.warn("3D stage off:", e));
load("/stage/type.js")
  .then((m) => {
    type = m.createType?.(document.body);
    if (type) document.documentElement.classList.add("typed");
  })
  .catch((e) => console.warn("kinetic type off:", e));

/** Show a piece of text once, when it changes. */
function say(kind: string, text: string, color?: string) {
  if (said[kind] === text) return;
  said[kind] = text;
  type?.say(text, { kind, color }); // empty text removes it
}

/** Called often: turns the server's snapshot into what the scene and the type show. */
function decorate() {
  if (!snap) return;
  const s = snap;
  const now = nowNs() + offsetNs;
  if (s.phase !== "result" && s.phase !== "match") resultAt = 0;
  else resultAt ||= performance.now();
  const age = resultAt ? (performance.now() - resultAt) / 1000 : 0;
  const named = Number(/Player (\d)/.exec(s.headline)?.[1] ?? 0);
  const winnerSide = resultAt && named ? s.pair.indexOf(named as 1) + 1 : 0;
  const sideColor = (side: number) => css(`--p${s.pair[side]}`);
  const count = s.countdownEndNs === undefined ? null : (s.countdownEndNs - now) / 1e9;
  const cueAge = s.phase === "round" && s.cueAtNs !== undefined && now >= s.cueAtNs ? (now - s.cueAtNs) / 1e9 : null;

  const aim: (number | null)[] = [null, null];
  const shot: ({ age: number; hit: boolean } | null)[] = [null, null];
  if (replayStart !== undefined) {
    for (const i of [0, 1]) {
      const mine = replays.find((r) => r.player === s.pair[i]);
      if (!mine) continue;
      aim[i] = rowAt(mine.samples, replayTime)[2];
      const fired = mine.events.find((e) => replayTime >= e.t && replayTime - e.t < 900);
      if (fired) shot[i] = { age: (replayTime - fired.t) / 1000, hit: fired.deg === undefined || inCone(fired.deg, mine.coneDeg) };
    }
  }
  let attacker = s.attacker ? s.pair.indexOf(s.attacker) + 1 : 0;
  const points = /scores (\d+)/.exec(s.headline)?.[1];
  if (s.game === "samurai" && resultAt && points !== undefined && winnerSide) {
    attacker = 3 - winnerSide; // the one who scored was defending
    if (age < 1.5) shot[winnerSide - 1] = { age, hit: Number(points) > 0 };
  }

  lastGame = s.game ?? lastGame;
  stage?.set(lastGame, {
    phase: s.phase,
    colors: [sideColor(0), sideColor(1)],
    winnerSide,
    countdown: count,
    cueAge,
    aim,
    shot,
    calm: [0, 1].map((i) => (s.zen ? Math.max(0, 1 - s.zen.live[i] / s.zen.calmScale) : 1)),
    attacker,
  });

  const verdict = (s.phase === "result" || s.phase === "match") && named > 0;
  // the judge phone is too short for big type over the menu cards
  say(verdict ? "verdict" : "title", inApp && s.phase === "menu" ? "" : s.headline, verdict ? css(`--p${named}`) : undefined);
  say(verdict ? "title" : "verdict", ""); // never both at once
  $("sub").hidden = replayStart !== undefined; // the replay needs that space
  say("count", count === null || count <= 0 ? "" : String(Math.ceil(count)));
  say("cue", cueAge === null ? "" : s.game === "samurai" ? "SWING!" : "DRAW!");
}
setInterval(decorate, 33);

// ---- screen ----
let lastCue: number | undefined;

function render(s: LobbySnapshot) {
  if (s.cueAtNs !== undefined && s.cueAtNs !== lastCue) cueAt(s.cueAtNs);
  lastCue = s.cueAtNs;
  document.body.className = [
    s.phase,
    s.zen ? "zen" : "",
    s.phase === "match" ? `win${/Player (\d)/.exec(s.headline)?.[1] ?? ""}` : "",
    document.body.classList.contains("flash") ? "flash" : "",
  ].join(" ");
  $("title").textContent = s.game ? `${s.title}${s.phase === "menu" ? "" : s.scoreUnit === "wins" ? " · best of 3" : ""}` : s.title;
  $("headline").textContent = s.headline;
  $("sub").textContent = s.sub;
  for (const i of [0, 1]) {
    const n = i + 1; // left or right side of the screen
    const seat = s.pair[i]; // which phone is playing there
    const p = s.players[seat - 1];
    $(`p${n}`).style.setProperty("--c", `var(--p${seat})`);
    $(`name${n}`).textContent = `Player ${seat}`;
    $(`score${n}`).textContent = s.game ? String(s.scores[i]) : "";
    $(`chip${n}`).textContent = !p.connected ? "not connected" : p.ready ? "READY ✓" : s.phase === "ready" ? "not ready" : "";
    $(`chip${n}`).className = "chip" + (p.connected && p.ready ? " ok" : "");
    const calm = s.zen ? Math.max(0, 1 - s.zen.live[i] / s.zen.calmScale) : 1;
    ($(`meter${n}`).firstElementChild as HTMLElement).style.width = `${calm * 100}%`;
  }
  $("watch").textContent = s.watching.length ? `Watching: ${s.watching.map((w) => `Player ${w}`).join(", ")}` : "";
  $("series").textContent = s.series.total > 1 && s.game ? `Round-robin: match ${Math.min(s.series.index + 1, s.series.total)} of ${s.series.total}` : "";
  $("warn").textContent = s.warnings.join("   ");
  if (s.phase !== "result") stopReplay();
  for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-phases]")) b.hidden = !b.dataset.phases!.split(" ").includes(s.phase);
  renderGuide(s);
  renderDiag(s);
}

/** The menu, and one line that always says what happens next and who has to do it. */
function renderGuide(s: LobbySnapshot) {
  $("menu").hidden = s.phase !== "menu";
  const ready = s.players.filter((p) => p.connected && p.sync).length;
  $("roster").innerHTML = s.players
    .map((p, i) => {
      const state = !p.connected ? (i >= needed ? "optional" : "not connected") : p.sync ? "ready to play" : "syncing…";
      return `<li class="${p.connected && p.sync ? "ok" : ""}" style="--c: var(--p${i + 1})">Player ${i + 1}<small>${state}</small></li>`;
    })
    .join("");
  for (const card of document.querySelectorAll<HTMLButtonElement>(".card")) card.disabled = ready < needed;
  $("rule").textContent = s.rule;
  const waiting = s.pair.filter((seat) => !s.players[seat - 1].ready).map((seat) => `Player ${seat}`);
  const last = s.series.total === 1 || s.series.done;
  $("next").textContent = {
    menu: ready < needed ? `Waiting for ${needed === 2 ? "two" : "three"} phones: open Switch-Lite on each` : inApp ? "Tap a game" : "Pick a game: click a card or press 1, 2 or 3",
    ready: waiting.length ? `Waiting for ${waiting.join(" and ")} to tap Ready` : "Starting…",
    countdown: "",
    round: "",
    result: inApp ? "Carries on by itself. Skip to go on now." : "Carries on by itself. Space skips ahead.",
    match: inApp ? (last ? "Tap Choose a game" : "Tap Next match for the next pair") : last ? "Press Space to choose the next game" : "Press Space for the next match",
  }[s.phase];
  $("continue").firstChild!.textContent = s.phase === "result" ? "Skip " : last ? "Choose a game " : "Next match ";
  $("delay").textContent = `Speaker delay ${s.speakerDelayMs} ms`;
}

function renderDiag(s: LobbySnapshot) {
  if ($("diag").hidden) return;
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
const showJoin = (ip: string) => ($("join").textContent = ip ? `On each phone, enter ${ip} and tap Connect` : "");
if (inApp) showJoin(query.get("join") ?? "");
else void fetch("/address").then((r) => r.text()).then(showJoin);
if (inApp) {
  document.documentElement.classList.add("phone");
  unlock(); // the app allows sound without a tap
}

ws.onopen = () => {
  send({ type: "hello", role: "lobby" });
  burst(20);
  setInterval(() => {
    if (snap?.phase !== "round") burst(10);
  }, 5000);
};
ws.onclose = () => {
  $("next").textContent = "Server disconnected. Reconnecting…"; // the headline is drawn by the type layer, so say it here
  setTimeout(() => location.reload(), 1000);
};
ws.onmessage = (e) => {
  const m = JSON.parse(e.data) as ServerMessage;
  if (m.type === "pong") onPong(m);
  else if (m.type === "replay") onReplay(m);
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
function press(key: string) {
  if (key === "d") {
    $("diag").hidden = !$("diag").hidden;
    if (snap) renderDiag(snap);
    return true;
  }
  const cmd = KEYS[key];
  if (cmd) send({ type: "command", ...cmd });
  return !!cmd;
}
addEventListener("keydown", (e) => {
  unlock();
  if (e.metaKey || e.ctrlKey || e.altKey) return; // leave browser shortcuts alone
  if (press(e.key.length === 1 ? e.key.toLowerCase() : e.key)) e.preventDefault();
});
addEventListener("click", unlock);
// The same commands as the keys, for when the keyboard does not reach the page.
for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-key]")) {
  b.addEventListener("click", () => {
    press(b.dataset.key!);
    b.blur(); // so Space does not click this button again
  });
}

// ---- motion replay: each phone drawn as a pendulum. It hangs down at rest and swings up to aim, with the hit zone shaded ----
type Replay = { player: number; round: number; cueMs: number | null; coneDeg: number; samples: number[][]; events: ReplayEvent[] };
let replays: Replay[] = [];
let replayStart: number | undefined;
let replayTimer = 0;
let replayFrame = 0;
let replayTime = 0; // where the replay playhead is, ms from the round start
let window0 = 0;
let window1 = 0;
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Row nearest before t: [t, spin rad/s, barrel degrees above level]. */
function rowAt(rows: number[][], t: number): number[] {
  let best = rows[0] ?? [t, 0, -90];
  for (const r of rows) {
    if (r[0] > t) break;
    best = r;
  }
  return best;
}

function onReplay(m: Replay & { type: string }) {
  if (replays.length && replays[0].round !== m.round) replays = [];
  replays = replays.filter((r) => r.player !== m.player).concat(m);
  clearTimeout(replayTimer);
  replayTimer = window.setTimeout(startReplay, replays.length >= 2 ? 100 : 1200); // wait a moment for the other phone
}

const seatOf = (side: number) => snap?.pair[side - 1] ?? side; // which phone plays on the left (1) or right (2)
const inCone = (deg: number, cone: number) => Math.abs(deg) <= cone;

function startReplay() {
  if (snap?.phase !== "result" || !replays.length) return;
  const cue = replays[0].cueMs;
  const times = replays.flatMap((r) => r.events.map((e) => e.t));
  const first = Math.min(...times, cue ?? Infinity);
  const last = Math.max(...times, cue === null ? -Infinity : cue + 1000);
  window0 = Math.max(0, first - 700);
  window1 = Math.min(window0 + 4500, Math.max(last + 600, window0 + 1500));
  for (const n of [1, 2]) {
    $(`view${n}`).hidden = false;
    const mine = replays.find((r) => r.player === seatOf(n));
    $(`info${n}`).textContent = mine?.events.length
      ? mine.events
          .map((e) => {
            const when = cue === null ? "" : ` ${e.t - cue >= 0 ? "+" : ""}${(e.t - cue).toFixed(0)} ms`;
            const aim = e.deg === undefined ? "" : inCone(e.deg, mine.coneDeg) ? `, HIT ${Math.abs(e.deg).toFixed(0)}° from level` : `, MISS ${Math.abs(e.deg).toFixed(0)}° from level`;
            return `${e.kind}${when}${aim}`;
          })
          .join(" | ")
      : "no shot";
  }
  $("timeline").hidden = false;
  replayStart = performance.now();
  cancelAnimationFrame(replayFrame);
  replayFrame = requestAnimationFrame(drawReplay);
}

function stopReplay() {
  clearTimeout(replayTimer);
  cancelAnimationFrame(replayFrame);
  replayStart = undefined;
  if (replays.length === 0) return;
  for (const n of [1, 2]) {
    $(`view${n}`).hidden = true;
    $(`info${n}`).textContent = "";
  }
  $("timeline").hidden = true;
  if (snap?.phase === "round" || snap?.phase === "menu") replays = [];
}

function drawReplay() {
  if (replayStart === undefined) return;
  const span = window1 - window0;
  const cycle = span * 3 + 800; // once at full speed, once at half speed, then a short rest
  const e = (performance.now() - replayStart) % cycle;
  const half = e >= span; // second pass
  const t = (replayTime = window0 + Math.min(span, half ? (e - span) / 0.5 : e));
  const label = half ? ((e - span) / 0.5 > span ? "" : "HALF SPEED") : "FULL SPEED";
  for (const n of [1, 2]) drawPhone(n, t, label);
  drawTimeline(t, label);
  replayFrame = requestAnimationFrame(drawReplay);
}

function drawPhone(n: number, t: number, label: string) {
  const cv = $(`view${n}`) as HTMLCanvasElement;
  const g = cv.getContext("2d")!;
  const color = css(`--p${seatOf(n)}`);
  const mine = replays.find((r) => r.player === seatOf(n));
  g.clearRect(0, 0, cv.width, cv.height);
  if (!mine) return;
  const dir = n === 1 ? 1 : -1; // the players face each other: P1 aims right, P2 aims left
  const [px, py, len] = [cv.width / 2 - dir * 40, 70, 150]; // hand position and barrel length
  const tip = (deg: number) => [px + dir * Math.cos((deg * Math.PI) / 180) * len, py - Math.sin((deg * Math.PI) / 180) * len];
  const now = rowAt(mine.samples, t);
  // hit zone: a wedge of +-cone degrees around level
  g.fillStyle = "rgba(34,197,94,0.18)";
  g.beginPath();
  g.moveTo(px, py);
  for (let d = -mine.coneDeg; d <= mine.coneDeg; d += 2.5) g.lineTo(tip(d)[0], tip(d)[1]);
  g.closePath();
  g.fill();
  g.strokeStyle = "rgba(34,197,94,0.7)";
  g.lineWidth = 2;
  for (const d of [-mine.coneDeg, mine.coneDeg]) {
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(tip(d)[0], tip(d)[1]);
    g.stroke();
  }
  g.setLineDash([4, 6]); // straight down: where it rests
  g.strokeStyle = "#3a3f4b";
  g.beginPath();
  g.moveTo(px, py);
  g.lineTo(px, py + len);
  g.stroke();
  g.setLineDash([]);
  g.lineCap = "round";
  for (let ago = 300; ago > 0; ago -= 30) { // fading trail
    const [tx, ty] = tip(rowAt(mine.samples, t - ago)[2]);
    g.strokeStyle = color;
    g.globalAlpha = 0.3 * (1 - ago / 320);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(tx, ty);
    g.stroke();
  }
  g.globalAlpha = 1;
  const [tx, ty] = tip(now[2]);
  g.strokeStyle = color;
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(px, py);
  g.lineTo(tx, ty);
  g.stroke();
  g.fillStyle = css("--text");
  g.beginPath();
  g.arc(px, py, 7, 0, Math.PI * 2);
  g.fill();
  g.textAlign = "center";
  g.font = "bold 22px system-ui";
  for (const ev of mine.events) { // ring and verdict at the moment of the press
    const since = t - ev.t;
    if (since < 0 || since > 900) continue;
    const ok = ev.deg === undefined || inCone(ev.deg, mine.coneDeg);
    const c = ok ? css("--good") : css("--warn");
    const [ex, ey] = ev.deg === undefined ? [tx, ty] : tip(ev.deg);
    g.strokeStyle = c;
    g.fillStyle = c;
    g.globalAlpha = Math.max(0, 1 - since / 900);
    g.lineWidth = 4;
    g.beginPath();
    g.arc(ex, ey, 14 + since / 14, 0, Math.PI * 2);
    g.stroke();
    g.fillText(`${ev.kind === "button" ? "BUTTON" : "FLICK"}: ${ok ? "HIT" : "MISS"}`, cv.width / 2, cv.height - 52);
    g.globalAlpha = 1;
  }
  g.font = "16px system-ui";
  g.fillStyle = css("--muted");
  g.textAlign = "left";
  g.fillText(`${now[2].toFixed(0)}° from level   spin ${now[1].toFixed(1)} rad/s`, 8, cv.height - 28);
  g.fillText(label, 8, cv.height - 8);
}

function drawTimeline(t: number, label: string) {
  const cv = $("timeline") as HTMLCanvasElement;
  const g = cv.getContext("2d")!;
  g.clearRect(0, 0, cv.width, cv.height);
  const [left, right, top, bottom] = [30, cv.width - 20, 30, cv.height - 50];
  const x = (ms: number) => left + ((ms - window0) / (window1 - window0)) * (right - left);
  const y = (deg: number) => bottom - ((deg + 90) / 180) * (bottom - top); // -90 hanging, 0 level, +90 straight up
  const cone = replays[0]?.coneDeg ?? 22.5;
  g.fillStyle = "rgba(34,197,94,0.18)"; // the hit zone as a band
  g.fillRect(left, y(cone), right - left, y(-cone) - y(cone));
  g.font = "16px system-ui";
  g.fillStyle = css("--muted");
  g.textAlign = "left";
  g.fillText("level", left + 4, y(0) - 4);
  g.fillText("hanging", left + 4, bottom - 4);
  g.textAlign = "center";
  const cue = replays[0]?.cueMs;
  if (cue !== null && cue !== undefined) {
    g.strokeStyle = "#ffffff";
    g.setLineDash([6, 6]);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x(cue), top);
    g.lineTo(x(cue), bottom);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#ffffff";
    g.font = "18px system-ui";
    g.fillText("BEEP", x(cue), top - 8);
  }
  g.font = "18px system-ui";
  for (const n of [1, 2]) {
    const r = replays.find((q) => q.player === seatOf(n));
    if (!r) continue;
    g.strokeStyle = css(`--p${seatOf(n)}`);
    g.fillStyle = css(`--p${seatOf(n)}`);
    g.lineWidth = 3;
    g.beginPath();
    let started = false;
    for (const row of r.samples) {
      if (row[0] < window0 || row[0] > window1) continue;
      if (started) g.lineTo(x(row[0]), y(row[2]));
      else g.moveTo(x(row[0]), y(row[2]));
      started = true;
    }
    g.stroke();
    for (const ev of r.events) {
      g.lineWidth = ev.kind === "button" ? 5 : 2;
      g.beginPath();
      g.moveTo(x(ev.t), top + 10);
      g.lineTo(x(ev.t), bottom);
      g.stroke();
      g.fillText(ev.kind, x(ev.t), bottom + 20 + (n - 1) * 20);
    }
  }
  g.strokeStyle = css("--muted"); // playhead
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x(t), top);
  g.lineTo(x(t), bottom);
  g.stroke();
  g.fillStyle = css("--muted");
  g.textAlign = "right";
  g.fillText(`barrel angle over time   ${label}`, right, 18);
}
