import { describe, expect, it } from "vitest";
import { estimateOffset, type Sample } from "../src/timesync.ts";

const MS = 1e6;
const OFFSET = 5000 * MS; // server = phone + OFFSET

/** One exchange with the given one-way delays in ms. */
function exchange(t1: number, upMs: number, downMs: number): Sample {
  const t2 = t1 + upMs * MS + OFFSET;
  const t3 = t2 + 0.1 * MS;
  return { t1, t2, t3, t4: t3 - OFFSET + downMs * MS };
}

// Small deterministic generator so failures repeat.
function random(seed: number) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

describe("estimateOffset", () => {
  it("is exact when delay is symmetric", () => {
    const r = estimateOffset([exchange(0, 3, 3)]);
    expect(r.offsetNs).toBe(OFFSET);
    expect(r.bestRttNs).toBe(6 * MS);
    expect(r.uncertaintyNs).toBe(3 * MS);
  });

  it("is off by half the asymmetry, within the reported uncertainty", () => {
    const r = estimateOffset([exchange(0, 8, 2)]);
    expect(r.offsetNs - OFFSET).toBe(3 * MS);
    expect(Math.abs(r.offsetNs - OFFSET)).toBeLessThanOrEqual(r.uncertaintyNs);
  });

  it("filters out jitter spikes", () => {
    const rand = random(42);
    const samples = Array.from({ length: 50 }, (_, i) => {
      const spike = () => (rand() < 0.3 ? rand() * 80 : rand() * 3);
      return exchange(i * 20 * MS, 2 + spike(), 2 + spike());
    });
    const r = estimateOffset(samples);
    expect(Math.abs(r.offsetNs - OFFSET)).toBeLessThan(2 * MS);
  });

  it("rejects an empty sample list", () => {
    expect(() => estimateOffset([])).toThrow();
  });
});
