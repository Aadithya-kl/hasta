import { describe, expect, it } from 'vitest';
import type { Point3 } from '@hasta/core';
import { anatomicalHand, toTrackerHands } from './convert';
import type { RawHandResult } from './convert';

/** 21 points where point i is (x0 + i/100, y0 + i/200, z0 − i/1000). */
function fakeHand(x0: number, y0 = 0.5, z0 = 0): Point3[] {
  return Array.from({ length: 21 }, (_, i) => ({
    x: x0 + i / 100,
    y: y0 + i / 200,
    z: z0 - i / 1000,
  }));
}

function result(hands: Array<{ points: Point3[]; label: string; score?: number }>): RawHandResult {
  return {
    landmarks: hands.map((h) => h.points),
    handedness: hands.map((h) => [{ categoryName: h.label, score: h.score ?? 0.9 }]),
  };
}

describe('anatomicalHand', () => {
  it('keeps MediaPipe labels (they name the real hand on unmirrored input)', () => {
    expect(anatomicalHand('Left')).toBe('left');
    expect(anatomicalHand('Right')).toBe('right');
  });

  it('rejects unknown labels', () => {
    expect(anatomicalHand('')).toBeNull();
    expect(anatomicalHand('Both')).toBeNull();
  });
});

describe('toTrackerHands', () => {
  it('returns nothing for an empty result', () => {
    expect(toTrackerHands({ landmarks: [], handedness: [] }, 640, 480)).toEqual({
      hands: [],
      display: [],
    });
  });

  it('mirrors x for the selfie view and leaves y and z alone in display', () => {
    const { display } = toTrackerHands(result([{ points: fakeHand(0.2), label: 'Left' }]), 1, 1);
    expect(display).toHaveLength(1);
    expect(display[0]![0]!.x).toBeCloseTo(0.8);
    expect(display[0]![0]!.y).toBeCloseTo(0.5);
    expect(display[0]![0]!.z).toBeCloseTo(0);
    expect(display[0]![10]!.x).toBeCloseTo(1 - 0.3);
    expect(display[0]![10]!.y).toBeCloseTo(0.55);
    expect(display[0]![10]!.z).toBeCloseTo(-0.01);
  });

  it('with a square image, hand points equal the mirrored display points', () => {
    const { hands, display } = toTrackerHands(
      result([{ points: fakeHand(0.1, 0.3, 0.02), label: 'Right' }]),
      480,
      480,
    );
    expect(hands[0]!.points).toEqual(display[0]);
  });

  it('scales x and z by the aspect ratio (after mirroring), y unchanged', () => {
    const aspect = 640 / 480;
    const raw = fakeHand(0.25, 0.4, 0.05);
    const { hands } = toTrackerHands(result([{ points: raw, label: 'Left' }]), 640, 480);
    const points = hands[0]!.points;
    expect(points).toHaveLength(21);
    points.forEach((p, i) => {
      expect(p.x).toBeCloseTo((1 - raw[i]!.x) * aspect);
      expect(p.y).toBeCloseTo(raw[i]!.y);
      expect(p.z).toBeCloseTo(raw[i]!.z * aspect);
    });
  });

  it('keeps display coordinates in 0–1 (not isotropic) for wide videos', () => {
    const { hands, display } = toTrackerHands(
      result([{ points: fakeHand(0), label: 'Left' }]),
      1920,
      1080,
    );
    expect(display[0]![0]!.x).toBeCloseTo(1);
    expect(hands[0]!.points[0]!.x).toBeCloseTo(1920 / 1080);
  });

  it('isotropic: equal pixel distances give equal distances on x and y', () => {
    // 64 px right and 64 px down in a 640×480 picture.
    const w = 640;
    const h = 480;
    const points = fakeHand(0.5, 0.5);
    points[1] = { x: 0.5 + 64 / w, y: 0.5, z: 0 };
    points[2] = { x: 0.5, y: 0.5 + 64 / h, z: 0 };
    const p = toTrackerHands(result([{ points, label: 'Left' }]), w, h).hands[0]!.points;
    const dx = Math.abs(p[1]!.x - p[0]!.x);
    const dy = Math.abs(p[2]!.y - p[0]!.y);
    expect(dx).toBeCloseTo(dy);
  });

  it('reports the anatomical hand (same as the label) and its score', () => {
    const { hands } = toTrackerHands(
      result([
        { points: fakeHand(0.1), label: 'Left', score: 0.97 },
        { points: fakeHand(0.6), label: 'Right', score: 0.81 },
      ]),
      640,
      480,
    );
    expect(hands.map((h) => h.hand)).toEqual(['left', 'right']);
    expect(hands.map((h) => h.score)).toEqual([0.97, 0.81]);
  });

  it('converts two hands independently, keeping hands and display aligned', () => {
    const a = fakeHand(0.1);
    const b = fakeHand(0.6, 0.2);
    const { hands, display } = toTrackerHands(
      result([
        { points: a, label: 'Right' },
        { points: b, label: 'Left' },
      ]),
      640,
      480,
    );
    expect(hands).toHaveLength(2);
    expect(display).toHaveLength(2);
    expect(display[0]![0]!.x).toBeCloseTo(0.9);
    expect(display[1]![0]!.x).toBeCloseTo(0.4);
    expect(display[1]![0]!.y).toBeCloseTo(0.2);
    expect(hands[1]!.points[0]!.x).toBeCloseTo(0.4 * (640 / 480));
  });

  it('falls back to the deprecated handednesses field', () => {
    const { hands } = toTrackerHands(
      { landmarks: [fakeHand(0.3)], handednesses: [[{ categoryName: 'Right', score: 0.5 }]] },
      640,
      480,
    );
    expect(hands[0]!.hand).toBe('right');
    expect(hands[0]!.score).toBe(0.5);
  });

  it('drops hands with no handedness label or the wrong number of points', () => {
    const { hands, display } = toTrackerHands(
      {
        landmarks: [fakeHand(0.1), fakeHand(0.2).slice(0, 20), fakeHand(0.3)],
        handedness: [
          [],
          [{ categoryName: 'Left', score: 1 }],
          [{ categoryName: 'Left', score: 1 }],
        ],
      },
      640,
      480,
    );
    expect(hands).toHaveLength(1);
    expect(display).toHaveLength(1);
    expect(display[0]![0]!.x).toBeCloseTo(0.7);
  });

  it('does not mutate the input', () => {
    const points = fakeHand(0.2);
    const copy = structuredClone(points);
    toTrackerHands(result([{ points, label: 'Left' }]), 640, 480);
    expect(points).toEqual(copy);
  });

  it('uses aspect 1 when the video size is not known yet', () => {
    const { hands } = toTrackerHands(result([{ points: fakeHand(0.2), label: 'Left' }]), 0, 0);
    expect(hands[0]!.points[0]!.x).toBeCloseTo(0.8);
  });
});
