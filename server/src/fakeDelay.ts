/** Runs jobs after a random delay up to maxMs, keeping their order as TCP would. */
export function delayedQueue(maxMs: number) {
  let last = 0;
  return (job: () => void): void => {
    if (maxMs <= 0) return job();
    const now = performance.now();
    last = Math.max(last, now + Math.random() * maxMs);
    setTimeout(job, last - now);
  };
}
