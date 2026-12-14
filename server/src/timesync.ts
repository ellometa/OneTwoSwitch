import type { ClientMessage, ServerMessage } from "./protocol.ts";
import { SYNC_KEEP_FRACTION } from "./games/config.ts";

const start = process.hrtime.bigint();
export const serverNowNs = (): number => Number(process.hrtime.bigint() - start);

export function pong(ping: Extract<ClientMessage, { type: "ping" }>, t2: number): ServerMessage {
  return { type: "pong", id: ping.id, t1: ping.t1, t2, t3: serverNowNs() };
}

export interface Sample { t1: number; t2: number; t3: number; t4: number }

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** server_time = phone_time + offsetNs. Same math as SyncMath.kt on the phone. */
export function estimateOffset(samples: Sample[]) {
  if (samples.length === 0) throw new Error("no samples");
  const all = samples
    .map(({ t1, t2, t3, t4 }) => ({
      offset: (t2 - t1 + (t3 - t4)) / 2,
      rtt: t4 - t1 - (t3 - t2),
    }))
    .sort((a, b) => a.rtt - b.rtt);
  const kept = all.slice(0, Math.max(1, Math.round(all.length * SYNC_KEEP_FRACTION)));
  const offsets = kept.map((s) => s.offset);
  const bestRttNs = all[0].rtt;
  const mean = all.reduce((sum, s) => sum + s.rtt, 0) / all.length;
  return {
    offsetNs: median(offsets),
    bestRttNs,
    jitterNs: Math.sqrt(all.reduce((sum, s) => sum + (s.rtt - mean) ** 2, 0) / all.length),
    uncertaintyNs: bestRttNs / 2 + (Math.max(...offsets) - Math.min(...offsets)),
  };
}
