/**
 * A tiny, deterministic hand model for tests, benchmarks and example packs.
 *
 * It builds 21 landmarks from a few finger-curl angles, then places the hand in the
 * picture (position, size, rotation) and adds noise similar to a webcam tracker.
 * No camera and no real person are involved, so tests can run anywhere.
 *
 * Coordinates follow Hasta's selfie view (RFC 0001, 8.1): x as the user sees themself on
 * screen, y grows downwards, z is negative towards the camera.
 */
import type { Hand, Point3, TrackerFrame } from '../landmarks';

/** Seeded random numbers (mulberry32), so every test run sees the same "noise". */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normally distributed numbers from a uniform source (Box-Muller). */
export function gaussian(random: () => number): number {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Curl angles in degrees for each joint, from knuckle to tip. 0 = straight. */
export interface Pose {
  thumb: [number, number, number];
  index: [number, number, number];
  middle: [number, number, number];
  ring: [number, number, number];
  pinky: [number, number, number];
  /** Extra in-plane rotation of the whole hand, in degrees (positive = clockwise). */
  roll?: number;
}

const STRAIGHT: [number, number, number] = [0, 0, 0];
const CURLED: [number, number, number] = [85, 100, 60];
const THUMB_TUCKED: [number, number, number] = [35, 45, 40];

export const POSES = {
  open: { thumb: STRAIGHT, index: STRAIGHT, middle: STRAIGHT, ring: STRAIGHT, pinky: STRAIGHT },
  fist: { thumb: THUMB_TUCKED, index: CURLED, middle: CURLED, ring: CURLED, pinky: CURLED },
  point: { thumb: THUMB_TUCKED, index: STRAIGHT, middle: CURLED, ring: CURLED, pinky: CURLED },
  peace: { thumb: THUMB_TUCKED, index: STRAIGHT, middle: STRAIGHT, ring: CURLED, pinky: CURLED },
  three: { thumb: THUMB_TUCKED, index: STRAIGHT, middle: STRAIGHT, ring: STRAIGHT, pinky: CURLED },
  rock: { thumb: THUMB_TUCKED, index: STRAIGHT, middle: CURLED, ring: CURLED, pinky: STRAIGHT },
  thumbUp: {
    thumb: STRAIGHT,
    index: CURLED,
    middle: CURLED,
    ring: CURLED,
    pinky: CURLED,
    roll: -90,
  },
  thumbDown: {
    thumb: STRAIGHT,
    index: CURLED,
    middle: CURLED,
    ring: CURLED,
    pinky: CURLED,
    roll: 90,
  },
  pinch: {
    thumb: [10, 30, 20],
    index: [40, 50, 30],
    middle: STRAIGHT,
    ring: STRAIGHT,
    pinky: STRAIGHT,
  },
} satisfies Record<string, Pose>;

export type PoseName = keyof typeof POSES;

interface FingerSpec {
  base: [number, number];
  /** Direction angle in degrees from "up", positive towards +x. */
  angle: number;
  bones: [number, number, number];
}

// A right hand, palm towards the camera, in palm units (wrist at the origin).
const FINGERS: Record<'thumb' | 'index' | 'middle' | 'ring' | 'pinky', FingerSpec> = {
  thumb: { base: [0.32, -0.28], angle: 50, bones: [0.38, 0.3, 0.25] },
  index: { base: [0.32, -0.92], angle: 8, bones: [0.45, 0.27, 0.22] },
  middle: { base: [0.06, -1.0], angle: 0, bones: [0.5, 0.3, 0.23] },
  ring: { base: [-0.17, -0.93], angle: -8, bones: [0.46, 0.28, 0.22] },
  pinky: { base: [-0.37, -0.8], angle: -16, bones: [0.36, 0.2, 0.18] },
};

const ORDER = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

function rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** The hand shape in its own frame: wrist at 0, palm size about 1, right hand. */
export function poseShape(pose: Pose): Point3[] {
  const points: Point3[] = [{ x: 0, y: 0, z: 0 }];
  for (const name of ORDER) {
    const spec = FINGERS[name];
    const curls = pose[name];
    // The thumb's first point (CMC) sits between the wrist and its base.
    let x = name === 'thumb' ? spec.base[0] * 0.45 : spec.base[0];
    let y = name === 'thumb' ? spec.base[1] * 0.45 : spec.base[1];
    let z = 0;
    if (name === 'thumb') {
      points.push({ x, y, z });
      x = spec.base[0];
      y = spec.base[1];
    } else {
      points.push({ x, y, z });
    }
    const dirX = Math.sin(rad(spec.angle));
    const dirY = -Math.cos(rad(spec.angle));
    let bend = 0;
    for (let k = 0; k < 3; k++) {
      bend += curls[k] as number;
      const len = spec.bones[k] as number;
      if (name === 'thumb') {
        // The thumb folds across the palm (towards −x) and slightly towards the camera.
        const a = rad(spec.angle - bend * 1.4);
        x += Math.sin(a) * len * Math.cos(rad(bend * 0.4));
        y += -Math.cos(a) * len * Math.cos(rad(bend * 0.4));
        z += -Math.sin(rad(bend * 0.4)) * len;
      } else {
        // Other fingers fold towards the camera, out of the image plane.
        x += dirX * Math.cos(rad(bend)) * len;
        y += dirY * Math.cos(rad(bend)) * len;
        z += -Math.sin(rad(bend)) * len;
      }
      points.push({ x, y, z });
    }
  }
  const roll = rad(pose.roll ?? 0);
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  // The finger table above describes the hand seen from behind. In the selfie view Hasta
  // uses (RFC 0001, 8.1) a right hand with its palm to the camera has the thumb on the
  // left, so mirror x at the end.
  return points.map((p) => ({ x: -(p.x * c - p.y * s), y: p.x * s + p.y * c, z: p.z }));
}

export interface Placement {
  /** Wrist position in isotropic image coordinates. */
  x: number;
  y: number;
  /** Size of one palm unit in image units (0.1 = small/far, 0.3 = big/near). */
  scale: number;
  /** Extra rotation in degrees. */
  rotation?: number;
  hand?: Hand;
}

/** Place a hand shape in the picture. A left hand is the mirror image of a right hand. */
export function placeHand(shape: readonly Point3[], placement: Placement): Point3[] {
  const r = rad(placement.rotation ?? 0);
  const c = Math.cos(r);
  const s = Math.sin(r);
  const flip = placement.hand === 'left' ? -1 : 1;
  return shape.map((p) => {
    const px = p.x * flip;
    return {
      x: placement.x + (px * c - p.y * s) * placement.scale,
      y: placement.y + (px * s + p.y * c) * placement.scale,
      z: p.z * placement.scale,
    };
  });
}

/** Add tracker-like noise. `sigma` is in palm units (0.03 ≈ a good webcam). */
export function addNoise(
  points: readonly Point3[],
  random: () => number,
  sigma: number,
  scale: number,
): Point3[] {
  return points.map((p) => ({
    x: p.x + gaussian(random) * sigma * scale,
    y: p.y + gaussian(random) * sigma * scale,
    z: p.z + gaussian(random) * sigma * 2 * scale,
  }));
}

export interface HandSampleOptions {
  pose: Pose;
  random: () => number;
  hand?: Hand;
  noise?: number;
  /** Random variation in placement, rotation and finger angles (0 = none). */
  jitter?: number;
}

/** One realistic observation of a pose: random position, size, small rotation, noise. */
export function sampleHand(options: HandSampleOptions): Point3[] {
  const { random } = options;
  const jitter = options.jitter ?? 1;
  const varied = varyPose(options.pose, random, jitter);
  const placement: Placement = {
    x: 0.4 + random() * 0.6 * jitter,
    y: 0.45 + random() * 0.3 * jitter,
    scale: 0.12 + random() * 0.12 * jitter,
    rotation: gaussian(random) * 8 * jitter,
    hand: options.hand ?? 'right',
  };
  return addNoise(
    placeHand(poseShape(varied), placement),
    random,
    options.noise ?? 0.03,
    placement.scale,
  );
}

function varyPose(pose: Pose, random: () => number, jitter: number): Pose {
  const vary = (a: [number, number, number]): [number, number, number] =>
    a.map((v) => Math.max(0, v + gaussian(random) * 6 * jitter)) as [number, number, number];
  return {
    thumb: vary(pose.thumb),
    index: vary(pose.index),
    middle: vary(pose.middle),
    ring: vary(pose.ring),
    pinky: vary(pose.pinky),
    roll: pose.roll ?? 0,
  };
}

/** Random hand-like noise: random curls and roll, the "someone just moving about" case. */
export function randomPose(random: () => number): Pose {
  const finger = (): [number, number, number] => [random() * 95, random() * 100, random() * 70];
  return {
    thumb: [random() * 45, random() * 50, random() * 45],
    index: finger(),
    middle: finger(),
    ring: finger(),
    pinky: finger(),
    roll: (random() - 0.5) * 180,
  };
}

// ---------------------------------------------------------------------------
// Movements
// ---------------------------------------------------------------------------

export type PathFn = (u: number) => [number, number];

/** Wrist paths in palm units for u from 0 to 1. Image y grows downwards. */
export const PATHS = {
  swipeLeft: (u: number): [number, number] => [-3 * ease(u), 0.15 * Math.sin(Math.PI * u)],
  swipeRight: (u: number): [number, number] => [3 * ease(u), 0.15 * Math.sin(Math.PI * u)],
  swipeUp: (u: number): [number, number] => [0.1 * Math.sin(Math.PI * u), -3 * ease(u)],
  swipeDown: (u: number): [number, number] => [0.1 * Math.sin(Math.PI * u), 3 * ease(u)],
  circleClockwise: (u: number): [number, number] => {
    const a = 2 * Math.PI * ease(u);
    return [1.2 * Math.sin(a), 1.2 * (1 - Math.cos(a))];
  },
  circleCounter: (u: number): [number, number] => {
    const a = 2 * Math.PI * ease(u);
    return [-1.2 * Math.sin(a), 1.2 * (1 - Math.cos(a))];
  },
} satisfies Record<string, PathFn>;

export type PathName = keyof typeof PATHS;

/** Smooth start and stop, like a real arm movement. */
function ease(u: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)));
}

export interface MovementOptions {
  path: PathFn;
  pose?: Pose;
  durationMs: number;
  fps?: number;
  /** Still time before and after the movement. */
  restMs?: number;
  /** Multiply the path size. */
  size?: number;
  startTime?: number;
  random: () => number;
  noise?: number;
  hand?: Hand;
}

/** A stream of tracker frames for one movement, with rest before and after. */
export function movementFrames(options: MovementOptions): TrackerFrame[] {
  const fps = options.fps ?? 30;
  const rest = options.restMs ?? 300;
  const size = options.size ?? 1;
  const start = options.startTime ?? 0;
  const scale = 0.16;
  const shape = poseShape(options.pose ?? POSES.open);
  const total = rest * 2 + options.durationMs;
  const frames: TrackerFrame[] = [];
  for (let t = 0; t <= total; t += 1000 / fps) {
    const u = (t - rest) / options.durationMs;
    const [px, py] = options.path(Math.min(1, Math.max(0, u)));
    const placed = placeHand(shape, {
      x: 0.9 + px * size * scale,
      y: 0.5 + py * size * scale,
      scale,
      hand: options.hand ?? 'right',
    });
    frames.push({
      timestamp: start + t,
      hands: [
        {
          points: addNoise(placed, options.random, options.noise ?? 0.03, scale),
          hand: options.hand ?? 'right',
          score: 0.95,
        },
      ],
    });
  }
  return frames;
}

/** A stream of frames of one pose held still for `durationMs`. */
export function holdFrames(options: {
  pose: Pose;
  durationMs: number;
  random: () => number;
  startTime?: number;
  fps?: number;
  noise?: number;
  hand?: Hand;
}): TrackerFrame[] {
  const fps = options.fps ?? 30;
  const start = options.startTime ?? 0;
  const scale = 0.16;
  const placed = placeHand(poseShape(options.pose), {
    x: 0.9,
    y: 0.6,
    scale,
    hand: options.hand ?? 'right',
  });
  const frames: TrackerFrame[] = [];
  for (let t = 0; t <= options.durationMs; t += 1000 / fps) {
    frames.push({
      timestamp: start + t,
      hands: [
        {
          points: addNoise(placed, options.random, options.noise ?? 0.03, scale),
          hand: options.hand ?? 'right',
          score: 0.95,
        },
      ],
    });
  }
  return frames;
}
