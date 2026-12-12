/**
 * Normalisation method `wrist-palm-v1` (RFC 0001, section 8).
 *
 * The goal: the same hand shape gives (almost) the same 63 numbers wherever the hand
 * is in the picture and however close it is to the camera.
 */
import { LANDMARK_COUNT, LM, type Hand, type Point3 } from './landmarks';

export const NORMALISATION_METHOD = 'wrist-palm-v1';

function dist(a: Point3, b: Point3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Palm size: the mean of the wrist → middle-knuckle length and the index → pinky
 * knuckle width. It barely changes when fingers move, so it is a good ruler.
 */
export function palmSize(points: readonly Point3[]): number {
  const wrist = points[LM.WRIST];
  const middle = points[LM.MIDDLE_MCP];
  const index = points[LM.INDEX_MCP];
  const pinky = points[LM.PINKY_MCP];
  if (!wrist || !middle || !index || !pinky) return 0;
  return (dist(middle, wrist) + dist(pinky, index)) / 2;
}

export interface NormaliseOptions {
  /** Mirror left hands so they match templates recorded with a right hand. */
  mirror: boolean;
}

/**
 * Normalise one hand into 63 numbers: mirror (left hand, if enabled), move the wrist to
 * the origin, and divide by palm size. Returns null if the hand is degenerate.
 */
export function normaliseShape(
  points: readonly Point3[],
  hand: Hand,
  options: NormaliseOptions,
): number[] | null {
  if (points.length !== LANDMARK_COUNT) return null;
  const size = palmSize(points);
  if (!(size > 1e-6)) return null;
  const wrist = points[LM.WRIST] as Point3;
  const flip = options.mirror && hand === 'left' ? -1 : 1;
  const out = new Array<number>(LANDMARK_COUNT * 3);
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const p = points[i] as Point3;
    out[i * 3] = (flip * (p.x - wrist.x)) / size;
    out[i * 3 + 1] = (p.y - wrist.y) / size;
    out[i * 3 + 2] = (p.z - wrist.z) / size;
  }
  return out;
}

/**
 * Convert MediaPipe's normalised image coordinates (x, y in 0–1 of width and height)
 * into isotropic coordinates by multiplying x and z by width ÷ height.
 */
export function toIsotropic(points: readonly Point3[], aspect: number): Point3[] {
  return points.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z * aspect }));
}
