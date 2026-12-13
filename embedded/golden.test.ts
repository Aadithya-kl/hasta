/**
 * Golden vectors for hasta-lite, generated from @hasta/core so the C port and the
 * TypeScript recogniser are checked against each other.
 *
 * This test writes (with HASTA_WRITE_GOLDEN=1) or checks that these committed files are
 * up to date:
 *
 *   embedded/hasta-lite/test/golden.h             cases and expected results for test_main.c
 *   embedded/examples/desktop-demo/presenter_pack.h   the presenter example pack, exported
 *   embedded/examples/desktop-demo/frames.csv     synthetic landmark frames for the demo
 *
 *   Check:      pnpm test
 *   Regenerate: pnpm embedded:golden
 *
 * Every input is synthetic (no real person's hand) and seeded, so the files only change
 * when core's algorithms or this generator change. Inputs are rounded before the
 * reference values are computed, so the C side reads exactly the numbers TypeScript used.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AMBIGUITY_RATIO,
  decide,
  DYNAMIC_SIGMA,
  DynamicRecogniser,
  Engine,
  engineConfigFromPack,
  LandmarkSmoother,
  LM,
  minExtentFor,
  MotionSegmenter,
  normaliseShape,
  palmSize,
  pathExtent,
  prepare,
  samplesToFrames,
  scoreStatic,
  type Decision,
  type Hand,
  type MotionSample,
  type Point3,
  type Score,
  type TrackerFrame,
} from '@hasta/core';
import {
  holdFrames,
  movementFrames,
  PATHS,
  POSES,
  randomPose,
  sampleHand,
  seededRandom,
  type PathFn,
  type PathName,
  type Pose,
  type PoseName,
} from '@hasta/core/testing';
import {
  createDynamicGesture,
  createPack,
  createStaticGesture,
  parsePack,
  quantise,
  quantiseList,
  serializePack,
  type DynamicTemplate,
  type Pack,
  type StaticTemplate,
} from '@hasta/pack';
import { cFloat, cString, packDefinitions, packToCHeader, UNUSED_MACRO } from './tools/c-header';

const HERE = fileURLToPath(new URL('./', import.meta.url));
const GOLDEN_H = HERE + 'hasta-lite/test/golden.h';
const DEMO_HEADER = HERE + 'examples/desktop-demo/presenter_pack.h';
const DEMO_CSV = HERE + 'examples/desktop-demo/frames.csv';
const PRESENTER = HERE + '../packs/examples/one-hand-presenter.hasta';
const WRITE = process.env.HASTA_WRITE_GOLDEN === '1';

/** Scores kept per case: every gesture of the golden pack fits. */
const MAX_SCORES = 9;
/**
 * Decisions must not sit on a knife edge, or float rounding in C could legitimately flip
 * them. The generator refuses cases closer than this (relative) to a threshold.
 */
const MARGIN = 1e-3;

// ---------------------------------------------------------------------------
// Rounding inputs
// ---------------------------------------------------------------------------

const round = (v: number, digits: number): number => {
  const r = Number(v.toFixed(digits));
  return Object.is(r, -0) ? 0 : r;
};
/** Image coordinates: 5 decimals is well below tracker noise. */
const roundPoint = (p: Point3): Point3 => ({
  x: round(p.x, 5),
  y: round(p.y, 5),
  z: round(p.z, 5),
});

function sampleOf(points: Point3[], t: number, hand: Hand): MotionSample {
  const w = points[LM.WRIST]!;
  return {
    t: Math.round(t),
    wrist: [round(w.x, 5), round(w.y, 5), round(w.z, 5)],
    palm: round(palmSize(points), 5),
    landmarks: quantiseList(normaliseShape(points, hand, { mirror: true })!),
  };
}

// ---------------------------------------------------------------------------
// The golden pack
// ---------------------------------------------------------------------------

const CREATED = new Date('2026-12-12T00:00:00.000Z');

function staticTemplates(pose: PoseName, seed: number): StaticTemplate[] {
  const random = seededRandom(seed);
  return [0, 1, 2].map(() => ({
    landmarks: quantiseList(
      normaliseShape(
        sampleHand({ pose: POSES[pose], random, jitter: 0.4, noise: 0.015 }),
        'right',
        { mirror: true },
      )!,
    ),
  }));
}

/** Recorded the way Studio records: 1€ smoothing, then the motion segmenter. */
function dynamicTemplates(path: PathName, seed: number): DynamicTemplate[] {
  const random = seededRandom(seed);
  return [500, 750].map((durationMs) => {
    const seg = new MotionSegmenter();
    const smoother = new LandmarkSmoother();
    let frames: DynamicTemplate['frames'] | null = null;
    for (const f of movementFrames({ path: PATHS[path], durationMs, random, noise: 0.015 })) {
      const points = smoother.smooth(f.hands[0]!.points, f.timestamp);
      const w = points[LM.WRIST]!;
      const done = seg.push({
        t: f.timestamp,
        wrist: [w.x, w.y, w.z],
        palm: palmSize(points),
        landmarks: normaliseShape(points, 'right', { mirror: true })!,
      });
      if (done) {
        frames = samplesToFrames(done).map((fr) => ({
          t: fr.t,
          wrist: fr.wrist.map(quantise) as [number, number, number],
          landmarks: quantiseList(fr.landmarks),
        }));
      }
    }
    if (!frames) throw new Error(`could not record ${path}`);
    frames.forEach((fr, i) => {
      if (i > 0 && fr.t <= frames![i - 1]!.t) fr.t = frames![i - 1]!.t + 1;
    });
    return { frames };
  });
}

function goldenPack(): Pack {
  const pack = createPack({ name: 'Golden vectors', authorName: 'Hasta tests', now: CREATED });
  pack.id = 'golden';
  pack.gestures = [
    createStaticGesture('open', 'Open palm', staticTemplates('open', 101)),
    // A label with quotes and non-ASCII text checks the exporter's string escaping.
    {
      ...createStaticGesture('fist', 'Fist "Faust" – größer??=', staticTemplates('fist', 102)),
      threshold: 0.5,
    },
    {
      ...createStaticGesture('point', 'Point (right hand)', staticTemplates('point', 103)),
      handedness: 'right',
    },
    {
      ...createStaticGesture('peace', 'Peace (left hand)', staticTemplates('peace', 104)),
      handedness: 'left',
    },
    createStaticGesture('thumb-up', 'Thumbs up', staticTemplates('thumbUp', 105)),
    createStaticGesture('thumb-down', 'Thumbs down', staticTemplates('thumbDown', 106)),
    createDynamicGesture('swipe-left', 'Swipe left', dynamicTemplates('swipeLeft', 111)),
    createDynamicGesture('swipe-right', 'Swipe right', dynamicTemplates('swipeRight', 112)),
    {
      ...createDynamicGesture(
        'circle',
        'Circle (right hand)',
        dynamicTemplates('circleClockwise', 113),
      ),
      handedness: 'right',
      threshold: 0.5,
    },
  ];
  // Round-trip through the file format so the vectors use exactly what a reader sees.
  const parsed = parsePack(serializePack(pack));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.pack;
}

// ---------------------------------------------------------------------------
// Reference results
// ---------------------------------------------------------------------------

interface Expected {
  scores: Score[];
  decision: Decision | null;
}

function checkMargins(name: string, expected: Expected, thresholdOf: (id: string) => number): void {
  const { scores } = expected;
  for (let i = 1; i < scores.length; i++) {
    const a = scores[i - 1]!.distance;
    const b = scores[i]!.distance;
    if (Number.isFinite(b) && (b - a) / b < MARGIN)
      throw new Error(`${name}: scores ${i - 1} and ${i} tie`);
  }
  const best = scores[0];
  if (!best) return;
  const threshold = thresholdOf(best.id);
  if (Math.abs(best.confidence - threshold) < MARGIN) throw new Error(`${name}: on the threshold`);
  const second = scores[1];
  if (second && second.distance > 0) {
    const ratio = best.distance / second.distance;
    if (Math.abs(ratio - AMBIGUITY_RATIO) < MARGIN)
      throw new Error(`${name}: on the ambiguity ratio`);
  }
}

const REJECTION = {
  accepted: 'HASTA_ACCEPTED',
  'no-gestures': 'HASTA_REJECT_NO_GESTURES',
  'below-threshold': 'HASTA_REJECT_BELOW_THRESHOLD',
  ambiguous: 'HASTA_REJECT_AMBIGUOUS',
  'too-small': 'HASTA_REJECT_TOO_SMALL',
} as const;
type Outcome = keyof typeof REJECTION;

function outcomeOf(decision: Decision | null): Outcome {
  if (!decision) return 'too-small';
  return decision.rejected ?? 'accepted';
}

class Reference {
  readonly pack = goldenPack();
  private readonly config = engineConfigFromPack(this.pack);
  private readonly staticModels = this.config.gestures
    .filter((g) => g.kind === 'static')
    .map((g) => ({ id: g.id, handedness: g.handedness, templates: g.staticTemplates ?? [] }));
  private readonly dynamic = new DynamicRecogniser(
    this.config.gestures
      .filter((g) => g.kind === 'dynamic')
      .map((g) => ({ id: g.id, handedness: g.handedness, templates: g.dynamicTemplates ?? [] })),
  );
  readonly thresholdOf = (id: string): number =>
    this.pack.gestures.find((g) => g.id === id)?.threshold ?? 1;
  readonly indexOf = (id: string): number => this.pack.gestures.findIndex((g) => g.id === id);

  staticScores(shape: number[], hand: Hand): Expected {
    const scores = scoreStatic(this.staticModels, shape, hand);
    return { scores, decision: decide(scores, this.thresholdOf) };
  }

  /** Same order of checks as Engine.scoreMovement(). */
  movement(samples: MotionSample[], hand: Hand): Expected & { extent: number } {
    const frames = samplesToFrames(samples);
    const extent = pathExtent(frames);
    if (!(extent >= minExtentFor(this.pack.settings.gestureSize))) {
      return { extent, scores: [], decision: null };
    }
    const scores = this.dynamic.score(frames, hand);
    return { extent, scores, decision: decide(scores, this.thresholdOf) };
  }
}

// ---------------------------------------------------------------------------
// C output helpers
// ---------------------------------------------------------------------------

const HAND_C = { right: 'HASTA_HAND_RIGHT', left: 'HASTA_HAND_LEFT' };

function cScores(ref: Reference, scores: Score[]): string {
  if (scores.length > MAX_SCORES) throw new Error('too many scores');
  const items = scores.map(
    (s) => `{${ref.indexOf(s.id)}, ${cFloat(s.distance)}, ${cFloat(s.confidence)}}`,
  );
  // C needs at least one initializer; count says how many are real.
  return `${scores.length}, {${items.length ? items.join(', ') : '{0, 0.0f, 0.0f}'}}`;
}

function cDecision(ref: Reference, expected: Expected): string {
  const outcome = outcomeOf(expected.decision);
  const match = expected.decision?.match ? ref.indexOf(expected.decision.match.id) : -1;
  return `${match}, ${REJECTION[outcome]}`;
}

function cFrame(s: MotionSample): string {
  return `{${cFloat(s.t)}, {${s.wrist.map(cFloat).join(', ')}}, ${cFloat(s.palm)}, {${s.landmarks.map(cFloat).join(', ')}}}`;
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

function blendPose(a: Pose, b: Pose, f: number): Pose {
  const mix = (x: readonly number[], y: readonly number[]): [number, number, number] =>
    x.map((v, i) => v + ((y[i] as number) - v) * f) as [number, number, number];
  return {
    thumb: mix(a.thumb, b.thumb),
    index: mix(a.index, b.index),
    middle: mix(a.middle, b.middle),
    ring: mix(a.ring, b.ring),
    pinky: mix(a.pinky, b.pinky),
    roll: (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * f,
  };
}

interface StaticCase {
  name: string;
  hand: Hand;
  mirror: boolean;
  points: Point3[];
}

function staticCases(ref: Reference): StaticCase[] {
  const cases: StaticCase[] = [];
  const add = (name: string, hand: Hand, mirror: boolean, points: Point3[]): void => {
    cases.push({ name, hand, mirror, points: points.map(roundPoint) });
  };
  const poses: PoseName[] = [
    'open',
    'fist',
    'point',
    'peace',
    'thumbUp',
    'thumbDown',
    'three',
    'pinch',
  ];
  poses.forEach((pose, i) => {
    const random = seededRandom(300 + i);
    add(`${pose} (right)`, 'right', true, sampleHand({ pose: POSES[pose], random, jitter: 0.6 }));
  });
  for (const [i, pose] of (['peace', 'point', 'open'] as PoseName[]).entries()) {
    const random = seededRandom(320 + i);
    add(`${pose} (left)`, 'left', true, sampleHand({ pose: POSES[pose], random, hand: 'left' }));
  }
  {
    const random = seededRandom(330);
    const points = sampleHand({ pose: POSES.open, random, hand: 'left' });
    add('open (left, mirror off)', 'left', false, points);
  }
  for (let i = 0; i < 3; i++) {
    const random = seededRandom(340 + i);
    add(`random pose ${i + 1}`, 'right', true, sampleHand({ pose: randomPose(random), random }));
  }
  // Ambiguous: a hand shape halfway between two gestures. Search for a blend of finger
  // curls that core calls ambiguous without sitting on the ratio itself.
  search: for (const [from, to] of [
    ['fist', 'point'],
    ['open', 'point'],
    ['thumbUp', 'fist'],
  ] as Array<[PoseName, PoseName]>) {
    for (let k = 1; k < 40; k++) {
      const points = sampleHand({
        pose: blendPose(POSES[from], POSES[to], k / 40),
        random: seededRandom(350),
        jitter: 0,
        noise: 0.01,
      }).map(roundPoint);
      const expected = ref.staticScores(
        normaliseShape(points, 'right', { mirror: true })!,
        'right',
      );
      if (expected.decision?.rejected !== 'ambiguous') continue;
      try {
        checkMargins('blend', expected, ref.thresholdOf);
      } catch {
        continue;
      }
      add(`${from}/${to} blend (ambiguous)`, 'right', true, points);
      break search;
    }
  }
  // Degenerate: every landmark in one place, and a hand far too small to measure.
  add(
    'degenerate (one point)',
    'right',
    true,
    Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 })),
  );
  {
    const random = seededRandom(360);
    const tiny = sampleHand({ pose: POSES.open, random, noise: 0 }).map((p) => ({
      x: 0.5 + (p.x - 0.5) * 1e-6,
      y: 0.5 + (p.y - 0.5) * 1e-6,
      z: p.z * 1e-6,
    }));
    cases.push({ name: 'degenerate (tiny)', hand: 'right', mirror: true, points: tiny });
  }
  return cases;
}

interface DynamicCase {
  name: string;
  hand: Hand;
  samples: MotionSample[];
}

/** Samples of one movement, taken directly from the synthetic frames (no segmenter). */
function movementSamples(
  path: PathName | PathFn,
  options: {
    seed: number;
    durationMs: number;
    hand?: Hand;
    noise?: number;
    size?: number;
    fps?: number;
  },
): MotionSample[] {
  const hand = options.hand ?? 'right';
  const frames = movementFrames({
    path: typeof path === 'string' ? PATHS[path] : path,
    durationMs: options.durationMs,
    random: seededRandom(options.seed),
    restMs: 50,
    noise: options.noise ?? 0.015,
    size: options.size ?? 1,
    fps: options.fps ?? 30,
    hand,
    startTime: 10000,
  });
  return frames.map((f) => sampleOf(f.hands[0]!.points.map(roundPoint), f.timestamp, hand));
}

function dynamicCases(): DynamicCase[] {
  return [
    {
      name: 'swipe left',
      hand: 'right',
      samples: movementSamples('swipeLeft', { seed: 201, durationMs: 450 }),
    },
    {
      name: 'swipe right, slow',
      hand: 'right',
      samples: movementSamples('swipeRight', { seed: 202, durationMs: 800 }),
    },
    {
      name: 'swipe left, left hand',
      hand: 'left',
      samples: movementSamples('swipeLeft', { seed: 203, durationMs: 550, hand: 'left' }),
    },
    {
      name: 'circle',
      hand: 'right',
      samples: movementSamples('circleClockwise', { seed: 204, durationMs: 900 }),
    },
    {
      name: 'circle, left hand (circle is right-hand only)',
      hand: 'left',
      samples: movementSamples('circleClockwise', { seed: 205, durationMs: 900, hand: 'left' }),
    },
    {
      name: 'swipe up (no such gesture)',
      hand: 'right',
      samples: movementSamples('swipeUp', { seed: 206, durationMs: 500 }),
    },
    {
      name: 'circle counter-clockwise (no such gesture)',
      hand: 'right',
      samples: movementSamples('circleCounter', { seed: 207, durationMs: 900 }),
    },
    {
      name: 'swipe left, noisy, 15 fps',
      hand: 'right',
      samples: movementSamples('swipeLeft', { seed: 208, durationMs: 500, noise: 0.06, fps: 15 }),
    },
    {
      name: 'swipe right, 60 fps',
      hand: 'right',
      samples: movementSamples('swipeRight', { seed: 209, durationMs: 400, fps: 60 }),
    },
    // Very uneven speed: the best alignment wants to warp further than the DTW band allows,
    // so these cases depend on the band being exactly core's.
    {
      name: 'swipe left, slow start',
      hand: 'right',
      samples: movementSamples((u) => PATHS.swipeLeft(u ** 3), { seed: 211, durationMs: 700 }),
    },
    {
      name: 'circle, fast start',
      hand: 'right',
      samples: movementSamples((u) => PATHS.circleClockwise(1 - (1 - u) ** 3), {
        seed: 212,
        durationMs: 900,
      }),
    },
    {
      name: 'swipe left, too small',
      hand: 'right',
      samples: movementSamples('swipeLeft', { seed: 210, durationMs: 500, size: 0.4 }),
    },
  ];
}

/** A stream with stillness, two swipes and gaps, for the segmenter. Integer ms times. */
function streamSamples(): MotionSample[] {
  const random = seededRandom(400);
  const frames: TrackerFrame[] = [
    ...holdFrames({ pose: POSES.open, durationMs: 500, random }),
    ...movementFrames({
      path: PATHS.swipeLeft,
      durationMs: 450,
      random,
      startTime: 600,
      restMs: 250,
    }),
    ...movementFrames({
      path: PATHS.swipeRight,
      durationMs: 600,
      random,
      startTime: 1800,
      restMs: 250,
    }),
    // Too small to matter, but long enough to start a segment.
    ...movementFrames({
      path: PATHS.swipeUp,
      durationMs: 300,
      random,
      startTime: 3100,
      size: 0.5,
      restMs: 200,
    }),
  ];
  return frames.map((f) => sampleOf(f.hands[0]!.points.map(roundPoint), f.timestamp, 'right'));
}

// ---------------------------------------------------------------------------
// golden.h
// ---------------------------------------------------------------------------

const TYPES = `#define GOLDEN_MAX_SCORES ${MAX_SCORES}

typedef struct {
  const char *name;
  hasta_hand hand;
  int mirror;
  hasta_point points[HASTA_LANDMARKS];
  hasta_status status;
  float palm;
  float shape[HASTA_FEATURES];
  size_t score_count;
  hasta_score scores[GOLDEN_MAX_SCORES];
  int match;
  hasta_rejection rejected;
} golden_static_case;

typedef struct {
  const char *name;
  hasta_hand hand;
  size_t frame_count;
  /** Raw samples: absolute time and wrist, palm size, normalised landmarks. */
  const hasta_frame *frames;
  /** After hasta_frames_relative: t, wrist x, y, z per frame. */
  const float (*relative)[4];
  float extent;
  /** hasta_prepare's wrist path. */
  float xy[HASTA_MAX_FRAMES][2];
  size_t score_count;
  hasta_score scores[GOLDEN_MAX_SCORES];
  int match;
  hasta_rejection rejected;
} golden_dynamic_case;

/** What the segmenter reports after each push of the stream. */
typedef struct {
  float speed;
  int moving;
  /** Frames in a finished movement, or 0. */
  size_t finished;
  /** For a finished movement: the classification of it. */
  int match;
  hasta_rejection rejected;
} golden_stream_step;`;

interface Coverage {
  static: Set<Outcome>;
  dynamic: Set<Outcome>;
  segments: number;
}

function goldenHeader(): { text: string; coverage: Coverage } {
  const ref = new Reference();
  const coverage: Coverage = { static: new Set(), dynamic: new Set(), segments: 0 };
  const out: string[] = [
    '/*',
    ' * Golden vectors for hasta-lite, generated by embedded/golden.test.ts from @hasta/core.',
    ' * Do not edit by hand: run `pnpm embedded:golden` after changing core or the generator.',
    ' * All hands are synthetic (packages/core/src/testing/synthetic-hand.ts).',
    ' */',
    '#ifndef HASTA_GOLDEN_H',
    '#define HASTA_GOLDEN_H',
    '',
    '#include "hasta_lite.h"',
    '',
    UNUSED_MACRO,
    '',
    TYPES,
    '',
    '/* The golden pack, written by the same exporter as embedded:export. */',
    packDefinitions(ref.pack, 'golden'),
    '',
  ];

  // Static cases.
  const statics = staticCases(ref).map((c) => {
    const shape = normaliseShape(c.points, c.hand, { mirror: c.mirror });
    const palm = palmSize(c.points);
    const points = `{${c.points.map((p) => `{${cFloat(p.x)}, ${cFloat(p.y)}, ${cFloat(p.z)}}`).join(', ')}}`;
    if (!shape) {
      return `  {${cString(c.name)}, ${HAND_C[c.hand]}, ${c.mirror ? 1 : 0}, ${points}, HASTA_ERR_DEGENERATE, ${cFloat(palm)}, {0.0f}, 0, {{0, 0.0f, 0.0f}}, -1, HASTA_REJECT_NO_GESTURES},`;
    }
    const expected = ref.staticScores(shape, c.hand);
    checkMargins(c.name, expected, ref.thresholdOf);
    coverage.static.add(outcomeOf(expected.decision));
    return `  {${cString(c.name)}, ${HAND_C[c.hand]}, ${c.mirror ? 1 : 0}, ${points}, HASTA_OK, ${cFloat(palm)}, {${shape.map(cFloat).join(', ')}}, ${cScores(ref, expected.scores)}, ${cDecision(ref, expected)}},`;
  });
  out.push(
    `static const golden_static_case golden_static_cases[${statics.length}] HASTA_PACK_UNUSED = {`,
    ...statics,
    '};',
    '',
  );

  // Dynamic cases.
  const dynamics = dynamicCases();
  const entries: string[] = [];
  dynamics.forEach((c, i) => {
    const relative = samplesToFrames(c.samples);
    const expected = ref.movement(c.samples, c.hand);
    checkMargins(c.name, expected, ref.thresholdOf);
    coverage.dynamic.add(outcomeOf(expected.decision));
    const xy = prepare(relative).xy;
    out.push(
      `static const hasta_frame golden_dynamic_${i}_frames[${c.samples.length}] HASTA_PACK_UNUSED = {`,
      ...c.samples.map((s) => `  ${cFrame(s)},`),
      '};',
      `static const float golden_dynamic_${i}_relative[${relative.length}][4] HASTA_PACK_UNUSED = {`,
      ...relative.map((f) => `  {${[f.t, ...f.wrist].map(cFloat).join(', ')}},`),
      '};',
      '',
    );
    entries.push(
      `  {${cString(c.name)}, ${HAND_C[c.hand]}, ${c.samples.length}, golden_dynamic_${i}_frames, golden_dynamic_${i}_relative, ${cFloat(expected.extent)}, {${xy.map((p) => `{${cFloat(p[0])}, ${cFloat(p[1])}}`).join(', ')}}, ${cScores(ref, expected.scores)}, ${cDecision(ref, expected)}},`,
    );
  });
  out.push(
    `static const golden_dynamic_case golden_dynamic_cases[${entries.length}] HASTA_PACK_UNUSED = {`,
    ...entries,
    '};',
    '',
  );

  // Segmenter stream.
  const stream = streamSamples();
  const seg = new MotionSegmenter();
  const steps = stream.map((s) => {
    const done = seg.push(s);
    const speed = seg.speed;
    // Keep speeds away from the start and stop thresholds (see MARGIN).
    for (const limit of [3.0, 1.5]) {
      if (Math.abs(speed - limit) < MARGIN * limit)
        throw new Error(`stream speed ${speed} on a limit`);
    }
    let result = `-1, HASTA_ACCEPTED`;
    if (done) {
      coverage.segments++;
      result = cDecision(ref, ref.movement(done, 'right'));
      checkMargins('stream segment', ref.movement(done, 'right'), ref.thresholdOf);
    }
    return `  {${cFloat(speed)}, ${seg.state === 'moving' ? 1 : 0}, ${done ? done.length : 0}, ${result}},`;
  });
  out.push(
    `static const hasta_frame golden_stream_frames[${stream.length}] HASTA_PACK_UNUSED = {`,
    ...stream.map((s) => `  ${cFrame(s)},`),
    '};',
    `static const golden_stream_step golden_stream_steps[${steps.length}] HASTA_PACK_UNUSED = {`,
    ...steps,
    '};',
    '',
    `/* Constants the C library must share with core (checked by test_main.c). */`,
    `#define GOLDEN_DYNAMIC_SIGMA ${cFloat(DYNAMIC_SIGMA)}`,
    `#define GOLDEN_AMBIGUITY_RATIO ${cFloat(AMBIGUITY_RATIO)}`,
    `#define GOLDEN_MIN_EXTENT ${cFloat(minExtentFor(1))}`,
    '',
    '#endif /* HASTA_GOLDEN_H */',
    '',
  );
  return { text: out.join('\n'), coverage };
}

// ---------------------------------------------------------------------------
// Desktop demo data
// ---------------------------------------------------------------------------

/** The same sequence as the presenter end-to-end test, plus two static gestures. */
function demoFrames(): TrackerFrame[] {
  const random = seededRandom(99);
  const frames: TrackerFrame[] = [
    ...holdFrames({ pose: POSES.open, durationMs: 900, random }),
    ...movementFrames({ path: PATHS.swipeLeft, durationMs: 450, random, startTime: 1500 }),
    ...movementFrames({ path: PATHS.swipeRight, durationMs: 450, random, startTime: 3500 }),
    ...holdFrames({ pose: POSES.thumbUp, durationMs: 1000, random, startTime: 5500 }),
    ...holdFrames({ pose: POSES.fist, durationMs: 1200, random, startTime: 7000 }),
  ];
  return frames.map((f) => ({
    timestamp: Math.round(f.timestamp),
    hands: f.hands.map((h) => ({ ...h, points: h.points.map(roundPoint) })),
  }));
}

function demoCsv(frames: TrackerFrame[]): string {
  const lines = [
    '# Synthetic landmark frames for the hasta-lite desktop demo.',
    '# Generated by embedded/golden.test.ts (pnpm embedded:golden); no real person is involved.',
    '# One frame per line: t_ms,hand,x0,y0,z0,...,x20,y20,z20',
    '# hand is R or L (the anatomical hand). Coordinates are isotropic selfie-view image',
    '# coordinates (RFC 0001, section 8.1). Lines starting with # are comments.',
  ];
  for (const f of frames) {
    const h = f.hands[0]!;
    const values = h.points.flatMap((p) => [p.x, p.y, p.z]).map((v) => String(v));
    lines.push([String(f.timestamp), h.hand === 'left' ? 'L' : 'R', ...values].join(','));
  }
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------------------

function checkFile(path: string, text: string): void {
  if (WRITE) writeFileSync(path, text);
  expect(readFileSync(path, 'utf8')).toBe(text);
}

describe('hasta-lite golden vectors', () => {
  it('golden.h is up to date (run pnpm embedded:golden)', () => {
    const { text, coverage } = goldenHeader();
    // The cases must exercise every outcome, or the C test proves less than it seems.
    expect([...coverage.static].sort()).toEqual(['accepted', 'ambiguous', 'below-threshold']);
    expect(coverage.dynamic).toEqual(new Set(['accepted', 'below-threshold', 'too-small']));
    expect(coverage.segments).toBeGreaterThanOrEqual(2);
    checkFile(GOLDEN_H, text);
  });

  it('the demo header matches the presenter example pack', () => {
    const parsed = parsePack(readFileSync(PRESENTER, 'utf8'));
    if (!parsed.ok) throw new Error('invalid example pack');
    checkFile(
      DEMO_HEADER,
      packToCHeader(parsed.pack, { name: 'presenter', source: 'one-hand-presenter.hasta' }),
    );
  });

  it('the demo frames are up to date and the TypeScript engine recognises them', () => {
    const frames = demoFrames();
    checkFile(DEMO_CSV, demoCsv(frames));
    const parsed = parsePack(readFileSync(PRESENTER, 'utf8'));
    if (!parsed.ok) throw new Error('invalid example pack');
    const engine = new Engine(engineConfigFromPack(parsed.pack));
    const fired = frames.flatMap((f) =>
      engine.process(f).events.flatMap((e) => (e.type === 'fired' ? [e.gestureId] : [])),
    );
    expect(fired).toEqual(['open-palm', 'swipe-left', 'swipe-right', 'thumb-up', 'fist']);
  });
});
