import * as C from "./config.ts";
import { MS, type GameModule, type InputEvent, type Player, type RoundContext, type RoundResult } from "./types.ts";

export class QuickDraw implements GameModule {
  cueScheduledNs = 0; // when to play the beep
  private cueNs = 0; // when it is heard
  private startNs = 0;
  /** One shot per player. A shot outside the cone is a miss: it uses up the shot and cannot win. */
  private shots = new Map<Player, { reactionNs: number; deg?: number; hit: boolean }>();
  private decideAtNs = Infinity;
  private outcome: RoundResult | null = null;

  init(ctx: RoundContext) {
    this.startNs = ctx.nowNs;
    this.cueScheduledNs = ctx.nowNs + (C.CUE_MIN_MS + ctx.random() * (C.CUE_MAX_MS - C.CUE_MIN_MS)) * MS;
    this.cueNs = this.cueScheduledNs + ctx.speakerDelayNs;
  }

  /** value: degrees of the barrel above level (negative = below) at the moment of the shot, if the phone knows. */
  onInput({ player, kind, timeNs, value }: InputEvent) {
    if (this.outcome || kind !== "flick" || timeNs < this.startNs || this.shots.has(player)) return;
    const reaction = timeNs - this.cueNs;
    if (reaction < C.MIN_REACTION_MS * MS) {
      this.outcome = { type: "replay", reason: "false start", by: player };
      return;
    }
    const hit = value === undefined || Math.abs(value) <= C.CONE_HALF_ANGLE_DEG;
    this.shots.set(player, { reactionNs: reaction, deg: value, hit });
    // The other shot may be earlier but still on its way.
    if (hit) this.decideAtNs = Math.min(this.decideAtNs, timeNs + C.DECIDE_GRACE_MS * MS);
  }

  onTick(nowNs: number) {
    if (this.outcome) return;
    if (this.shots.size < 2 && nowNs < this.decideAtNs) {
      const anyHit = [...this.shots.values()].some((s) => s.hit);
      if (!anyHit && nowNs > this.cueNs + C.FLICK_TIMEOUT_MS * MS) {
        this.outcome = { type: "replay", reason: this.shots.size ? "nobody hit" : "nobody fired" };
      }
      return;
    }
    const hits = [...this.shots].filter(([, s]) => s.hit).sort((a, b) => a[1].reactionNs - b[1].reactionNs);
    if (!hits.length) {
      this.outcome = { type: "replay", reason: "nobody hit" }; // a draw: nobody scores, same round again
      return;
    }
    const [first, second] = hits;
    if (second && second[1].reactionNs - first[1].reactionNs <= C.TIE_WINDOW_MS * MS) {
      this.outcome = { type: "replay", reason: "tie" };
      return;
    }
    const detail: Record<string, number> = {};
    for (const [p, s] of this.shots) {
      detail[`p${p}Ms`] = s.reactionNs / MS;
      if (s.deg !== undefined) detail[`p${p}Deg`] = s.deg;
      if (!s.hit) detail[`p${p}Miss`] = 1;
    }
    this.outcome = { type: "win", winner: first[0], detail };
  }

  result() { return this.outcome; }
}
