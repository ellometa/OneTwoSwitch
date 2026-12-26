import { describe, expect, it } from "vitest";
import { QUICKDRAW_RESULT_MS as RESULT } from "../src/games/config.ts";
import { Referee } from "../src/referee.ts";
import { MS, type Player } from "../src/games/types.ts";
import type { Game } from "../src/protocol.ts";

function rig(game: Game) {
  let now = 1_000 * MS;
  const r = new Referee({ now: () => now, random: () => 0 }); // random 0: Quick Draw cue 2000 ms after round start
  const sync = { device: "t", offsetNs: 0, bestRttNs: 0, jitterNs: 0, uncertaintyNs: 2 * MS, atNs: 0 };
  for (const p of [1, 2] as const) {
    r.setConnected(p, true);
    r.setSync(p, sync);
  }
  r.command({ type: "command", cmd: "pick", game });
  const advance = (ms: number) => ((now += ms * MS), r.tick());
  /** Both ready, countdown, round begins. Returns the round's start time. */
  const startRound = () => {
    r.ready(1);
    r.ready(2);
    r.tick();
    expect(r.currentPhase()).toBe("countdown");
    advance(3000);
    expect(r.currentPhase()).toBe("round");
    return now;
  };
  const at = (start: number, ms: number) => start + ms * MS;
  return { r, advance, startRound, at, now: () => now };
}

describe("Quick Draw match", () => {
  const playRound = (t: ReturnType<typeof rig>, winner: Player) => {
    const start = t.startRound();
    const [fast, slow] = winner === 1 ? [1, 2] as const : [2, 1] as const;
    t.r.input(fast, { kind: "flick", timeNs: t.at(start, 2200) });
    t.r.input(slow, { kind: "flick", timeNs: t.at(start, 2260) });
    t.advance(2800);
    t.advance(1000);
    expect(t.r.currentPhase()).toBe("result");
  };

  it("first to two wins, with results moving on by themselves", () => {
    const t = rig("quickDraw");
    playRound(t, 1);
    expect(t.r.snapshot().headline).toBe("Player 1 wins the round");
    t.advance(RESULT);
    expect(t.r.currentPhase()).toBe("ready");
    expect(t.r.snapshot().headline).toBe("Quick Draw: round 2");
    playRound(t, 1);
    t.advance(RESULT);
    expect(t.r.currentPhase()).toBe("match");
    expect(t.r.snapshot().headline).toBe("Player 1 wins Quick Draw!");
    expect(t.r.phoneView(2).text).toBe("You lose");
  });

  it("a split series goes to a third round", () => {
    const t = rig("quickDraw");
    playRound(t, 1);
    t.advance(RESULT);
    playRound(t, 2);
    t.advance(RESULT);
    expect(t.r.currentPhase()).toBe("ready");
    expect(t.r.snapshot().scores).toEqual([1, 1]);
  });

  it("restart never erases an earlier round", () => {
    const t = rig("quickDraw");
    playRound(t, 1);
    t.advance(RESULT);
    t.startRound();
    t.r.command({ type: "command", cmd: "restart" });
    expect(t.r.snapshot().scores).toEqual([1, 0]);
  });

  it("a false start replays the same round without scoring", () => {
    const t = rig("quickDraw");
    const start = t.startRound();
    t.r.input(2, { kind: "flick", timeNs: t.at(start, 1000) });
    t.advance(10);
    expect(t.r.snapshot().headline).toBe("False start: Player 2");
    t.advance(RESULT);
    expect(t.r.currentPhase()).toBe("ready");
    expect(t.r.snapshot().headline).toBe("Quick Draw: round 1");
    expect(t.r.snapshot().scores).toEqual([0, 0]);
  });

  it("waits for both phones to be ready and synced", () => {
    const t = rig("quickDraw");
    t.r.ready(1);
    t.r.tick();
    expect(t.r.currentPhase()).toBe("ready");
    t.r.setConnected(2, false);
    t.r.setConnected(2, true); // back, but not synced yet
    t.r.ready(2);
    t.r.tick();
    expect(t.r.currentPhase()).toBe("ready");
  });

  it("cancels the round when a phone drops, and R can undo a counted round", () => {
    const t = rig("quickDraw");
    t.startRound();
    t.r.setConnected(1, false);
    expect(t.r.currentPhase()).toBe("ready");
    expect(t.r.snapshot().headline).toBe("Player 1 reconnecting…");
    expect(t.r.snapshot().sub).toContain("paused");

    const u = rig("quickDraw");
    playRound(u, 1);
    expect(u.r.snapshot().scores).toEqual([1, 0]);
    u.r.command({ type: "command", cmd: "restart" });
    expect(u.r.snapshot().scores).toEqual([0, 0]);
    expect(u.r.currentPhase()).toBe("ready");
  });

  it("after a drop and return: scores stay, both must tap Ready, the round starts over", () => {
    const t = rig("quickDraw");
    playRound(t, 1);
    t.advance(RESULT); // round 2 ready
    t.r.ready(1);
    t.r.setConnected(2, false); // P2 drops while P1 has already tapped
    t.r.setConnected(2, true);
    t.r.setSync(2, { device: "t", offsetNs: 0, bestRttNs: 0, jitterNs: 0, uncertaintyNs: 2 * MS, atNs: 0 });
    t.r.tick();
    expect(t.r.currentPhase()).toBe("ready"); // P1's tap was cleared too
    expect(t.r.snapshot().scores).toEqual([1, 0]);
    expect(t.r.snapshot().headline).toBe("Quick Draw: round 2");
    t.startRound(); // both tap again, round runs
  });

  it("a phone coming back mid-round (old socket not yet timed out) also restarts the round", () => {
    const t = rig("quickDraw");
    t.startRound();
    t.r.setConnected(1, true);
    expect(t.r.currentPhase()).toBe("ready");
  });

  it("ignores input outside a round and speaker changes are clamped", () => {
    const t = rig("quickDraw");
    t.r.input(1, { kind: "flick", timeNs: 0 });
    t.r.command({ type: "command", cmd: "speaker", deltaMs: -50 });
    expect(t.r.snapshot().speakerDelayMs).toBe(0);
    t.r.command({ type: "command", cmd: "speaker", deltaMs: 5000 });
    expect(t.r.snapshot().speakerDelayMs).toBe(300);
  });
});

describe("bad commands", () => {
  it("ignores an unknown game and a speaker step that is not a number", () => {
    const t = rig("quickDraw");
    t.r.command({ type: "command", cmd: "menu" });
    t.r.command({ type: "command", cmd: "pick", game: "__proto__" as Game });
    t.r.command({ type: "command", cmd: "speaker", deltaMs: "x" as unknown as number });
    expect(t.r.currentPhase()).toBe("menu");
    expect(t.r.snapshot().speakerDelayMs).toBe(0);
  });
});

describe("Samurai match", () => {
  const play = (t: ReturnType<typeof rig>, clapGapMs: number) => {
    const start = t.startRound();
    const attacker = t.r.snapshot().attacker!;
    const defender = (attacker === 1 ? 2 : 1) as Player;
    t.r.input(attacker, { kind: "swing", timeNs: t.at(start, 1000) });
    t.r.input(defender, { kind: "clap", timeNs: t.at(start, 1000 + clapGapMs) });
    t.advance(1000);
    t.advance(1000);
    t.advance(1000);
    expect(t.r.currentPhase()).toBe("result");
    return attacker;
  };

  it("swaps attacker each round and scores the defender", () => {
    const t = rig("samurai");
    expect(play(t, 0)).toBe(1);
    expect(t.r.snapshot().scores).toEqual([0, 10]);
    t.advance(5000);
    expect(play(t, 150)).toBe(2);
    expect(t.r.snapshot().scores).toEqual([5, 10]);
  });

  it("ends after four rounds, and a tie goes on", () => {
    const t = rig("samurai");
    for (const gap of [0, 0, 0, 0]) {
      play(t, gap);
      t.advance(5000);
    }
    expect(t.r.currentPhase()).toBe("ready"); // 10 to 10
    for (const gap of [0, 300]) {
      play(t, gap);
      t.advance(5000);
    }
    expect(t.r.currentPhase()).toBe("match"); // 20 to 10... defender of rounds 5 and 6
  });
});

describe("Zen match", () => {
  it("lowest motion takes the round", () => {
    const t = rig("zen");
    const start = t.startRound();
    t.r.input(1, { kind: "motion", timeNs: t.at(start, 5000), value: 3 });
    expect(t.r.snapshot().zen?.live).toEqual([3, 0]);
    t.r.input(1, { kind: "final", timeNs: t.at(start, 20000), value: 6 });
    t.r.input(2, { kind: "final", timeNs: t.at(start, 20000), value: 9 });
    t.advance(20_000);
    expect(t.r.snapshot().headline).toBe("Player 1 is calmest");
  });
});
