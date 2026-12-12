/**
 * Distances and confidence (RFC 0001, section 9).
 *
 * Recognisers measure a distance (0 = identical). Confidence turns it into 0–1 with a
 * bell curve, so the threshold slider in Studio can be a simple percentage.
 */
import { LANDMARK_COUNT } from './landmarks';

/** MediaPipe depth (z) is noisier than x and y, so it counts half as much. */
export const Z_WEIGHT = 0.5;
/** Static gestures: a distance of 0.5 palm units gives ~37% confidence (0.3 gives 70%). */
export const STATIC_SIGMA = 0.5;
/** Dynamic gestures: a DTW cost of 0.3 gives ~37% confidence. */
export const DYNAMIC_SIGMA = 0.3;

/**
 * Root-mean-square distance between two normalised hand shapes (63 numbers each),
 * in palm units.
 */
export function shapeDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const dx = (a[i * 3] as number) - (b[i * 3] as number);
    const dy = (a[i * 3 + 1] as number) - (b[i * 3 + 1] as number);
    const dz = ((a[i * 3 + 2] as number) - (b[i * 3 + 2] as number)) * Z_WEIGHT;
    sum += dx * dx + dy * dy + dz * dz;
  }
  return Math.sqrt(sum / LANDMARK_COUNT);
}

export function confidenceFromDistance(distance: number, sigma: number): number {
  const r = distance / sigma;
  return Math.exp(-r * r);
}

/** The distance that gives exactly this confidence (inverse of the function above). */
export function distanceForConfidence(confidence: number, sigma: number): number {
  const c = Math.min(Math.max(confidence, 1e-9), 1);
  return sigma * Math.sqrt(-Math.log(c));
}
