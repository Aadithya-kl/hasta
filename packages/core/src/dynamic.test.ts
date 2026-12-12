import { describe, expect, it } from 'vitest';
import {
  dtw,
  DynamicRecogniser,
  MotionSegmenter,
  pathExtent,
  resample,
  minExtentFor,
  type MotionFrame,
} from './dynamic';
import {
  movementFrames,
  PATHS,
  seededRandom,
  type PathFn,
  type PathName,
} from './testing/synthetic-hand';
import { dynamicTemplates, recordMovement } from './test-helpers';

const NAMES: PathName[] = [
  'swipeLeft',
  'swipeRight',
  'swipeUp',
  'swipeDown',
  'circleClockwise',
  'circleCounter',
];

function recogniser(seed: number): DynamicRecogniser {
  const random = seededRandom(seed);
  return new DynamicRecogniser(
    NAMES.map((n) => ({ id: n, handedness: 'any', templates: dynamicTemplates(PATHS[n], random) })),
  );
}

describe('DTW', () => {
  it('is zero for identical sequences', () => {
    expect(dtw(5, 5, (i, j) => Math.abs(i - j))).toBe(0);
  });

  it('aligns a stretched sequence at low cost', () => {
    const a = [0, 1, 2, 3, 4, 5, 6, 7];
    const b = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7];
    expect(dtw(a.length, b.length, (i, j) => Math.abs(a[i]! - b[j]!))).toBe(0);
  });
});

describe('dynamic recogniser', () => {
  it('matches the same swipe at different speeds (250 ms to 1500 ms)', () => {
    const rec = recogniser(1);
    const random = seededRandom(2);
    for (const durationMs of [250, 400, 800, 1500]) {
      const live = recordMovement(movementFrames({ path: PATHS.swipeLeft, durationMs, random }));
      const [best] = rec.score(live, 'right');
      expect(best?.id).toBe('swipeLeft');
      expect(best!.confidence).toBeGreaterThan(0.85);
    }
  });

  it('tells all six movements apart, at different speeds and sizes', () => {
    const rec = recogniser(3);
    const random = seededRandom(4);
    for (const name of NAMES) {
      for (const [durationMs, size] of [
        [350, 1],
        [900, 0.7],
        [600, 1.4],
      ] as const) {
        const live = recordMovement(
          movementFrames({ path: PATHS[name], durationMs, size, random, restMs: 400 }),
        );
        const [best, second] = rec.score(live, 'right');
        expect(best?.id).toBe(name);
        expect(best!.confidence).toBeGreaterThan(0.8);
        expect(second!.confidence).toBeLessThan(0.5);
      }
    }
  });

  it('gives an opposite swipe near-zero confidence', () => {
    const random = seededRandom(5);
    const left = new DynamicRecogniser([
      { id: 'left', handedness: 'any', templates: dynamicTemplates(PATHS.swipeLeft, random) },
    ]);
    const live = recordMovement(
      movementFrames({ path: PATHS.swipeRight, durationMs: 500, random }),
    );
    expect(left.score(live, 'right')[0]!.confidence).toBeLessThan(0.05);
  });

  it('rejects random fidgeting (≥ 95% of 5-segment wiggles below a 0.6 threshold)', () => {
    const rec = recogniser(6);
    const random = seededRandom(7);
    let accepted = 0;
    let total = 0;
    for (let i = 0; i < 200; i++) {
      // A random smooth path: a few random waypoints joined by easing.
      const pts = Array.from(
        { length: 6 },
        () => [(random() - 0.5) * 5, (random() - 0.5) * 5] as const,
      );
      const path: PathFn = (u) => {
        const k = Math.min(4, Math.floor(u * 5));
        const f = u * 5 - k;
        const a = pts[k]!;
        const b = pts[k + 1]!;
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      };
      let live: MotionFrame[];
      try {
        live = recordMovement(movementFrames({ path, durationMs: 1400, random }));
      } catch {
        continue;
      }
      total++;
      const [best] = rec.score(live, 'right');
      if (best && best.confidence >= 0.6) accepted++;
    }
    expect(total).toBeGreaterThan(150);
    expect(accepted / total).toBeLessThan(0.05);
  });
});

describe('segmenter and helpers', () => {
  it('splits two movements with a pause between them', () => {
    const random = seededRandom(8);
    const frames = [
      ...movementFrames({ path: PATHS.swipeLeft, durationMs: 500, random }),
      ...movementFrames({ path: PATHS.swipeUp, durationMs: 500, random, startTime: 2000 }),
    ];
    const seg = new MotionSegmenter();
    let count = 0;
    for (const f of frames) {
      const h = f.hands[0]!;
      const done = seg.push({
        t: f.timestamp,
        wrist: [h.points[0]!.x, h.points[0]!.y, 0],
        palm: 0.16,
        landmarks: [],
      });
      if (done) count++;
    }
    expect(count).toBe(2);
  });

  it('does not start a movement while the hand rests (tracker noise only)', () => {
    const random = seededRandom(9);
    const seg = new MotionSegmenter();
    const frames = movementFrames({ path: () => [0, 0], durationMs: 3000, random });
    for (const f of frames) {
      const h = f.hands[0]!;
      seg.push({
        t: f.timestamp,
        wrist: [h.points[0]!.x, h.points[0]!.y, 0],
        palm: 0.16,
        landmarks: [],
      });
      expect(seg.state).toBe('still');
    }
  });

  it('resamples to the requested length', () => {
    const random = seededRandom(10);
    const live = recordMovement(movementFrames({ path: PATHS.swipeDown, durationMs: 500, random }));
    expect(resample(live, 32)).toHaveLength(32);
    expect(pathExtent(live)).toBeGreaterThan(2.5);
  });

  it('gesture size scales the minimum movement', () => {
    expect(minExtentFor(1)).toBe(1.5);
    expect(minExtentFor(0.5)).toBe(0.75);
  });
});
