import { expect, it, vi } from "vitest";
import { delayedQueue } from "../src/fakeDelay.ts";

it("keeps message order despite random delays", () => {
  vi.useFakeTimers();
  const queue = delayedQueue(50);
  const seen: number[] = [];
  for (let i = 0; i < 20; i++) queue(() => seen.push(i));
  vi.runAllTimers();
  vi.useRealTimers();
  expect(seen).toEqual([...Array(20).keys()]);
});
