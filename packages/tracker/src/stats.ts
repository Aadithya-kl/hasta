/** Small helpers for timing the frame loop. Pure, so they are easy to test. */

/**
 * MediaPipe's detectForVideo needs strictly increasing timestamps (in ms). `now` is
 * performance.now(), which can repeat within the timer's resolution, so bump it by 1 ms
 * when it does not move forward.
 */
export function nextTimestamp(previous: number, now: number): number {
  return now > previous ? now : previous + 1;
}

/** Frames per second, smoothed with an exponential moving average over frame intervals. */
export class FpsMeter {
  private last: number | null = null;
  private value = 0;

  /** @param smoothing weight of the newest interval, 0–1. Higher reacts faster. */
  constructor(private readonly smoothing = 0.1) {}

  /** Record a frame at `timestamp` (ms) and return the current estimate. */
  tick(timestamp: number): number {
    if (this.last !== null && timestamp > this.last) {
      const instant = 1000 / (timestamp - this.last);
      this.value =
        this.value === 0 ? instant : this.value + this.smoothing * (instant - this.value);
    }
    this.last = timestamp;
    return this.value;
  }

  reset(): void {
    this.last = null;
    this.value = 0;
  }
}
