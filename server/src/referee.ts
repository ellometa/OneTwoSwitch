import * as C from "./games/config.ts";
import { QuickDraw } from "./games/quickDraw.ts";
import { Samurai, samuraiWinner } from "./games/samurai.ts";
import { Zen } from "./games/zen.ts";
import { MS, type GameModule, type InputEvent, type Player, type RoundResult } from "./games/types.ts";
import type { CommandMessage, Game, LobbySnapshot, Phase, PhoneView, PlayerView, SyncInfo } from "./protocol.ts";

const TITLES: Record<Game, string> = { quickDraw: "Quick Draw", samurai: "Samurai", zen: "Zen" };
type Pair = [number, number];

export interface RefereeEnv {
  now(): number; // server time, ns
  random(): number;
  log?(line: string): void;
  onSpeakerChange?(ms: number): void;
}

/** Match flow, rounds and scores. Pure logic: time and randomness come in through env. */
export class Referee {
  private phase: Phase = "menu";
  private game: Game | null = null;
  private seats: [PlayerView, PlayerView] = [{ connected: false, ready: false }, { connected: false, ready: false }];
  private wins: Pair = [0, 0];
  private points: Pair = [0, 0];
  private played = 0; // rounds that counted
  private id = 0;
  private module: GameModule | null = null;
  private roundStartNs = 0;
  private attacker: Player = 1;
  private until = 0; // countdown end or result end
  private replaying = false;
  private matchWinner: Player | null = null;
  private undo: { wins: Pair; points: Pair; played: number } | null = null;
  private cueMs: number | null = null; // last Quick Draw cue, ms after the round start
  private headline = "Pick a game";
  private sub = "1 Quick Draw   2 Samurai   3 Zen";

  constructor(private env: RefereeEnv, private speakerDelayMs = 0) {}

  roundId() { return this.id; }
  lastCueMs() { return this.cueMs; }
  currentPhase() { return this.phase; }

  setConnected(p: Player, on: boolean) {
    const seat = this.seats[p - 1];
    seat.connected = on;
    seat.sync = undefined; // a new connection must sync again
    // Whenever someone joins or leaves, the round starts over and both players tap Ready again. Scores stay.
    for (const s of this.seats) s.ready = false;
    if (this.phase === "countdown" || this.phase === "round") this.goReady(`Player ${p} ${on ? "reconnected" : "disconnected"}. Round restarts.`);
  }

  setSync(p: Player, sync: SyncInfo) { this.seats[p - 1].sync = sync; }

  ready(p: Player) {
    if (this.phase === "ready") this.seats[p - 1].ready = true;
  }

  input(p: Player, e: Omit<InputEvent, "player">) {
    if (this.phase === "round") this.module?.onInput({ ...e, player: p });
  }

  command(c: CommandMessage) {
    switch (c.cmd) {
      case "pick":
        if (this.phase === "menu") this.pick(c.game);
        break;
      case "continue":
        if (this.phase === "result") this.advance();
        else if (this.phase === "match") this.toMenu();
        break;
      case "restart":
        if (this.phase === "countdown" || this.phase === "round" || this.phase === "result") {
          if (this.undo) ({ wins: this.wins, points: this.points, played: this.played } = this.undo);
          this.matchWinner = null;
          this.goReady("Round restarted.");
        }
        break;
      case "menu":
        this.toMenu();
        break;
      case "speaker":
        this.speakerDelayMs = Math.min(C.SPEAKER_DELAY_MAX_MS, Math.max(0, this.speakerDelayMs + c.deltaMs));
        this.env.onSpeakerChange?.(this.speakerDelayMs);
        break;
    }
  }

  tick() {
    const now = this.env.now();
    switch (this.phase) {
      case "ready": {
        const [a, b] = this.seats;
        if (a.connected && b.connected && a.ready && b.ready && a.sync && b.sync) {
          this.phase = "countdown";
          this.until = now + C.COUNTDOWN_MS * MS;
          this.headline = "Get ready";
          this.sub = this.game === "samurai" ? `Player ${this.nextAttacker()} attacks` : "";
        }
        break;
      }
      case "countdown":
        if (now >= this.until) this.startRound(now);
        break;
      case "round": {
        this.module!.onTick(now);
        const r = this.module!.result();
        if (r) this.finishRound(r, now);
        break;
      }
      case "result":
        if (now >= this.until) this.advance();
        break;
    }
  }

  snapshot(): LobbySnapshot {
    const round = this.phase === "round" ? this.module : null;
    const unit = this.game === "samurai" ? "points" : "wins";
    const warnings: string[] = [];
    this.seats.forEach((s, i) => {
      if (!s.connected) return;
      if (!s.sync) warnings.push(`Player ${i + 1} not synced yet`);
      else if (s.sync.uncertaintyNs > C.SYNC_WARN_UNCERTAINTY_MS * MS) {
        warnings.push(`Player ${i + 1} clock sync is rough (±${(s.sync.uncertaintyNs / MS).toFixed(0)} ms)`);
      }
    });
    const away = this.seats.findIndex((s) => !s.connected) + 1;
    const paused = this.game !== null && this.phase === "ready" && away > 0;
    return {
      phase: this.phase,
      game: this.game,
      title: this.game ? TITLES[this.game] : "Switch-Lite",
      headline: paused ? `Player ${away} reconnecting…` : this.headline,
      sub: paused ? "Match paused. Scores are kept." : this.sub,
      scoreUnit: unit,
      scores: [...(unit === "points" ? this.points : this.wins)] as Pair,
      players: [{ ...this.seats[0] }, { ...this.seats[1] }],
      cueAtNs: round instanceof QuickDraw ? round.cueScheduledNs : undefined,
      countdownEndNs: this.phase === "countdown" ? this.until : undefined,
      zen: round instanceof Zen
        ? {
            live: [round.live.get(1) ?? 0, round.live.get(2) ?? 0],
            endNs: this.roundStartNs + C.ZEN_DURATION_MS * MS,
            calmScale: C.ZEN_CALM_SCALE,
          }
        : undefined,
      attacker: this.game === "samurai" && (this.phase === "countdown" || this.phase === "round") ? this.attacker : undefined,
      speakerDelayMs: this.speakerDelayMs,
      warnings,
    };
  }

  phoneView(p: Player): PhoneView {
    const seat = this.seats[p - 1];
    const v: PhoneView = { type: "phone", mode: this.phase, player: p, text: "", game: this.game ?? undefined };
    const role = this.game === "samurai" ? (this.attacker === p ? "attacker" : "defender") : undefined;
    switch (this.phase) {
      case "menu":
        v.text = "Waiting for the operator";
        break;
      case "ready":
        v.text = seat.ready ? "Waiting for the other player" : "Tap Ready";
        v.sub = this.sub;
        v.ready = seat.ready;
        break;
      case "countdown":
        v.role = this.game === "samurai" ? (this.nextAttacker() === p ? "attacker" : "defender") : undefined;
        v.text = v.role === "attacker" ? "You attack. Swing when the round starts." : v.role === "defender" ? "You defend. Get ready to clap." : "Get ready";
        break;
      case "round":
        v.roundId = this.id;
        v.startNs = this.roundStartNs;
        v.role = role;
        if (this.game === "quickDraw") v.text = "Wait for the beep, then flick!";
        else if (this.game === "samurai") v.text = role === "attacker" ? "SWING!" : "Clap to catch the blade!";
        else {
          v.text = "Stand still";
          v.endNs = this.roundStartNs + C.ZEN_DURATION_MS * MS;
        }
        break;
      case "result":
        v.text = this.headline;
        v.sub = this.sub;
        break;
      case "match":
        v.text = this.matchWinner === p ? "You win!" : "You lose";
        break;
    }
    return v;
  }

  // --- internals ---

  private nextAttacker(): Player { return this.played % 2 === 0 ? 1 : 2; }

  private pick(game: Game) {
    this.game = game;
    this.wins = [0, 0];
    this.points = [0, 0];
    this.played = 0;
    this.matchWinner = null;
    this.undo = null;
    this.goReady("");
  }

  private toMenu() {
    this.phase = "menu";
    this.game = null;
    this.module = null;
    this.matchWinner = null;
    this.headline = "Pick a game";
    this.sub = "1 Quick Draw   2 Samurai   3 Zen";
  }

  private goReady(note: string) {
    this.phase = "ready";
    this.module = null;
    this.replaying = false;
    for (const s of this.seats) s.ready = false;
    this.headline = `${TITLES[this.game!]}: round ${this.played + 1}`;
    this.sub = note || "Both players tap Ready";
  }

  private startRound(now: number) {
    this.id++;
    this.roundStartNs = now;
    this.attacker = this.nextAttacker();
    this.module = this.game === "quickDraw" ? new QuickDraw() : this.game === "samurai" ? new Samurai() : new Zen();
    this.module.init({
      nowNs: now,
      random: this.env.random,
      speakerDelayNs: this.speakerDelayMs * MS,
      attacker: this.attacker,
    });
    this.phase = "round";
    this.headline = this.game === "samurai" ? `Player ${this.attacker} attacks` : TITLES[this.game!];
    this.sub = "";
  }

  private finishRound(r: RoundResult, now: number) {
    this.env.log?.(`judged ${this.game} round ${this.id}: ${JSON.stringify(r)}`);
    const resultMs = this.game === "quickDraw" ? C.QUICKDRAW_RESULT_MS : C.RESULT_MS;
    this.cueMs = this.module instanceof QuickDraw ? (this.module.cueScheduledNs - this.roundStartNs) / MS + this.speakerDelayMs : null;
    this.phase = "result";
    this.module = null;
    this.replaying = r.type === "replay";
    if (r.type === "replay") {
      this.until = now + (this.game === "quickDraw" ? resultMs : C.REPLAY_MS) * MS;
      this.headline = r.by
        ? `${r.reason === "false start" ? "False start" : r.reason === "no swing" ? "No swing" : "Replay"}: Player ${r.by}`
        : r.reason === "nobody hit" ? "Draw: nobody hit" : `Replay: ${r.reason}`;
      this.sub = "Same round again";
      return;
    }
    this.undo = { wins: [...this.wins], points: [...this.points], played: this.played };
    this.played++;
    this.until = now + resultMs * MS;
    const shot = (p: 1 | 2) => {
      const ms = r.type === "win" ? r.detail[`p${p}Ms`] : undefined;
      const deg = r.type === "win" ? r.detail[`p${p}Deg`] : undefined;
      if (ms === undefined) return "no shot";
      const angle = deg === undefined ? "" : ` (${Math.abs(deg).toFixed(0)}° from level)`;
      return r.type === "win" && r.detail[`p${p}Miss`] ? `missed${angle}` : `${ms.toFixed(0)} ms${angle}`;
    };
    if (r.type === "points") {
      this.points[r.player - 1] += r.points;
      this.matchWinner = samuraiWinner(this.points, this.played);
      this.headline = `Player ${r.player} scores ${r.points}`;
      this.sub = `Clap was ${r.detail.gapMs.toFixed(0)} ms from the swing`;
      return;
    }
    this.wins[r.winner - 1]++;
    this.matchWinner = this.wins[r.winner - 1] >= C.WINS_NEEDED ? r.winner : null;
    if (this.game === "quickDraw") {
      this.headline = `Player ${r.winner} wins the round`;
      this.sub = `Player 1: ${shot(1)}   Player 2: ${shot(2)}`;
    } else {
      this.headline = `Player ${r.winner} is calmest`;
      this.sub = `Motion: Player 1 ${r.detail.p1.toFixed(1)}   Player 2 ${r.detail.p2.toFixed(1)}`;
    }
  }

  private advance() {
    if (!this.replaying && this.matchWinner) {
      this.phase = "match";
      this.headline = `Player ${this.matchWinner} wins ${TITLES[this.game!]}!`;
      this.sub = this.game === "samurai" ? `${this.points[0]} to ${this.points[1]} points` : `${this.wins[0]} to ${this.wins[1]} rounds`;
      return;
    }
    this.goReady("");
  }
}


