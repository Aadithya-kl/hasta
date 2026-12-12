/**
 * Recording helpers. They listen to tracked frames and turn them into templates using
 * exactly the same normalisation as recognition, so a new gesture works immediately.
 */
import {
  averageShapes,
  LandmarkSmoother,
  LM,
  minExtentFor,
  MotionSegmenter,
  normaliseShape,
  palmSize,
  pathExtent,
  samplesToFrames,
  type MotionFrame,
} from '@hasta/core';
import { quantise, quantiseList, type DynamicTemplate, type StaticTemplate } from '@hasta/pack';
import type { TrackerResult } from '@hasta/tracker';

/** Frames averaged into one static sample (about 0.2 s at 30 fps). */
export const STATIC_FRAMES = 6;

export type CaptureResult<T> =
  { ok: true; template: T } | { ok: false; reason: 'no-hand' | 'too-small' | 'cancelled' };

type Subscribe = (listener: (r: TrackerResult) => void) => () => void;

function primaryHand(result: TrackerResult) {
  let best = result.hands[0];
  for (const h of result.hands) if (best && h.score > best.score) best = h;
  return best;
}

/** Capture one static sample: the average shape of the next few frames with a hand. */
export function captureStatic(
  subscribe: Subscribe,
  mirror: boolean,
  signal?: AbortSignal,
): Promise<CaptureResult<StaticTemplate>> {
  return new Promise((resolve) => {
    const shapes: number[][] = [];
    let framesWithoutHand = 0;
    const stop = subscribe((result) => {
      const hand = primaryHand(result);
      const shape = hand ? normaliseShape(hand.points, hand.hand, { mirror }) : null;
      if (!shape) {
        // Give up after about a second without a hand.
        if (++framesWithoutHand > 30) finish({ ok: false, reason: 'no-hand' });
        return;
      }
      shapes.push(shape);
      if (shapes.length >= STATIC_FRAMES) {
        finish({ ok: true, template: { landmarks: quantiseList(averageShapes(shapes)) } });
      }
    });
    const finish = (r: CaptureResult<StaticTemplate>) => {
      stop();
      signal?.removeEventListener('abort', onAbort);
      resolve(r);
    };
    const onAbort = () => finish({ ok: false, reason: 'cancelled' });
    signal?.addEventListener('abort', onAbort);
  });
}

/**
 * Capture one dynamic recording: the next complete movement (start moving, then hold
 * still). No time limit; cancel with the AbortSignal.
 */
export function captureDynamic(
  subscribe: Subscribe,
  mirror: boolean,
  gestureSize: number,
  signal?: AbortSignal,
): Promise<CaptureResult<DynamicTemplate>> {
  return new Promise((resolve) => {
    const segmenter = new MotionSegmenter();
    const smoother = new LandmarkSmoother();
    const stop = subscribe((result) => {
      const hand = primaryHand(result);
      if (!hand) {
        segmenter.cancel();
        smoother.reset();
        return;
      }
      const points = smoother.smooth(hand.points, result.timestamp);
      const shape = normaliseShape(points, hand.hand, { mirror });
      if (!shape) return;
      const wrist = points[LM.WRIST]!;
      const done = segmenter.push({
        t: result.timestamp,
        wrist: [wrist.x, wrist.y, wrist.z],
        palm: palmSize(points),
        landmarks: shape,
      });
      if (!done) return;
      const frames = samplesToFrames(done);
      if (pathExtent(frames) < minExtentFor(gestureSize) * 0.8) {
        finish({ ok: false, reason: 'too-small' });
        return;
      }
      finish({ ok: true, template: { frames: toPackFrames(frames) } });
    });
    const finish = (r: CaptureResult<DynamicTemplate>) => {
      stop();
      signal?.removeEventListener('abort', onAbort);
      resolve(r);
    };
    const onAbort = () => finish({ ok: false, reason: 'cancelled' });
    signal?.addEventListener('abort', onAbort);
  });
}

/** Round to pack precision, keep at most 120 frames and keep times strictly increasing. */
export function toPackFrames(frames: readonly MotionFrame[]): DynamicTemplate['frames'] {
  const step = Math.max(1, Math.ceil(frames.length / 120));
  const out: DynamicTemplate['frames'] = [];
  for (let i = 0; i < frames.length; i += step) {
    const f = frames[i]!;
    const prev = out[out.length - 1];
    const t = i === 0 ? 0 : Math.max(Math.round(f.t), (prev?.t ?? -1) + 1);
    out.push({
      t,
      wrist: f.wrist.map(quantise) as [number, number, number],
      landmarks: quantiseList(f.landmarks),
    });
  }
  return out;
}
