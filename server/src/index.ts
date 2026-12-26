import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { networkInterfaces } from "node:os";
import { parseArgs } from "node:util";
import { WebSocketServer, type WebSocket } from "ws"; // ws turns TCP_NODELAY on for every socket
import { FLASH_LEAD_MS, HEARTBEAT_MS, HEARTBEAT_SILENCE_MS, PORT } from "./games/config.ts";
import type { ClientMessage } from "./protocol.ts";
import { serverNowNs } from "./timesync.ts";
import { delayedQueue } from "./fakeDelay.ts";
import { saveTrace } from "./trace.ts";
import { Hub, type Conn } from "./clients.ts";
import { Referee } from "./referee.ts";

const { values } = parseArgs({ options: { "fake-delay": { type: "string", default: "0" } } });
const fakeDelayMs = Number(values["fake-delay"]);
if (!Number.isFinite(fakeDelayMs) || fakeDelayMs < 0) throw new Error("--fake-delay needs a number of ms");

// The speaker delay is calibrated once and reused.
const calibration = new URL("../data/calibration.json", import.meta.url);
let savedDelay = 0;
try {
  if (existsSync(calibration)) savedDelay = Number(JSON.parse(readFileSync(calibration, "utf8")).speakerDelayMs);
} catch (err) {
  console.warn(`ignoring a damaged calibration file: ${(err as Error).message}`);
}

const referee = new Referee(
  {
    now: serverNowNs,
    random: Math.random,
    log: (line) => console.log(line),
    onSpeakerChange: (ms) => {
      try {
        writeFileSync(calibration, JSON.stringify({ speakerDelayMs: ms }));
      } catch (err) {
        console.warn(`could not save speaker delay: ${(err as Error).message}`);
      }
    },
  },
  Number.isFinite(savedDelay) ? savedDelay : 0,
);
const hub = new Hub(referee);

const lanIps = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i!.address);

/** What to type on a phone: home-network addresses if there are any, so VPN ones do not confuse. */
const phoneIps = () => {
  const all = lanIps();
  const home = all.filter((ip) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(ip));
  return home.length ? home : all;
};

// Fixed list of pages: nothing from the URL ever reaches the file system.
const web = (name: string) => new URL(`../web/${name}`, import.meta.url);
const apk = new URL("../../android/app/build/outputs/apk/release/app-release.apk", import.meta.url);
const version = new URL("../../android/app/build/outputs/apk/release/version.txt", import.meta.url);
const js = (url: URL) => (): [string, Buffer] => ["text/javascript", readFileSync(url)];
const three = new URL("../node_modules/three/", import.meta.url);
const pages: Record<string, () => [type: string, body: Buffer | string] | undefined> = {
  "/": () => ["text/html; charset=utf-8", readFileSync(web("index.html"))],
  "/lobby": () => ["text/html; charset=utf-8", readFileSync(web("lobby.html"))],
  "/lobby.css": () => ["text/css", readFileSync(web("lobby.css"))],
  "/lobby.js": () => ["text/javascript", stripTypeScriptTypes(readFileSync(web("lobby.ts"), "utf8"))],
  "/stage": () => ["text/html; charset=utf-8", readFileSync(web("stage.html"))],
  ...Object.fromEntries(["kit", "stage", "type", "quickDraw", "samurai", "zen"].map((n) => [`/stage/${n}.js`, js(web(`stage/${n}.js`))])),
  "/vendor/three.module.js": js(new URL("build/three.module.js", three)),
  "/vendor/three.core.js": js(new URL("build/three.core.js", three)),
  "/address": () => ["text/plain", phoneIps().join(" or ")], // what to type on the phones
  "/version": () => (existsSync(version) ? ["text/plain", readFileSync(version)] : undefined),
  "/app.apk": () => (existsSync(apk) ? ["application/vnd.android.package-archive", readFileSync(apk)] : undefined),
};
const http = createServer((req, res) => {
  const path = (req.url ?? "").split("?")[0];
  // three.js add-ons import each other; the pattern allows no dots, so nothing outside that folder is reachable
  const addon = /^\/vendor\/addons\/((?:[\w-]+\/)*[\w-]+\.js)$/.exec(path)?.[1];
  const file = addon ? new URL(`examples/jsm/${addon}`, three) : undefined;
  const page = file ? (existsSync(file) ? js(file)() : undefined) : pages[path]?.();
  if (!page) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": page[0] }).end(page[1]);
});

const wss = new WebSocketServer({ server: http });
const heard = new Map<WebSocket, number>(); // last time anything arrived from each socket

wss.on("connection", (ws, req) => {
  const from = String(req.socket.remoteAddress);
  console.log(`connected ${from}`);
  heard.set(ws, serverNowNs());
  ws.on("pong", () => heard.set(ws, serverNowNs()));
  const inbound = delayedQueue(fakeDelayMs);
  const outbound = delayedQueue(fakeDelayMs);
  const conn: Conn = {
    from,
    close: () => ws.terminate(),
    send: (m) => {
      const text = JSON.stringify(m);
      outbound(() => ws.send(text));
    },
  };

  ws.on("message", (data) => {
    heard.set(ws, serverNowNs());
    inbound(() => {
      const t2 = serverNowNs();
      try {
        const msg = JSON.parse(String(data)) as ClientMessage;
        if (msg.type === "trace") console.log(`trace ${conn.device ?? from}: saved ${saveTrace(conn.device ?? "phone", msg.rows)}`);
        else hub.onMessage(conn, msg, t2);
      } catch (err) {
        console.warn(`bad message from ${from}: ${(err as Error).message}`);
      }
    });
  });
  ws.on("error", (err) => console.warn(`socket error ${from}: ${err.message}`));
  ws.on("close", () => {
    heard.delete(ws);
    console.log(`disconnected ${from}`);
    hub.onClose(conn);
  });
});

setInterval(() => {
  const now = serverNowNs();
  for (const ws of wss.clients) {
    if (now - (heard.get(ws) ?? now) > HEARTBEAT_SILENCE_MS * 1e6) {
      console.log("silent too long, dropping a connection");
      ws.terminate();
    } else ws.ping();
  }
}, HEARTBEAT_MS);

setInterval(() => {
  referee.tick();
  hub.flush();
}, 20);

// Step 2 test: press Enter to make every phone flash and vibrate at the same moment.
process.stdin.on("data", () => {
  const n = hub.scheduleFlash(serverNowNs() + FLASH_LEAD_MS * 1e6);
  console.log(`flash scheduled for ${n} phone(s)`);
});

http.listen(PORT, () => {
  for (const ip of lanIps()) console.log(`lobby: http://${ip}:${PORT}/lobby   phones: http://${ip}:${PORT}`);
  console.log(`listening on port ${PORT}${fakeDelayMs ? `, fake delay up to ${fakeDelayMs} ms each way` : ""}`);
});
