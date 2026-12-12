/**
 * The 1€ filter (Casiez, Roussel & Vogel, CHI 2012): a low-pass filter whose cutoff
 * rises with speed. Slow movement → strong smoothing (no jitter); fast movement → little
 * smoothing (no lag). https://doi.org/10.1145/2207676.2208639
 *
 * We use it to steady landmarks before recognition, which removes many jitter-driven
 * false triggers. Time is always passed in (milliseconds), so it is easy to test.
 */
import { LANDMARK_COUNT, type Point3 } from './landmarks';

function alpha(dtSeconds: number, cutoffHz: number): number {
  const r = 2 * Math.PI * cutoffHz * dtSeconds;
  return r / (r + 1);
}

export interface OneEuroOptions {
  /** Minimum cutoff (Hz). Lower = less jitter when still. */
  minCutoff: number;
  /** Speed coefficient. Higher = less lag when moving fast. */
  beta: number;
  /** Cutoff for the speed estimate (Hz). */
  dCutoff: number;
  /** After a gap longer than this (ms), restart instead of smoothing across the gap. */
  resetAfterMs: number;
}

export const DEFAULT_ONE_EURO: OneEuroOptions = {
  minCutoff: 1.5,
  beta: 8,
  dCutoff: 1,
  resetAfterMs: 150,
};

export class OneEuroFilter {
  private value: number | null = null;
  private derivative = 0;
  private lastTime: number | null = null;

  constructor(private readonly options: OneEuroOptions = DEFAULT_ONE_EURO) {}

  filter(x: number, timeMs: number): number {
    const last = this.lastTime;
    this.lastTime = timeMs;
    if (
      this.value === null ||
      last === null ||
      timeMs - last > this.options.resetAfterMs ||
      timeMs <= last
    ) {
      this.value = x;
      this.derivative = 0;
      return x;
    }
    const dt = (timeMs - last) / 1000;
    const rawDerivative = (x - this.value) / dt;
    this.derivative += alpha(dt, this.options.dCutoff) * (rawDerivative - this.derivative);
    const cutoff = this.options.minCutoff + this.options.beta * Math.abs(this.derivative);
    this.value += alpha(dt, cutoff) * (x - this.value);
    return this.value;
  }

  reset(): void {
    this.value = null;
    this.derivative = 0;
    this.lastTime = null;
  }
}

/** One 1€ filter per coordinate of the 21 landmarks. */
export class LandmarkSmoother {
  private readonly filters: OneEuroFilter[];

  constructor(options: OneEuroOptions = DEFAULT_ONE_EURO) {
    this.filters = Array.from({ length: LANDMARK_COUNT * 3 }, () => new OneEuroFilter(options));
  }

  smooth(points: readonly Point3[], timeMs: number): Point3[] {
    return points.map((p, i) => ({
      x: (this.filters[i * 3] as OneEuroFilter).filter(p.x, timeMs),
      y: (this.filters[i * 3 + 1] as OneEuroFilter).filter(p.y, timeMs),
      z: (this.filters[i * 3 + 2] as OneEuroFilter).filter(p.z, timeMs),
    }));
  }

  reset(): void {
    for (const f of this.filters) f.reset();
  }
}
