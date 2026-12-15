import { describe, expect, it } from "vitest";
import { Referee } from "../src/referee.ts";
import { QUICKDRAW_RESULT_MS } from "../src/games/config.ts";
import { MS, type Seat } from "../src/games/types.ts";

function rig(seats: Seat[]) {
  let now = 1_000 * MS;
  const r = new Referee({ now: () => now, random: () => 0 }); // Quick Draw cue 2000 ms after the round starts
  const sync = { device: "t", offsetNs: 0, bestRttNs: 0, jitterNs: 0, uncertaintyNs: 2 * MS, atNs: 0 };
  for (const s of seats) {
    r.setConnected(s, true);
    r.setSync(s, sync);
  }
  const advance = (ms: number) => ((now += ms * MS), r.tick());
  /** Both players of the pair tap Ready, countdown, round starts. Returns the start time. */
  const startRound = () => {
    const [a, b] = r.snapshot().pair;
    r.ready(a);
    r.ready(b);
    r.tick();
    advance(3000);
    expect(r.currentPhase()).toBe("round");
    return now;
  };
  /** Winner shoots 2200 ms after the cue... 200 ms after, loser 260 ms. */
  const round = (winner: Seat) => {
    const start = startRound();
    const loser = r.snapshot().pair.find((s) => s !== winner)!;
    r.input(winner, { kind: "flick", timeNs: start + 2200 * MS, value: 0 });
    r.input(loser, { kind: "flick", timeNs: start + 2260 * MS, value: 0 });
    advance(2800);
    advance(1000);
    advance(QUICKDRAW_RESULT_MS);
  };
  const match = (winner: Seat) => {
    round(winner);
    round(winner);
    advance(QUICKDRAW_RESULT_MS);
    expect(r.currentPhase()).toBe("match");
  };
  return { r, advance, startRound, match };
}

describe("three phones, round-robin", () => {
  it("plays every pair once, the third phone watches, then shows standings", () => {
    const t = rig([1, 2, 3]);
    t.r.command({ type: "command", cmd: "pick", game: "quickDraw" });
    let s = t.r.snapshot();
    expect(s.pair).toEqual([1, 2]);
    expect(s.watching).toEqual([3]);
    expect(s.series).toEqual({ index: 0, total: 3, done: false });
    expect(t.r.phoneView(3).mode).toBe("watch");
    expect(t.r.phoneView(3).text).toContain("Player 1 vs Player 2");

    t.r.ready(3); // a watcher cannot ready or shoot
    t.r.setConnected(3, false); // and leaving does not disturb the pair
    t.r.setConnected(3, true);
    t.r.setSync(3, { device: "t", offsetNs: 0, bestRttNs: 0, jitterNs: 0, uncertaintyNs: 2 * MS, atNs: 0 });
    expect(t.r.currentPhase()).toBe("ready");

    t.match(2); // seat 2 beats seat 1
    expect(t.r.snapshot().headline).toBe("Player 2 wins Quick Draw!");
    t.r.command({ type: "command", cmd: "continue" });
    s = t.r.snapshot();
    expect(s.pair).toEqual([1, 3]);
    expect(s.watching).toEqual([2]);
    expect(s.scores).toEqual([0, 0]);
    expect(t.r.phoneView(3).mode).toBe("ready");

    t.match(3); // seat 3 plays the right-hand slot and wins
    expect(t.r.snapshot().headline).toBe("Player 3 wins Quick Draw!");
    t.r.command({ type: "command", cmd: "continue" });
    expect(t.r.snapshot().pair).toEqual([2, 3]);

    t.match(2);
    t.r.command({ type: "command", cmd: "continue" });
    s = t.r.snapshot();
    expect(s.series.done).toBe(true);
    expect(s.headline).toBe("Player 2 wins the round-robin!");
    expect(s.sub).toContain("Player 2: 2");
    t.r.command({ type: "command", cmd: "continue" });
    expect(t.r.currentPhase()).toBe("menu");
  });

  it("with two phones there is one match and no standings screen", () => {
    const t = rig([1, 2]);
    t.r.command({ type: "command", cmd: "pick", game: "quickDraw" });
    expect(t.r.snapshot().series).toEqual({ index: 0, total: 1, done: false });
    t.match(1);
    expect(t.r.snapshot().series.done).toBe(true);
  });

  it("seats 1 and 3 can play when seat 2 is missing", () => {
    const t = rig([1, 3]);
    t.r.command({ type: "command", cmd: "pick", game: "quickDraw" });
    expect(t.r.snapshot().pair).toEqual([1, 3]);
    t.match(3);
    expect(t.r.snapshot().headline).toBe("Player 3 wins Quick Draw!");
  });

  it("Menu works from any screen", () => {
    const t = rig([1, 2, 3]);
    t.r.command({ type: "command", cmd: "pick", game: "zen" });
    t.startRound();
    t.r.command({ type: "command", cmd: "menu" });
    expect(t.r.currentPhase()).toBe("menu");
    t.r.command({ type: "command", cmd: "pick", game: "zen" });
    expect(t.r.currentPhase()).toBe("ready");
  });
});
