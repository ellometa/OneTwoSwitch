// Source of truth for messages. Mirrored by hand in the Kotlin app (net/SyncClient.kt, GameRunner.kt).
// All times are integer nanoseconds on a monotonic clock. Server time counts from
// server start, so it stays well inside JSON's exact-integer range.
import type { Player, Seat } from "./games/types.ts";

export type Game = "quickDraw" | "samurai" | "zen";
export type Phase = "menu" | "ready" | "countdown" | "round" | "result" | "match";

export interface SyncInfo {
  device: string;
  offsetNs: number;
  bestRttNs: number;
  jitterNs: number;
  uncertaintyNs: number;
  atNs: number; // server time of the report
}

export type CommandMessage =
  | { type: "command"; cmd: "pick"; game: Game }
  | { type: "command"; cmd: "continue" | "restart" | "menu" }
  | { type: "command"; cmd: "speaker"; deltaMs: number };

export type ClientMessage =
  | { type: "ping"; id: number; t1: number }
  | { type: "hello"; role: "phone" | "lobby"; player?: Seat; client?: string } // player: seat to take back after a reconnect; client: which app run is asking
  | { type: "ready" }
  | CommandMessage
  | {
      type: "syncReport";
      device: string;
      offsetNs: number;
      bestRttNs: number;
      jitterNs: number;
      uncertaintyNs: number;
    }
  // step 2: scheduled-action test
  | { type: "acted"; atNs: number; actedNs: number } // both in server time
  | { type: "sensorCheck"; deltaNs: number; rateHz: number }
  // detected events and dev-mode traces
  | {
      type: "input";
      game: string;
      kind: string; // flick | swing | clap | motion | final
      phoneTimeNs: number;
      serverTimeNs: number;
      round: number; // the roundId from the phone message
      value?: number;
    }
  // Quick Draw motion replay, sent once when the round ends. t is ms from the round start, in server time.
  // elevationDeg: which way the top edge points, -90 hanging straight down, 0 level, 90 straight up.
  | { type: "replay"; round: number; samples: [t: number, spinRadS: number, elevationDeg: number][]; events: ReplayEvent[] }
  | { type: "trace"; rows: [sensor: string, phoneTimeNs: number, x: number, y: number, z: number][] };

export interface ReplayEvent { kind: "flick" | "button"; t: number; deg?: number } // deg: barrel above level at the press

/** What the big screen shows. */
export interface LobbySnapshot {
  phase: Phase;
  game: Game | null;
  title: string;
  rule: string; // how to play, shown before a round
  headline: string;
  sub: string;
  scoreUnit: "wins" | "points";
  scores: [number, number]; // for the pair, left then right
  players: PlayerView[]; // by seat: index 0 is seat 1
  pair: [Seat, Seat]; // who plays now, left then right
  watching: Seat[]; // connected seats sitting this one out
  series: { index: number; total: number; done: boolean }; // round-robin progress; done = final screen
  cueAtNs?: number; // Quick Draw: server time to play the beep
  countdownEndNs?: number;
  zen?: { live: [number, number]; endNs: number; calmScale: number };
  attacker?: Seat;
  speakerDelayMs: number;
  warnings: string[];
}
export interface PlayerView { connected: boolean; ready: boolean; sync?: SyncInfo }

/** What one phone shows and does. */
export interface PhoneView {
  type: "phone";
  mode: Phase | "watch"; // watch: this phone sits this game out
  player: Seat;
  text: string;
  sub?: string;
  ready?: boolean;
  game?: Game;
  roundId?: number;
  role?: "attacker" | "defender";
  startNs?: number;
  endNs?: number;
}

export type ServerMessage =
  | { type: "pong"; id: number; t1: number; t2: number; t3: number }
  | { type: "scheduled"; action: "flash"; atNs: number }
  | { type: "assigned"; player: Seat }
  | { type: "full" }
  | { type: "state"; snapshot: LobbySnapshot }
  | { type: "replay"; player: Seat; round: number; cueMs: number | null; coneDeg: number; samples: number[][]; events: ReplayEvent[] } // to lobbies
  | PhoneView;
