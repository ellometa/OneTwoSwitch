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
    };

export type ServerMessage = { type: "pong"; id: number; t1: number; t2: number; t3: number };
