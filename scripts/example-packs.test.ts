/**
 * Generates packs/examples/*.hasta from the synthetic hand model, and checks in CI that
 * the committed files are up to date and valid.
 *
 *   Check:      pnpm test
 *   Regenerate: pnpm examples:generate
 *
 * The templates are synthetic (no real person's hand). People should re-record them in
 * Studio for the best accuracy; the packs mainly show the format and the bindings.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  Engine,
  engineConfigFromPack,
  LandmarkSmoother,
  LM,
  MotionSegmenter,
  normaliseShape,
  palmSize,
  samplesToFrames,
  type EngineEvent,
  type TrackerFrame,
} from '@hasta/core';
import {
  holdFrames,
  movementFrames,
  PATHS,
  POSES,
  sampleHand,
  seededRandom,
  type PathName,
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
  type Binding,
  type DynamicTemplate,
  type Pack,
  type StaticTemplate,
} from '@hasta/pack';

const EXAMPLES = fileURLToPath(new URL('../packs/examples/', import.meta.url));
// The registry is seeded with the same packs under the project's own author handle
// (RFC 0002). They are generated together so the two copies never drift apart.
const COMMUNITY = fileURLToPath(new URL('../packs/community/hasta/', import.meta.url));
const CREATED = new Date('2026-12-12T00:00:00.000Z');
const NOTE =
  'The templates in this pack were generated from a synthetic hand model, not recorded from a person. They work, but re-recording each gesture in Hasta Studio (Gestures → Re-record) will make recognition more reliable for your hand and camera.';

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

function dynamicTemplates(path: PathName, seed: number): DynamicTemplate[] {
  const random = seededRandom(seed);
  return [500, 650, 800].map((durationMs) => {
    const seg = new MotionSegmenter();
    const smoother = new LandmarkSmoother();
    let frames: DynamicTemplate['frames'] | null = null;
    for (const f of movementFrames({
      path: PATHS[path],
      durationMs,
      random,
      noise: 0.015,
      restMs: 400,
    })) {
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
    // Make frame times strictly increasing after rounding.
    frames.forEach((fr, i) => {
      if (i > 0 && fr.t <= frames![i - 1]!.t) fr.t = frames![i - 1]!.t + 1;
    });
    return { frames };
  });
}

function bind(
  gestureId: string,
  adapterId: string,
  action: string,
  params: Record<string, unknown> = {},
): Binding {
  return { gestureId, adapterId, action, params, enabled: true };
}

function presenterPack(): Pack {
  const pack = createPack({
    name: 'One-hand presenter',
    authorName: 'Hasta examples',
    description:
      'Give a talk without a clicker. Show an open palm to arm, swipe left for the next slide, swipe right to go back. Thumbs up starts the slideshow, a held fist stops it.',
    now: CREATED,
  });
  pack.id = 'one-hand-presenter';
  pack.author.url = 'https://github.com/Aadithya-kl/hasta';
  pack.notes = NOTE;
  pack.gestures = [
    {
      ...createStaticGesture('open-palm', 'Open palm (arm)', staticTemplates('open', 11)),
      holdMs: 400,
    },
    createDynamicGesture('swipe-left', 'Swipe left', dynamicTemplates('swipeLeft', 12)),
    createDynamicGesture('swipe-right', 'Swipe right', dynamicTemplates('swipeRight', 13)),
    {
      ...createStaticGesture('thumb-up', 'Thumbs up', staticTemplates('thumbUp', 14)),
      holdMs: 500,
    },
    { ...createStaticGesture('fist', 'Fist', staticTemplates('fist', 15)), holdMs: 700 },
  ];
  pack.bindings = [
    bind('swipe-left', 'presenter', 'next-slide'),
    bind('swipe-right', 'presenter', 'previous-slide'),
    bind('thumb-up', 'presenter', 'start-presentation', { app: 'powerpoint' }),
    bind('fist', 'presenter', 'stop-presentation'),
  ];
  pack.activation = {
    mode: 'armed',
    armGestureId: 'open-palm',
    disarmGestureId: null,
    idleTimeoutMs: 300000,
  };
  return pack;
}

function mediaPack(): Pack {
  const pack = createPack({
    name: 'Media controls',
    authorName: 'Hasta examples',
    description:
      'Control music and video from across the room. Open palm arms for 15 seconds; a fist plays or pauses, swipes skip tracks and change the volume, a peace sign mutes.',
    now: CREATED,
  });
  pack.id = 'media-controls';
  pack.author.url = 'https://github.com/Aadithya-kl/hasta';
  pack.notes = NOTE;
  pack.gestures = [
    {
      ...createStaticGesture('open-palm', 'Open palm (arm)', staticTemplates('open', 21)),
      holdMs: 400,
    },
    { ...createStaticGesture('fist', 'Fist', staticTemplates('fist', 22)), holdMs: 300 },
    createDynamicGesture('swipe-right', 'Swipe right', dynamicTemplates('swipeRight', 23)),
    createDynamicGesture('swipe-left', 'Swipe left', dynamicTemplates('swipeLeft', 24)),
    {
      ...createDynamicGesture('swipe-up', 'Swipe up', dynamicTemplates('swipeUp', 25)),
      cooldownMs: 300,
    },
    {
      ...createDynamicGesture('swipe-down', 'Swipe down', dynamicTemplates('swipeDown', 26)),
      cooldownMs: 300,
    },
    createStaticGesture('peace', 'Peace sign', staticTemplates('peace', 27)),
  ];
  pack.bindings = [
    bind('fist', 'os-input', 'key-press', { key: 'media_play_pause' }),
    bind('swipe-right', 'os-input', 'key-press', { key: 'media_next' }),
    bind('swipe-left', 'os-input', 'key-press', { key: 'media_previous' }),
    bind('swipe-up', 'os-input', 'key-press', { key: 'media_volume_up' }),
    bind('swipe-down', 'os-input', 'key-press', { key: 'media_volume_down' }),
    bind('peace', 'os-input', 'key-press', { key: 'media_volume_mute' }),
  ];
  pack.activation = {
    mode: 'armed',
    armGestureId: 'open-palm',
    disarmGestureId: null,
    idleTimeoutMs: 15000,
  };
  return pack;
}

const PACKS: Array<[string, () => Pack]> = [
  ['one-hand-presenter.hasta', presenterPack],
  ['media-controls.hasta', mediaPack],
];

describe('example packs', () => {
  for (const [file, build] of PACKS) {
    const text = serializePack(build());

    it(`${file} is up to date (run pnpm examples:generate)`, () => {
      for (const dir of [EXAMPLES, COMMUNITY]) {
        if (process.env.HASTA_WRITE_EXAMPLES === '1') writeFileSync(dir + file, text);
        expect(readFileSync(dir + file, 'utf8')).toBe(text);
      }
    });

    it(`${file} is valid`, () => {
      const result = parsePack(readFileSync(EXAMPLES + file, 'utf8'));
      expect(result.ok ? [] : result.errors).toEqual([]);
    });
  }

  it('the presenter pack works end to end on synthetic gestures', () => {
    const result = parsePack(readFileSync(EXAMPLES + 'one-hand-presenter.hasta', 'utf8'));
    if (!result.ok) throw new Error('invalid');
    const engine = new Engine(engineConfigFromPack(result.pack));
    const random = seededRandom(99);
    const frames: TrackerFrame[] = [
      ...holdFrames({ pose: POSES.open, durationMs: 900, random }),
      ...movementFrames({ path: PATHS.swipeLeft, durationMs: 450, random, startTime: 1500 }),
      ...movementFrames({ path: PATHS.swipeRight, durationMs: 450, random, startTime: 3500 }),
    ];
    const events: EngineEvent[] = frames.flatMap((f) => engine.process(f).events);
    const dispatched = events.flatMap((e) =>
      e.type === 'fired' && e.dispatch ? [e.gestureId] : [],
    );
    expect(events.some((e) => e.type === 'armed')).toBe(true);
    expect(dispatched).toEqual(['swipe-left', 'swipe-right']);
  });
});
