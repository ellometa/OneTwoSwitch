import * as C from "./config.ts";
import { MS, other, type GameModule, type InputEvent, type Player, type RoundContext, type RoundResult } from "./types.ts";

export const defencePoints = (gapMs: number): number =>
  Math.max(0, Math.round(C.MAX_POINTS * (1 - gapMs / C.CLAP_WINDOW_MS)));

/** Match winner, or null to keep playing. Ties go on in pairs so both defend equally often. */
export function samuraiWinner(totals: [number, number], roundsPlayed: number): Player | null {
  if (roundsPlayed < C.SAMURAI_ROUNDS || roundsPlayed % 2 || totals[0] === totals[1]) return null;
  return totals[0] > totals[1] ? 1 : 2;
}

export class Samurai implements GameModule {
  private attacker: Player = 1;
  private startNs = 0;
  private swingNs: number | null = null;
  private clapNs: number | null = null;
  private outcome: RoundResult | null = null;

  init(ctx: RoundContext) {
    this.startNs = ctx.nowNs;
    this.attacker = ctx.attacker;
  }

  onInput({ player, kind, timeNs }: InputEvent) {
    if (this.outcome || timeNs < this.startNs) return;
    if (kind === "swing" && player === this.attacker && timeNs <= this.startNs + C.SWING_LIMIT_MS * MS) {
      this.swingNs ??= timeNs;
    }
    // TODO(open): only the first clap counts, so clapping non-stop cannot win.
    if (kind === "clap" && player !== this.attacker) this.clapNs ??= timeNs;
  }

  onTick(nowNs: number) {
    if (this.outcome) return;
    if (this.swingNs === null) {
      if (nowNs > this.startNs + (C.SWING_LIMIT_MS + C.DECIDE_GRACE_MS) * MS) {
        this.outcome = { type: "replay", reason: "no swing", by: this.attacker };
      }
      return;
    }
    if (nowNs < this.swingNs + (C.CLAP_WINDOW_MS + C.DECIDE_GRACE_MS) * MS) return;
    const gapMs = this.clapNs === null ? C.CLAP_WINDOW_MS : Math.abs(this.clapNs - this.swingNs) / MS;
    this.outcome = { type: "points", player: other(this.attacker), points: defencePoints(gapMs), detail: { gapMs } };
  }

  result() { return this.outcome; }
}
