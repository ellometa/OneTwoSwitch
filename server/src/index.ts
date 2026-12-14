import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { parseArgs } from "node:util";
import { WebSocketServer } from "ws"; // ws turns TCP_NODELAY on for every socket
import { FLASH_LEAD_MS, PORT, SYNC_WARN_UNCERTAINTY_MS } from "./games/config.ts";
import type { ClientMessage } from "./protocol.ts";
import { pong, serverNowNs } from "./timesync.ts";
import { delayedQueue } from "./fakeDelay.ts";
import { saveTrace } from "./trace.ts";

const { values } = parseArgs({ options: { "fake-delay": { type: "string", default: "0" } } });
const fakeDelayMs = Number(values["fake-delay"]);
if (!Number.isFinite(fakeDelayMs) || fakeDelayMs < 0) throw new Error("--fake-delay needs a number of ms");

const page = new URL("../web/index.html", import.meta.url);
// Lets a phone install the app from its browser, no USB needed.
const apk = new URL("../../android/app/build/outputs/apk/debug/app-debug.apk", import.meta.url);

const http = createServer((req, res) => {
  if (req.url === "/app.apk" && existsSync(apk)) {
    res.writeHead(200, { "content-type": "application/vnd.android.package-archive" }).end(readFileSync(apk));
    return;
  }
  if (req.url !== "/") return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(readFileSync(page));
});

const ms = (ns: number) => (ns / 1e6).toFixed(2);

const wss = new WebSocketServer({ server: http });

wss.on("connection", (ws, req) => {
  const from = req.socket.remoteAddress;
  let sync: Extract<ClientMessage, { type: "syncReport" }> | undefined; // latest from this phone
  const who = () => sync?.device ?? String(from);
  console.log(`connected ${from}`);
  const inbound = delayedQueue(fakeDelayMs);
  const outbound = delayedQueue(fakeDelayMs);

  ws.on("message", (data) =>
    inbound(() => {
      const t2 = serverNowNs();
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(data));
        if (msg.type === "ping") {
          const ping = msg;
          // t3 is stamped before the outbound delay, like real network delay.
          const reply = JSON.stringify(pong(ping, t2));
          outbound(() => ws.send(reply));
        } else if (msg.type === "syncReport") {
          sync = msg;
          const warn = msg.uncertaintyNs > SYNC_WARN_UNCERTAINTY_MS * 1e6 ? "  WARNING: poor sync" : "";
          console.log(
            `sync ${msg.device}: offset ${ms(msg.offsetNs)} ms, best rtt ${ms(msg.bestRttNs)} ms, ` +
              `jitter ${ms(msg.jitterNs)} ms, uncertainty ${ms(msg.uncertaintyNs)} ms${warn}`,
          );
        } else if (msg.type === "acted") {
          console.log(`acted ${who()}: ${ms(msg.actedNs - msg.atNs)} ms after the scheduled time`);
        } else if (msg.type === "sensorCheck") {
          console.log(`sensors ${who()}: event age ${ms(msg.deltaNs)} ms, ${msg.rateHz.toFixed(0)} Hz`);
        } else if (msg.type === "input") {
          console.log(
            `input ${who()}: ${msg.game} ${msg.kind} round ${msg.round}, phone ${msg.phoneTimeNs}, ` +
              `server ${msg.serverTimeNs}, offset ${sync?.offsetNs}, uncertainty ${sync?.uncertaintyNs}, ` +
              `arrived ${ms(t2 - msg.serverTimeNs)} ms later`,
          );
        } else if (msg.type === "trace") {
          console.log(`trace ${who()}: saved ${saveTrace(who(), msg.rows)}`);
        }
      } catch (err) {
        console.warn(`bad message from ${from}: ${(err as Error).message}`);
      }
    }),
  );
  ws.on("error", (err) => console.warn(`socket error ${from}: ${err.message}`));
  ws.on("close", () => console.log(`disconnected ${from}`));
});

// Step 2 test: press Enter to make every phone flash and vibrate at the same moment.
process.stdin.on("data", () => {
  const atNs = serverNowNs() + FLASH_LEAD_MS * 1e6;
  for (const client of wss.clients) client.send(JSON.stringify({ type: "scheduled", action: "flash", atNs }));
  console.log(`flash scheduled for ${wss.clients.size} client(s)`);
});

http.listen(PORT, () => {
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i!.address);
  for (const ip of ips) console.log(`http://${ip}:${PORT}`);
  console.log(`listening on port ${PORT}${fakeDelayMs ? `, fake delay up to ${fakeDelayMs} ms each way` : ""}`);
});
