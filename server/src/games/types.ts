/** A slot inside one game: who is on the left (1) and who on the right (2). Game modules only know slots. */
export type Player = 1 | 2;
/** A phone's fixed seat and colour. With 3 phones, two seats play at a time. */
export type Seat = 1 | 2 | 3;

/** A detected event, already in server time. */
export interface InputEvent { player: Player; kind: string; timeNs: number; value?: number }

export type RoundResult =
  | { type: "win"; winner: Player; detail: Record<string, number> }
  | { type: "points"; player: Player; points: number; detail: Record<string, number> }
  | { type: "replay"; reason: string; by?: Player };

export interface RoundContext {
  nowNs: number;
  random: () => number; // 0..1
  speakerDelayNs: number;
  attacker: Player; // Samurai only
}

/** One instance per round. Pure logic, no network code. */
export interface GameModule {
  init(ctx: RoundContext): void;
  onInput(event: InputEvent): void;
  onTick(nowNs: number): void;
  result(): RoundResult | null;
}

export const MS = 1e6;
export const other = (p: Player): Player => (p === 1 ? 2 : 1);
