// Soak test: starts the server, then plays fake-phone matches back to back, some with a dropped connection.
//   npm run soak -- 30      (minutes, default 30)
// Passes if every match finishes, the server never crashes and no input is rejected.
import { spawn } from "node:child_process";

const minutes = Number(process.argv[2] ?? 30);
const games = ["quickDraw", "samurai", "zen"];
const bad = /rejected|bad message|socket error|Error|Unhandled/;
let badLines = 0;

const server = spawn("npx", ["tsx", "src/index.ts"], { stdio: ["ignore", "pipe", "pipe"] });
let serverDied = false;
server.on("exit", () => (serverDied = true));
for (const stream of [server.stdout, server.stderr]) {
  stream.on("data", (d) => {
    for (const line of String(d).split("\n")) if (bad.test(line)) (badLines++, console.log(`  server: ${line}`));
  });
}

const play = (game: string, drop?: number) =>
  new Promise<boolean>((done) => {
    const p = spawn("npx", ["tsx", "tools/fakePhones.ts", game], { env: { ...process.env, ...(drop ? { DROP: String(drop) } : {}) }, stdio: "ignore" });
    p.on("exit", (code) => done(code === 0));
  });

await new Promise((r) => setTimeout(r, 3000));
const end = Date.now() + minutes * 60_000;
let ok = 0, failed = 0;
for (let i = 0; Date.now() < end && !serverDied; i++) {
  const game = games[i % games.length];
  const drop = i % 2 ? 1 + Math.floor(Math.random() * 6) : undefined; // every other match loses a phone once
  const good = await play(game, drop);
  good ? ok++ : failed++;
  console.log(`match ${i + 1} ${game}${drop ? ` (drop after ${drop}s)` : ""}: ${good ? "ok" : "FAILED"}`);
}
server.kill();
pkillChildren();
console.log(`\n${ok} ok, ${failed} failed, ${badLines} bad server lines, server ${serverDied ? "CRASHED" : "stayed up"}`);
process.exit(!failed && !badLines && !serverDied ? 0 : 1);

function pkillChildren() {
  spawn("pkill", ["-f", "src/index.ts"]);
}
