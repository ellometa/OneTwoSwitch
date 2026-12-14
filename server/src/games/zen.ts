import * as C from "./config.ts";
import { MS, type GameModule, type InputEvent, type Player, type RoundContext, type RoundResult } from "./types.ts";

export class Zen implements GameModule {
  private startNs = 0;
  private endNs = 0;
  readonly live = new Map<Player, number>(); // running totals for the calm meters
  private finals = new Map<Player, number>();
  private outcome: RoundResult | null = null;

  init(ctx: RoundContext) {
    this.startNs = ctx.nowNs;
    this.endNs = ctx.nowNs + C.ZEN_DURATION_MS * MS;
  }

  onInput({ player, kind, timeNs, value }: InputEvent) {
    if (this.outcome || value === undefined || timeNs < this.startNs) return;
    if (kind === "motion" && timeNs <= this.endNs) this.live.set(player, value);
    if (kind === "final") this.finals.set(player, value);
  }

  onTick(nowNs: number) {
    if (this.outcome || nowNs < this.endNs) return;
    if (this.finals.size < 2 && nowNs < this.endNs + C.DECIDE_GRACE_MS * MS) return;
    const score = (p: Player) => this.finals.get(p) ?? this.live.get(p);
    const [a, b] = [score(1), score(2)];
    if (a === undefined || b === undefined) {
      this.outcome = { type: "replay", reason: "missing motion data", by: a === undefined ? 1 : 2 };
    } else if (a === b) {
      this.outcome = { type: "replay", reason: "tie" };
    } else {
      this.outcome = { type: "win", winner: a < b ? 1 : 2, detail: { p1: a, p2: b } };
    }
  }

  /** Players whose final total disagrees with what they streamed. */
  suspicious(): Player[] {
    return [...this.finals]
      .filter(([p, f]) => Math.abs(f - (this.live.get(p) ?? f)) > C.ZEN_MISMATCH * Math.max(f, 1))
      .map(([p]) => p);
  }

  result() { return this.outcome; }
}
