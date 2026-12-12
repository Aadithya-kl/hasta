/** Shared helpers for core tests (not exported from the package). */
import { LM, type TrackerFrame } from './landmarks';
import { normaliseShape, palmSize } from './normalise';
import { MotionSegmenter, samplesToFrames, type MotionFrame } from './dynamic';
import { LandmarkSmoother } from './one-euro';
import type { EngineGesture } from './engine';
import {
  movementFrames,
  POSES,
  sampleHand,
  type PathFn,
  type Pose,
} from './testing/synthetic-hand';

export function shapeOf(points: ReturnType<typeof sampleHand>): number[] {
  const s = normaliseShape(points, 'right', { mirror: true });
  if (!s) throw new Error('degenerate hand');
  return s;
}

export function staticTemplates(pose: Pose, random: () => number, n = 3): number[][] {
  return Array.from({ length: n }, () => shapeOf(sampleHand({ pose, random, jitter: 0.5 })));
}

/**
 * Run frames through the same path the Engine uses (1€ smoothing, then the segmenter)
 * and return the last completed movement.
 */
export function recordMovement(frames: TrackerFrame[]): MotionFrame[] {
  const seg = new MotionSegmenter();
  const smoother = new LandmarkSmoother();
  let out: MotionFrame[] | null = null;
  for (const f of frames) {
    const h = f.hands[0];
    if (!h) continue;
    const points = smoother.smooth(h.points, f.timestamp);
    const w = points[LM.WRIST]!;
    const done = seg.push({
      t: f.timestamp,
      wrist: [w.x, w.y, w.z],
      palm: palmSize(points),
      landmarks: shapeOf(points),
    });
    if (done) out = samplesToFrames(done);
  }
  if (!out) throw new Error('no movement recorded');
  return out;
}

export function dynamicTemplates(path: PathFn, random: () => number): MotionFrame[][] {
  return [500, 650, 800].map((durationMs) =>
    recordMovement(movementFrames({ path, durationMs, random })),
  );
}

export function staticGesture(
  id: string,
  pose: Pose,
  random: () => number,
  extra: Partial<EngineGesture> = {},
): EngineGesture {
  return {
    id,
    kind: 'static',
    handedness: 'any',
    threshold: 0.7,
    cooldownMs: 1000,
    holdMs: 200,
    repeat: false,
    staticTemplates: staticTemplates(pose, random),
    ...extra,
  };
}

export function dynamicGesture(
  id: string,
  path: PathFn,
  random: () => number,
  extra: Partial<EngineGesture> = {},
): EngineGesture {
  return {
    id,
    kind: 'dynamic',
    handedness: 'any',
    threshold: 0.6,
    cooldownMs: 800,
    holdMs: 0,
    repeat: false,
    dynamicTemplates: dynamicTemplates(path, random),
    ...extra,
  };
}

export { POSES };
