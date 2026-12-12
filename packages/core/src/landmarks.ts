/**
 * Basic types for hand landmarks.
 *
 * Hasta uses the 21-point hand model from MediaPipe Hands:
 *
 *        8   12  16  20      ← finger tips
 *        7   11  15  19
 *    4   6   10  14  18
 *    3   5 — 9 — 13— 17      ← knuckles (MCP joints)
 *    2    \          /
 *     1    \        /
 *       \___0______/         ← wrist
 */

export const LANDMARK_COUNT = 21;
/** 21 landmarks × (x, y, z). */
export const FEATURE_LENGTH = 63;

/** Names for the landmark indices, so code reads `LM.INDEX_TIP` instead of `8`. */
export const LM = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

/** Pairs of landmark indices that form the hand skeleton (for drawing). */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** The person's real (anatomical) hand, not the label of the mirrored image. */
export type Hand = 'left' | 'right';

/** Which hands a gesture accepts. */
export type HandRule = Hand | 'any';

/**
 * One detected hand in one camera frame.
 *
 * `points` are in isotropic image coordinates (RFC 0001, section 8.1): x and z are
 * multiplied by the image aspect ratio so one unit has the same length on every axis.
 */
export interface HandObservation {
  points: Point3[];
  hand: Hand;
  /** Detection confidence from the tracker, 0–1. */
  score: number;
}

/** Everything the tracker saw in one frame. No pixels, only numbers. */
export interface TrackerFrame {
  /** Milliseconds, monotonic (performance.now() in the browser). */
  timestamp: number;
  hands: HandObservation[];
}

/** Flatten points into [x0, y0, z0, x1, …]. */
export function flatten(points: readonly Point3[]): number[] {
  const out: number[] = [];
  for (const p of points) out.push(p.x, p.y, p.z);
  return out;
}

/** The reverse of {@link flatten}. */
export function unflatten(values: ArrayLike<number>): Point3[] {
  const points: Point3[] = [];
  for (let i = 0; i + 2 < values.length; i += 3) {
    points.push({ x: values[i] as number, y: values[i + 1] as number, z: values[i + 2] as number });
  }
  return points;
}

export function handAllowed(rule: HandRule, hand: Hand): boolean {
  return rule === 'any' || rule === hand;
}
