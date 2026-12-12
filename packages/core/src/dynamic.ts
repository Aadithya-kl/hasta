/**
 * Dynamic gestures (swipes, circles): motion segmentation + dynamic time warping.
 *
 * 1. The MotionSegmenter watches the wrist speed. A "segment" starts when the hand
 *    starts moving and ends when it has been still for a moment.
 * 2. The segment is converted to frames relative to its start, in palm units
 *    (RFC 0001, section 8.3), the same shape as a recorded template.
 * 3. scoreDynamic() resamples the segment and each template to 32 points, scales the
 *    wrist path to a unit box (so small and large swipes look alike) and compares them
 *    with dynamic time warping (DTW), which tolerates different speeds.
 */
import { confidenceFromDistance, DYNAMIC_SIGMA, shapeDistance } from './confidence';
import { handAllowed, type Hand, type HandRule } from './landmarks';
import type { Score } from './static-recogniser';

/** One frame of a movement, relative to the first frame (same shape as a pack frame). */
export interface MotionFrame {
  /** ms since the first frame */
  t: number;
  /** wrist offset from the first frame, in palm units */
  wrist: [number, number, number];
  /** normalised hand shape, 63 numbers */
  landmarks: number[];
}

/** One live sample fed to the segmenter. */
export interface MotionSample {
  t: number;
  /** wrist in isotropic image coordinates */
  wrist: [number, number, number];
  /** palm size in the same units */
  palm: number;
  /** normalised hand shape */
  landmarks: number[];
}

export interface DynamicModel {
  id: string;
  handedness: HandRule;
  templates: ReadonlyArray<readonly MotionFrame[]>;
}

/** Points per resampled movement. */
export const RESAMPLE_POINTS = 32;
/** How much hand shape counts next to the wrist path in the DTW cost. */
export const SHAPE_WEIGHT = 0.15;
/** Sakoe-Chiba band: a point may only match points within this fraction of the sequence. */
export const DTW_BAND = 0.3;
/** Default minimum movement (palm units) before a segment is considered, at gesture size 1. */
export const BASE_MIN_EXTENT = 1.5;

// ---------------------------------------------------------------------------
// Converting and resampling
// ---------------------------------------------------------------------------

/** Turn raw samples into template-style frames (relative wrist, palm units, t from 0). */
export function samplesToFrames(samples: readonly MotionSample[]): MotionFrame[] {
  const first = samples[0];
  if (!first) return [];
  const meanPalm = samples.reduce((sum, s) => sum + s.palm, 0) / samples.length || 1;
  return samples.map((s) => ({
    t: Math.round(s.t - first.t),
    wrist: [
      (s.wrist[0] - first.wrist[0]) / meanPalm,
      (s.wrist[1] - first.wrist[1]) / meanPalm,
      (s.wrist[2] - first.wrist[2]) / meanPalm,
    ],
    landmarks: s.landmarks,
  }));
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

/** Resample to `n` frames evenly spaced in time (linear interpolation). */
export function resample(frames: readonly MotionFrame[], n = RESAMPLE_POINTS): MotionFrame[] {
  if (frames.length === 0) return [];
  const first = frames[0] as MotionFrame;
  const last = frames[frames.length - 1] as MotionFrame;
  const duration = last.t - first.t;
  const out: MotionFrame[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = first.t + (duration * i) / Math.max(1, n - 1);
    while (j < frames.length - 2 && (frames[j + 1] as MotionFrame).t < t) j++;
    const a = frames[j] as MotionFrame;
    const b = (frames[j + 1] ?? a) as MotionFrame;
    const span = b.t - a.t;
    const f = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 0;
    out.push({
      t,
      wrist: [
        lerp(a.wrist[0], b.wrist[0], f),
        lerp(a.wrist[1], b.wrist[1], f),
        lerp(a.wrist[2], b.wrist[2], f),
      ],
      landmarks: a.landmarks.map((v, k) => lerp(v, b.landmarks[k] as number, f)),
    });
  }
  return out;
}

/** Size of the wrist path: the longer side of its bounding box, in palm units. */
export function pathExtent(frames: readonly MotionFrame[]): number {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const f of frames) {
    minX = Math.min(minX, f.wrist[0]);
    maxX = Math.max(maxX, f.wrist[0]);
    minY = Math.min(minY, f.wrist[1]);
    maxY = Math.max(maxY, f.wrist[1]);
  }
  return frames.length ? Math.max(maxX - minX, maxY - minY) : 0;
}

interface Prepared {
  xy: Array<[number, number]>;
  shapes: number[][];
}

/** Resample and scale the wrist path so its bounding box's longer side is 1. */
export function prepare(frames: readonly MotionFrame[]): Prepared {
  const r = resample(frames);
  const extent = pathExtent(r) || 1;
  const x0 = r[0]?.wrist[0] ?? 0;
  const y0 = r[0]?.wrist[1] ?? 0;
  return {
    xy: r.map((f) => [(f.wrist[0] - x0) / extent, (f.wrist[1] - y0) / extent]),
    shapes: r.map((f) => f.landmarks),
  };
}

// ---------------------------------------------------------------------------
// Dynamic time warping
// ---------------------------------------------------------------------------

/**
 * Classic DTW with a Sakoe-Chiba band. Returns the total cost of the cheapest
 * alignment divided by the sequence length, so it does not grow with length.
 */
export function dtw(
  n: number,
  m: number,
  cost: (i: number, j: number) => number,
  band = DTW_BAND,
): number {
  if (n === 0 || m === 0) return Infinity;
  const w = Math.max(Math.ceil(Math.max(n, m) * band), Math.abs(n - m));
  let prev = new Float64Array(m + 1).fill(Infinity);
  let cur = new Float64Array(m + 1).fill(Infinity);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    cur.fill(Infinity);
    const jStart = Math.max(1, Math.round((i * m) / n) - w);
    const jEnd = Math.min(m, Math.round((i * m) / n) + w);
    for (let j = jStart; j <= jEnd; j++) {
      const best = Math.min(prev[j] as number, cur[j - 1] as number, prev[j - 1] as number);
      cur[j] = cost(i - 1, j - 1) + best;
    }
    [prev, cur] = [cur, prev];
  }
  return (prev[m] as number) / Math.max(n, m);
}

/** DTW cost between two prepared movements. */
export function movementCost(a: Prepared, b: Prepared): number {
  return dtw(a.xy.length, b.xy.length, (i, j) => {
    const pa = a.xy[i] as [number, number];
    const pb = b.xy[j] as [number, number];
    const path = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
    return path + SHAPE_WEIGHT * shapeDistance(a.shapes[i] as number[], b.shapes[j] as number[]);
  });
}

/** Precomputes prepared templates so live scoring is cheap. */
export class DynamicRecogniser {
  private readonly prepared: Array<{ id: string; handedness: HandRule; templates: Prepared[] }>;

  constructor(models: readonly DynamicModel[]) {
    this.prepared = models
      .filter((m) => m.templates.length > 0)
      .map((m) => ({ id: m.id, handedness: m.handedness, templates: m.templates.map(prepare) }));
  }

  get size(): number {
    return this.prepared.length;
  }

  /** Score a movement against every gesture that accepts this hand. Best first. */
  score(frames: readonly MotionFrame[], hand: Hand): Score[] {
    if (frames.length < 2) return [];
    const live = prepare(frames);
    const scores: Score[] = [];
    for (const model of this.prepared) {
      if (!handAllowed(model.handedness, hand)) continue;
      let best = Infinity;
      for (const t of model.templates) best = Math.min(best, movementCost(live, t));
      scores.push({
        id: model.id,
        distance: best,
        confidence: confidenceFromDistance(best, DYNAMIC_SIGMA),
      });
    }
    return scores.sort((a, b) => a.distance - b.distance);
  }
}

// ---------------------------------------------------------------------------
// Motion segmentation
// ---------------------------------------------------------------------------

export interface SegmenterOptions {
  /** Start a segment when the wrist moves faster than this (palm units per second). */
  startSpeed: number;
  /** The segment ends once speed stays below this… */
  stopSpeed: number;
  /** …for this long (ms). */
  stopHoldMs: number;
  /** Ignore movements shorter than this (ms). */
  minDurationMs: number;
  /** Give up on movements longer than this (ms). */
  maxDurationMs: number;
  /** Frames kept from before the start, so the beginning of the motion is not lost. */
  preRoll: number;
}

export const DEFAULT_SEGMENTER: SegmenterOptions = {
  startSpeed: 3.0,
  stopSpeed: 1.5,
  stopHoldMs: 120,
  minDurationMs: 120,
  maxDurationMs: 2500,
  preRoll: 2,
};

/** A gap between samples longer than this (ms) starts afresh instead of looking like a jump. */
export const MAX_GAP_MS = 250;

/** Speed is measured over this window (ms). */
export const SPEED_WINDOW_MS = 100;

export type SegmenterState = 'still' | 'moving';

/** Splits a stream of samples into separate movements. */
export class MotionSegmenter {
  private history: MotionSample[] = [];
  private segment: MotionSample[] | null = null;
  private slowSince: number | null = null;
  private speedValue = 0;
  /** Recent samples used to measure speed over SPEED_WINDOW_MS. */
  private window: MotionSample[] = [];

  constructor(private readonly options: SegmenterOptions = DEFAULT_SEGMENTER) {}

  /**
   * Speed = distance travelled over the last ~100 ms. Measuring over a window rather than
   * between two frames cancels out tracker jitter, which would otherwise look like motion.
   */
  private updateSpeed(sample: MotionSample): void {
    const last = this.window[this.window.length - 1];
    if (last && sample.t <= last.t) return;
    this.window.push(sample);
    while (
      this.window.length > 2 &&
      sample.t - (this.window[1] as MotionSample).t >= SPEED_WINDOW_MS
    ) {
      this.window.shift();
    }
    const oldest = this.window[0] as MotionSample;
    const dt = (sample.t - oldest.t) / 1000;
    if (dt <= 0 || sample.palm <= 0) {
      this.speedValue = 0;
      return;
    }
    const d = Math.hypot(sample.wrist[0] - oldest.wrist[0], sample.wrist[1] - oldest.wrist[1]);
    this.speedValue = d / sample.palm / dt;
  }

  get state(): SegmenterState {
    return this.segment ? 'moving' : 'still';
  }

  /** Smoothed wrist speed in palm units per second. */
  get speed(): number {
    return this.speedValue;
  }

  /** Feed one sample. Returns a finished movement (as raw samples) or null. */
  push(sample: MotionSample): MotionSample[] | null {
    const lastT = this.window[this.window.length - 1]?.t;
    if (lastT !== undefined && sample.t - lastT > MAX_GAP_MS) this.cancel();
    this.updateSpeed(sample);
    this.history.push(sample);
    if (this.history.length > this.options.preRoll + 1) this.history.shift();

    if (!this.segment) {
      if (this.speedValue > this.options.startSpeed) {
        this.segment = [...this.history];
        this.slowSince = null;
      }
      return null;
    }

    this.segment.push(sample);
    const first = this.segment[0] as MotionSample;
    if (sample.t - first.t > this.options.maxDurationMs) {
      this.cancel();
      return null;
    }
    if (this.speedValue < this.options.stopSpeed) {
      this.slowSince ??= sample.t;
      if (sample.t - this.slowSince >= this.options.stopHoldMs) {
        const done = this.segment;
        this.segment = null;
        this.slowSince = null;
        return sample.t - first.t >= this.options.minDurationMs ? done : null;
      }
    } else {
      this.slowSince = null;
    }
    return null;
  }

  /** Forget everything (for example when the hand leaves the picture). */
  cancel(): void {
    this.segment = null;
    this.slowSince = null;
    this.history = [];
    this.window = [];
    this.speedValue = 0;
  }
}

/** Minimum movement size in palm units for a given gesture-size setting. */
export function minExtentFor(gestureSize: number): number {
  return BASE_MIN_EXTENT * gestureSize;
}
