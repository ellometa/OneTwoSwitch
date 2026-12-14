import * as C from "./config.ts";
import { MS, type GameModule, type InputEvent, type Player, type RoundContext, type RoundResult } from "./types.ts";

export class QuickDraw implements GameModule {
  cueScheduledNs = 0; // when to play the beep
  private cueNs = 0; // when it is heard
  private startNs = 0;
  private reactions = new Map<Player, number>();
  private decideAtNs = Infinity;
  private outcome: RoundResult | null = null;

  init(ctx: RoundContext) {
    this.startNs = ctx.nowNs;
    this.cueScheduledNs = ctx.nowNs + (C.CUE_MIN_MS + ctx.random() * (C.CUE_MAX_MS - C.CUE_MIN_MS)) * MS;
    this.cueNs = this.cueScheduledNs + ctx.speakerDelayNs;
  }

  onInput({ player, kind, timeNs }: InputEvent) {
    if (this.outcome || kind !== "flick" || timeNs < this.startNs || this.reactions.has(player)) return;
    const reaction = timeNs - this.cueNs;
    if (reaction < C.MIN_REACTION_MS * MS) {
      this.outcome = { type: "replay", reason: "false start", by: player };
      return;
    }
    this.reactions.set(player, reaction);
    // The other flick may be earlier but still on its way.
    this.decideAtNs = Math.min(this.decideAtNs, timeNs + C.DECIDE_GRACE_MS * MS);
  }

  onTick(nowNs: number) {
    if (this.outcome) return;
    if (this.reactions.size < 2 && nowNs < this.decideAtNs) {
      if (nowNs > this.cueNs + C.FLICK_TIMEOUT_MS * MS) this.outcome = { type: "replay", reason: "nobody fired" };
      return;
    }
    const [first, second] = [...this.reactions].sort((a, b) => a[1] - b[1]);
    if (second && second[1] - first[1] <= C.TIE_WINDOW_MS * MS) {
      this.outcome = { type: "replay", reason: "tie" };
      return;
    }
    const detail: Record<string, number> = {};
    for (const [p, ns] of this.reactions) detail[`p${p}Ms`] = ns / MS;
    this.outcome = { type: "win", winner: first[0], detail };
  }

  result() { return this.outcome; }
}
