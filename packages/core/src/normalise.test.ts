import { describe, expect, it } from 'vitest';
import { normaliseShape, palmSize, toIsotropic } from './normalise';
import { placeHand, poseShape, POSES } from './testing/synthetic-hand';
import { shapeDistance } from './confidence';

const shape = poseShape(POSES.peace);

function normalised(
  x: number,
  y: number,
  scale: number,
  hand: 'left' | 'right' = 'right',
  mirror = true,
) {
  return normaliseShape(placeHand(shape, { x, y, scale, hand }), hand, { mirror })!;
}

describe('wrist-palm-v1 normalisation', () => {
  it('is invariant to translation', () => {
    const a = normalised(0.2, 0.3, 0.15);
    const b = normalised(1.1, 0.8, 0.15);
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 10));
  });

  it('is invariant to scale (distance from the camera)', () => {
    const a = normalised(0.5, 0.5, 0.08);
    const b = normalised(0.5, 0.5, 0.35);
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 10));
  });

  it('is invariant to both at once', () => {
    expect(shapeDistance(normalised(0.1, 0.9, 0.1), normalised(0.9, 0.1, 0.3))).toBeLessThan(1e-9);
  });

  it('puts the wrist at the origin and makes palm size 1', () => {
    const n = normalised(0.4, 0.6, 0.2);
    expect(n.slice(0, 3)).toEqual([0, 0, 0]);
    const points = Array.from({ length: 21 }, (_, i) => ({
      x: n[i * 3]!,
      y: n[i * 3 + 1]!,
      z: n[i * 3 + 2]!,
    }));
    expect(palmSize(points)).toBeCloseTo(1, 10);
  });

  it('keeps rotation (thumbs up is not thumbs down)', () => {
    const up = normaliseShape(
      placeHand(poseShape(POSES.thumbUp), { x: 0.5, y: 0.5, scale: 0.2 }),
      'right',
      { mirror: true },
    )!;
    const down = normaliseShape(
      placeHand(poseShape(POSES.thumbDown), { x: 0.5, y: 0.5, scale: 0.2 }),
      'right',
      { mirror: true },
    )!;
    expect(shapeDistance(up, down)).toBeGreaterThan(1);
  });

  it('mirrors a left hand onto the right-hand template when enabled', () => {
    const right = normalised(0.5, 0.5, 0.2, 'right');
    const left = normalised(0.3, 0.4, 0.12, 'left', true);
    expect(shapeDistance(right, left)).toBeLessThan(1e-9);
  });

  it('does not mirror when disabled', () => {
    const right = normalised(0.5, 0.5, 0.2, 'right');
    const left = normalised(0.5, 0.5, 0.2, 'left', false);
    expect(shapeDistance(right, left)).toBeGreaterThan(0.2);
  });

  it('returns null for degenerate or incomplete hands', () => {
    const flat = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    expect(normaliseShape(flat, 'right', { mirror: true })).toBeNull();
    expect(normaliseShape(flat.slice(0, 10), 'right', { mirror: true })).toBeNull();
  });

  it('makes image coordinates isotropic', () => {
    expect(toIsotropic([{ x: 0.5, y: 0.5, z: 0.1 }], 16 / 9)[0]).toEqual({
      x: 0.5 * (16 / 9),
      y: 0.5,
      z: 0.1 * (16 / 9),
    });
  });
});
