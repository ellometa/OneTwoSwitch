// Source of truth for messages. Mirrored by hand in android/.../net/SyncClient.kt and web/index.html.
// All times are integer nanoseconds on a monotonic clock. Server time counts from
// server start, so it stays well inside JSON's exact-integer range.

export type ClientMessage =
  | { type: "ping"; id: number; t1: number }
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
  // step 3: detected events and dev-mode traces
  | {
      type: "input";
      game: string;
      kind: string;
      phoneTimeNs: number;
      serverTimeNs: number;
      round: number;
      value?: number;
    }
  | { type: "trace"; rows: [sensor: string, phoneTimeNs: number, x: number, y: number, z: number][] };

export type ServerMessage =
  | { type: "pong"; id: number; t1: number; t2: number; t3: number }
  | { type: "scheduled"; action: "flash"; atNs: number };
