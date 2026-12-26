import * as C from "./games/config.ts";
import { QuickDraw } from "./games/quickDraw.ts";
import { Samurai, samuraiWinner } from "./games/samurai.ts";
import { Zen } from "./games/zen.ts";
import { MS, type GameModule, type InputEvent, type Player, type RoundResult, type Seat } from "./games/types.ts";
import type { CommandMessage, Game, LobbySnapshot, Phase, PhoneView, PlayerView, SyncInfo } from "./protocol.ts";

const TITLES: Record<Game, string> = { quickDraw: "Quick Draw", samurai: "Samurai", zen: "Zen" };
const SEAT_COUNT = 3;
const RULES: Record<Game, string> = {
  quickDraw: "Hang the phone down. On the beep, raise it level and press a volume button.",
  samurai: "The attacker swings the phone. The defender claps to catch the blade.",
  zen: "Stand as still as you can for 20 seconds. Least movement wins.",
};
type Pair = [number, number];
type SeatPair = [Seat, Seat];

export interface RefereeEnv {
  now(): number; // server time, ns
  random(): number;
  log?(line: string): void;
  onSpeakerChange?(ms: number): void;
}

/**
 * Match flow, rounds and scores. Pure logic: time and randomness come in through env.
 * Up to 3 phones sit in fixed seats. Two play at a time; with 3 phones every pair plays once (round-robin).
 * Game modules only see slots 1 and 2, the two seats currently playing.
 */
export class Referee {
  private phase: Phase = "menu";
  private game: Game | null = null;
  private seats: PlayerView[] = Array.from({ length: SEAT_COUNT }, () => ({ connected: false, ready: false }));
  private pairs: SeatPair[] = [];
  private pairIndex = 0;
  private slots: SeatPair = [1, 2];
  private standings: number[] = [0, 0, 0]; // matches won in this round-robin, by seat
  private seriesDone = false;
  private wins: Pair = [0, 0];
  private points: Pair = [0, 0];
  private played = 0; // rounds that counted in this match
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
  private sub = "";

  constructor(private env: RefereeEnv, private speakerDelayMs = 0) {}

  roundId() { return this.id; }
  lastCueMs() { return this.cueMs; }
  currentPhase() { return this.phase; }

  private slotOf(seat: Seat): Player | undefined {
    return this.slots[0] === seat ? 1 : this.slots[1] === seat ? 2 : undefined;
  }
  private seatOf(slot: Player): Seat { return this.slots[slot - 1]; }
  private name(slot: Player) { return `Player ${this.seatOf(slot)}`; }
  private inSeries() { return this.game !== null; }

  setConnected(seat: Seat, on: boolean) {
    const s = this.seats[seat - 1];
    s.connected = on;
    s.sync = undefined; // a new connection must sync again
    s.ready = false;
    if (!this.inSeries() || !this.slotOf(seat)) return; // a phone sitting out disturbs nobody
    // Whenever a player joins or leaves, the round starts over and both players tap Ready again. Scores stay.
    for (const slot of [1, 2] as const) this.seats[this.seatOf(slot) - 1].ready = false;
    if (this.phase === "countdown" || this.phase === "round") this.goReady(`Player ${seat} ${on ? "reconnected" : "disconnected"}. Round restarts.`);
  }

  setSync(seat: Seat, sync: SyncInfo) { this.seats[seat - 1].sync = sync; }

  ready(seat: Seat) {
    if (this.phase === "ready" && this.slotOf(seat)) this.seats[seat - 1].ready = true;
  }

  input(seat: Seat, e: Omit<InputEvent, "player">) {
    const slot = this.slotOf(seat);
    if (this.phase === "round" && slot) this.module?.onInput({ ...e, player: slot });
  }

  command(c: CommandMessage) {
    switch (c.cmd) {
      case "pick":
        if (this.phase === "menu" && Object.hasOwn(TITLES, c.game)) this.pick(c.game);
        break;
      case "continue":
        if (this.phase === "result") this.advance();
        else if (this.phase === "match") this.afterMatch();
        break;
      case "restart":
        if (this.phase === "countdown" || this.phase === "round" || this.phase === "result") {
          if (this.undo) ({ wins: this.wins, points: this.points, played: this.played } = this.undo);
          this.undo = null;
          this.matchWinner = null;
          this.goReady("Round restarted.");
        }
        break;
      case "menu":
        this.toMenu(); // works from any screen: the way out when something looks stuck
        break;
      case "speaker":
        if (!Number.isFinite(c.deltaMs)) break; // NaN would be saved to the calibration file
        this.speakerDelayMs = Math.min(C.SPEAKER_DELAY_MAX_MS, Math.max(0, this.speakerDelayMs + c.deltaMs));
        this.env.onSpeakerChange?.(this.speakerDelayMs);
        break;
    }
  }

  tick() {
    const now = this.env.now();
    switch (this.phase) {
      case "ready": {
        const [a, b] = this.slots.map((s) => this.seats[s - 1]);
        if (a.connected && b.connected && a.ready && b.ready && a.sync && b.sync) {
          this.phase = "countdown";
          this.until = now + C.COUNTDOWN_MS * MS;
          this.headline = "Get ready";
          this.sub = this.game === "samurai" ? `${this.name(this.nextAttacker())} attacks` : "";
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
    const away = this.slots.find((s) => !this.seats[s - 1].connected);
    const paused = this.inSeries() && this.phase === "ready" && away !== undefined;
    const watching = this.inSeries()
      ? ([1, 2, 3] as const).filter((s) => this.seats[s - 1].connected && !this.slotOf(s))
      : [];
    return {
      phase: this.phase,
      game: this.game,
      title: this.game ? TITLES[this.game] : "Switch-Lite",
      rule: this.game && (this.phase === "ready" || this.phase === "countdown") ? RULES[this.game] : "",
      headline: paused ? `Player ${away} reconnecting…` : this.headline,
      sub: paused ? "Match paused. Scores are kept." : this.sub,
      scoreUnit: unit,
      scores: [...(unit === "points" ? this.points : this.wins)] as Pair,
      players: this.seats.map((s) => ({ ...s })),
      pair: [...this.slots] as SeatPair,
      watching,
      series: { index: this.pairIndex, total: Math.max(1, this.pairs.length), done: this.seriesDone },
      cueAtNs: round instanceof QuickDraw ? round.cueScheduledNs : undefined,
      countdownEndNs: this.phase === "countdown" ? this.until : undefined,
      zen: round instanceof Zen
        ? {
            live: [round.live.get(1) ?? 0, round.live.get(2) ?? 0],
            endNs: this.roundStartNs + C.ZEN_DURATION_MS * MS,
            calmScale: C.ZEN_CALM_SCALE,
          }
        : undefined,
      attacker: this.game === "samurai" && (this.phase === "countdown" || this.phase === "round") ? this.seatOf(this.attacker) : undefined,
      speakerDelayMs: this.speakerDelayMs,
      warnings,
    };
  }

  phoneView(seat: Seat): PhoneView {
    const s = this.seats[seat - 1];
    const slot = this.slotOf(seat);
    const v: PhoneView = { type: "phone", mode: this.phase, player: seat, text: "", game: this.game ?? undefined };
    if (this.inSeries() && !slot && this.phase !== "menu") {
      v.mode = "watch";
      v.text = `Watching: Player ${this.slots[0]} vs Player ${this.slots[1]}`;
      v.sub = this.headline;
      return v;
    }
    const role = this.game === "samurai" && slot ? (this.attacker === slot ? "attacker" : "defender") : undefined;
    switch (this.phase) {
      case "menu":
        v.text = "You are in!";
        v.sub = "Pick a game on the big screen.";
        break;
      case "ready":
        v.text = s.ready ? "Waiting for the other player" : "Tap Ready";
        v.sub = RULES[this.game!];
        if (this.game === "samurai") v.sub = this.nextAttacker() === slot ? "You attack: swing the phone like a sword." : "You defend: clap as the blade comes.";
        v.ready = s.ready;
        break;
      case "countdown":
        v.role = this.game === "samurai" ? (this.nextAttacker() === slot ? "attacker" : "defender") : undefined;
        v.text = v.role === "attacker" ? "You attack. Swing when the round starts." : v.role === "defender" ? "You defend. Get ready to clap." : "Get ready";
        break;
      case "round":
        v.roundId = this.id;
        v.startNs = this.roundStartNs;
        v.role = role;
        if (this.game === "quickDraw") v.text = "Wait for the beep, then shoot!";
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
        v.text = this.seriesDone && this.pairs.length > 1 ? this.headline : this.matchWinner === slot ? "You win!" : "You lose";
        v.sub = "The next game is picked on the big screen.";
        if (this.pairs.length > 1 && !this.seriesDone) v.sub = "Stay close: the next match starts soon.";
        break;
    }
    return v;
  }

  // --- internals ---

  private nextAttacker(): Player { return this.played % 2 === 0 ? 1 : 2; }

  /** Every pair of connected phones once. With fewer than two connected, wait for seats 1 and 2. */
  private makePairs(): SeatPair[] {
    const here = ([1, 2, 3] as const).filter((s) => this.seats[s - 1].connected);
    if (here.length < 2) return [[1, 2]];
    const pairs: SeatPair[] = [];
    for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++) pairs.push([here[i], here[j]]);
    return pairs;
  }

  private pick(game: Game) {
    this.game = game;
    this.pairs = this.makePairs();
    this.standings = [0, 0, 0];
    this.seriesDone = false;
    this.startPair(0);
  }

  private startPair(i: number) {
    this.pairIndex = i;
    this.slots = this.pairs[i];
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
    this.pairs = [];
    this.seriesDone = false;
    this.headline = "Pick a game";
    this.sub = "";
  }

  private goReady(note: string) {
    this.phase = "ready";
    this.module = null;
    this.replaying = false;
    for (const s of this.seats) s.ready = false;
    this.headline = `${TITLES[this.game!]}: round ${this.played + 1}`;
    this.sub = note || (this.pairs.length > 1 ? `Player ${this.slots[0]} vs Player ${this.slots[1]}` : ""); // "tap Ready" is the screens' own next-step line
  }

  private startRound(now: number) {
    this.id++;
    this.undo = null;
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
    this.headline = this.game === "samurai" ? `${this.name(this.attacker)} attacks` : TITLES[this.game!];
    this.sub = "";
  }

  private finishRound(r: RoundResult, now: number) {
    this.env.log?.(`judged ${this.game} round ${this.id} (seats ${this.slots.join(" vs ")}): ${JSON.stringify(r)}`);
    if (this.module instanceof Zen) {
      for (const p of this.module.suspicious()) this.env.log?.(`check: ${this.name(p)} final motion disagrees with the streamed values`);
    }
    const resultMs = this.game === "quickDraw" ? C.QUICKDRAW_RESULT_MS : C.RESULT_MS;
    this.cueMs = this.module instanceof QuickDraw ? (this.module.cueScheduledNs - this.roundStartNs) / MS + this.speakerDelayMs : null;
    this.phase = "result";
    this.module = null;
    this.replaying = r.type === "replay";
    if (r.type === "replay") {
      this.until = now + (this.game === "quickDraw" ? resultMs : C.REPLAY_MS) * MS;
      this.headline = r.by
        ? `${r.reason === "false start" ? "False start" : r.reason === "no swing" ? "No swing" : "Replay"}: ${this.name(r.by)}`
        : r.reason === "nobody hit" ? "Draw: nobody hit" : `Replay: ${r.reason}`;
      this.sub = "Same round again";
      return;
    }
    this.undo = { wins: [...this.wins], points: [...this.points], played: this.played };
    this.played++;
    this.until = now + resultMs * MS;
    const shot = (p: Player) => {
      const ms = r.type === "win" ? r.detail[`p${p}Ms`] : undefined;
      const deg = r.type === "win" ? r.detail[`p${p}Deg`] : undefined;
      if (ms === undefined) return "no shot";
      const angle = deg === undefined ? "" : ` (${Math.abs(deg).toFixed(0)}° from level)`;
      return r.type === "win" && r.detail[`p${p}Miss`] ? `missed${angle}` : `${ms.toFixed(0)} ms${angle}`;
    };
    if (r.type === "points") {
      this.points[r.player - 1] += r.points;
      this.matchWinner = samuraiWinner(this.points, this.played);
      this.headline = `${this.name(r.player)} scores ${r.points}`;
      this.sub = `Clap was ${r.detail.gapMs.toFixed(0)} ms from the swing`;
      return;
    }
    this.wins[r.winner - 1]++;
    this.matchWinner = this.wins[r.winner - 1] >= C.WINS_NEEDED ? r.winner : null;
    if (this.game === "quickDraw") {
      this.headline = `${this.name(r.winner)} wins the round`;
      this.sub = `${this.name(1)}: ${shot(1)}   ${this.name(2)}: ${shot(2)}`;
    } else {
      this.headline = `${this.name(r.winner)} is calmest`;
      this.sub = `Motion: ${this.name(1)} ${r.detail.p1.toFixed(1)}   ${this.name(2)} ${r.detail.p2.toFixed(1)}`;
    }
  }

  private advance() {
    if (!this.replaying && this.matchWinner) {
      this.phase = "match";
      this.standings[this.seatOf(this.matchWinner) - 1]++;
      this.headline = `${this.name(this.matchWinner)} wins ${TITLES[this.game!]}!`;
      this.sub = this.game === "samurai" ? `${this.points[0]} to ${this.points[1]} points` : `${this.wins[0]} to ${this.wins[1]} rounds`;
      this.seriesDone = this.pairs.length === 1;
      if (this.pairs.length > 1) this.sub += `. Next: ${this.pairIndex + 1 < this.pairs.length ? `Player ${this.pairs[this.pairIndex + 1].join(" vs Player ")}` : "standings"}`;
      return;
    }
    this.goReady("");
  }

  /** Space on a match result: the next pair, then the standings, then back to the menu. */
  private afterMatch() {
    if (this.seriesDone) return this.toMenu();
    if (this.pairIndex + 1 < this.pairs.length) return this.startPair(this.pairIndex + 1);
    this.seriesDone = true;
    const best = Math.max(...this.standings);
    const leaders = ([1, 2, 3] as const).filter((s) => this.standings[s - 1] === best);
    this.headline = leaders.length === 1 ? `Player ${leaders[0]} wins the round-robin!` : `Round-robin tied: ${leaders.map((s) => `Player ${s}`).join(", ")}`;
    this.sub = ([1, 2, 3] as const).filter((s) => this.pairs.some((p) => p.includes(s))).map((s) => `Player ${s}: ${this.standings[s - 1]}`).join("   ");
  }
}
