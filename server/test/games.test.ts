import { describe, expect, it } from "vitest";
import { QuickDraw } from "../src/games/quickDraw.ts";
import { Samurai, defencePoints, samuraiWinner } from "../src/games/samurai.ts";
import { Zen } from "../src/games/zen.ts";
import { MS, type GameModule } from "../src/games/types.ts";

const ctx = { nowNs: 0, random: () => 0, speakerDelayNs: 40 * MS, attacker: 1 as const };
const start = <T extends GameModule>(g: T): T => (g.init(ctx), g);
const HEARD = 2040; // cue at 2000 ms plus speaker delay

function draw(p1?: number, p2?: number) {
  const g = start(new QuickDraw());
  if (p1 !== undefined) g.onInput({ player: 1, kind: "flick", timeNs: (HEARD + p1) * MS });
  if (p2 !== undefined) g.onInput({ player: 2, kind: "flick", timeNs: (HEARD + p2) * MS });
  g.onTick(20_000 * MS);
  return g.result();
}

describe("Quick Draw", () => {
  it("lowest reaction wins even if it arrives second", () => {
    expect(draw(250, 200)).toMatchObject({ winner: 2, detail: { p1Ms: 250, p2Ms: 200 } });
  });
  it("treats too-fast and early flicks as false starts", () => {
    expect(draw(79)).toMatchObject({ reason: "false start", by: 1 });
    expect(draw(undefined, -500)).toMatchObject({ reason: "false start", by: 2 });
  });
  it("replays ties and silence", () => {
    expect(draw(200, 205)).toMatchObject({ reason: "tie" });
    expect(draw()).toMatchObject({ reason: "nobody fired" });
  });
  it("waits for the slower message", () => {
    const g = start(new QuickDraw());
    g.onInput({ player: 1, kind: "flick", timeNs: (HEARD + 200) * MS });
    g.onTick((HEARD + 300) * MS);
    expect(g.result()).toBeNull();
  });
});

describe("Samurai", () => {
  const play = (claps: number[]) => {
    const g = start(new Samurai());
    for (const t of claps) g.onInput({ player: 2, kind: "clap", timeNs: t * MS });
    g.onInput({ player: 1, kind: "swing", timeNs: 3000 * MS });
    g.onTick(20_000 * MS);
    return g.result();
  };
  it("scores by closeness", () => {
    expect([0, 150, 300, 900].map(defencePoints)).toEqual([10, 5, 0, 0]);
    expect(play([3030])).toMatchObject({ player: 2, points: 9 });
    expect(play([])).toMatchObject({ points: 0 });
  });
  it("only counts the first clap", () => {
    expect(play([1000, 3000])).toMatchObject({ points: 0 });
  });
  it("plays four rounds, then pairs until the tie breaks", () => {
    expect(samuraiWinner([9, 1], 3)).toBeNull();
    expect(samuraiWinner([9, 1], 4)).toBe(1);
    expect(samuraiWinner([5, 5], 4)).toBeNull();
    expect(samuraiWinner([5, 8], 5)).toBeNull();
    expect(samuraiWinner([5, 8], 6)).toBe(2);
  });
});

describe("Zen", () => {
  it("lowest motion wins and mismatches are flagged", () => {
    const g = start(new Zen());
    g.onInput({ player: 1, kind: "motion", timeNs: 100 * MS, value: 10 });
    g.onInput({ player: 2, kind: "motion", timeNs: 100 * MS, value: 4 });
    g.onInput({ player: 1, kind: "final", timeNs: 20_000 * MS, value: 2 });
    g.onInput({ player: 2, kind: "final", timeNs: 20_000 * MS, value: 4 });
    g.onTick(20_000 * MS);
    expect(g.result()).toMatchObject({ winner: 1 });
    expect(g.suspicious()).toEqual([1]);
  });
});
