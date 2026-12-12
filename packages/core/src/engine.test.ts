import { describe, expect, it } from 'vitest';
import { Engine, type EngineConfig, type EngineEvent, type EngineGesture } from './engine';
import type { TrackerFrame } from './landmarks';
import { holdFrames, movementFrames, PATHS, POSES, seededRandom } from './testing/synthetic-hand';
import { dynamicGesture, staticGesture } from './test-helpers';

const random = seededRandom(42);
const FIST = staticGesture('fist', POSES.fist, random);
const OPEN = staticGesture('open', POSES.open, random, { holdMs: 300, cooldownMs: 500 });
const PEACE = staticGesture('peace', POSES.peace, random);
const SWIPE_LEFT = dynamicGesture('swipe-left', PATHS.swipeLeft, random);
const SWIPE_RIGHT = dynamicGesture('swipe-right', PATHS.swipeRight, random);

function config(
  gestures: EngineGesture[],
  activation: Partial<EngineConfig['activation']> = {},
): EngineConfig {
  return {
    gestures,
    mirror: true,
    gestureSize: 1,
    activation: {
      mode: 'always',
      armGestureId: null,
      disarmGestureId: null,
      idleTimeoutMs: 5000,
      ...activation,
    },
  };
}

function run(engine: Engine, frames: TrackerFrame[]): EngineEvent[] {
  return frames.flatMap((f) => engine.process(f).events);
}

function fired(events: EngineEvent[]) {
  return events.filter((e): e is Extract<EngineEvent, { type: 'fired' }> => e.type === 'fired');
}

const r = () => seededRandom(7);
const hold = (pose: keyof typeof POSES, startTime: number, durationMs: number) =>
  holdFrames({ pose: POSES[pose], durationMs, startTime, random: r() });
const gap = (startTime: number, durationMs: number): TrackerFrame[] =>
  Array.from({ length: Math.floor(durationMs / 33) }, (_, i) => ({
    timestamp: startTime + i * 33,
    hands: [],
  }));

describe('static gestures', () => {
  it('fires once per hold (release to re-arm), even when held for a long time', () => {
    const engine = new Engine(config([FIST, PEACE]));
    const events = fired(run(engine, hold('fist', 0, 4000)));
    expect(events.map((e) => e.gestureId)).toEqual(['fist']);
    expect(events[0]!.dispatch).toBe(true);
  });

  it('fires again after the hand leaves the shape', () => {
    const engine = new Engine(config([FIST, PEACE]));
    const events = fired(
      run(engine, [...hold('fist', 0, 600), ...gap(633, 500), ...hold('fist', 1200, 600)]),
    );
    expect(events.map((e) => e.gestureId)).toEqual(['fist', 'fist']);
  });

  it('waits for holdMs before firing', () => {
    const engine = new Engine(config([OPEN]));
    const events = fired(run(engine, hold('open', 1000, 1000)));
    expect(events).toHaveLength(1);
    expect(events[0]!.at - 1000).toBeGreaterThanOrEqual(300);
  });

  it('does not fire for a shape held shorter than holdMs', () => {
    const engine = new Engine(
      config([staticGesture('fist', POSES.fist, seededRandom(3), { holdMs: 1000 })]),
    );
    expect(fired(run(engine, hold('fist', 0, 600)))).toEqual([]);
  });

  it('repeat mode fires every cooldown while held', () => {
    const engine = new Engine(config([{ ...FIST, repeat: true, cooldownMs: 500 }]));
    const n = fired(run(engine, hold('fist', 0, 2600))).length;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(6);
  });

  it('respects the cooldown between separate holds', () => {
    const engine = new Engine(config([{ ...FIST, cooldownMs: 5000 }]));
    const events = fired(
      run(engine, [...hold('fist', 0, 500), ...gap(533, 400), ...hold('fist', 1000, 500)]),
    );
    expect(events).toHaveLength(1);
  });

  it('only fires static gestures while the hand is still', () => {
    const engine = new Engine(config([OPEN]));
    // An open hand swiping across the picture must not trigger "open".
    const events = fired(
      run(
        engine,
        movementFrames({ path: PATHS.swipeLeft, durationMs: 400, restMs: 0, random: r() }),
      ),
    );
    expect(events).toEqual([]);
  });

  it('never fires for an unrecorded pose', () => {
    const engine = new Engine(config([FIST, PEACE]));
    expect(fired(run(engine, hold('thumbUp', 0, 3000)))).toEqual([]);
  });
});

describe('dynamic gestures', () => {
  it('fires once per swipe', () => {
    const engine = new Engine(config([SWIPE_LEFT, SWIPE_RIGHT]));
    const events = fired(
      run(engine, movementFrames({ path: PATHS.swipeLeft, durationMs: 450, random: r() })),
    );
    expect(events.map((e) => e.gestureId)).toEqual(['swipe-left']);
  });

  it('ignores movements smaller than the gesture-size setting', () => {
    const engine = new Engine({ ...config([SWIPE_LEFT]), gestureSize: 3 });
    const frames = movementFrames({ path: PATHS.swipeLeft, durationMs: 450, random: r() });
    expect(fired(run(engine, frames))).toEqual([]);
  });

  it('a small gesture size accepts small movements', () => {
    const engine = new Engine({ ...config([SWIPE_LEFT]), gestureSize: 0.4 });
    const frames = movementFrames({
      path: PATHS.swipeLeft,
      durationMs: 400,
      size: 0.35,
      random: r(),
    });
    expect(fired(run(engine, frames)).map((e) => e.gestureId)).toEqual(['swipe-left']);
  });

  it('suppresses the quick return stroke after a swipe', () => {
    const engine = new Engine(config([SWIPE_LEFT, SWIPE_RIGHT]));
    const there = movementFrames({
      path: PATHS.swipeLeft,
      durationMs: 400,
      restMs: 150,
      random: r(),
    });
    const back = movementFrames({
      path: (u) => {
        const [x, y] = PATHS.swipeRight(u);
        return [x - 3, y];
      },
      durationMs: 300,
      restMs: 0,
      startTime: there[there.length - 1]!.timestamp + 33,
      random: r(),
    });
    const events = fired(run(engine, [...there, ...back]));
    expect(events.map((e) => e.gestureId)).toEqual(['swipe-left']);
  });
});

describe('activation and kill switch', () => {
  const armed = () =>
    new Engine(
      config([OPEN, FIST, SWIPE_LEFT], {
        mode: 'armed',
        armGestureId: 'open',
        idleTimeoutMs: 4000,
      }),
    );

  it('blocks actions until armed', () => {
    const engine = armed();
    const events = fired(run(engine, hold('fist', 0, 600)));
    expect(events[0]).toMatchObject({ gestureId: 'fist', dispatch: false, blockedBy: 'not-armed' });
  });

  it('arms with the arm gesture, then dispatches', () => {
    const engine = armed();
    const events = run(engine, [
      ...hold('open', 0, 600),
      ...gap(633, 300),
      ...hold('fist', 1000, 600),
    ]);
    expect(events.find((e) => e.type === 'armed')).toMatchObject({ by: 'open' });
    expect(fired(events).find((e) => e.gestureId === 'fist')).toMatchObject({ dispatch: true });
    expect(fired(events).find((e) => e.gestureId === 'open')).toMatchObject({
      dispatch: false,
      blockedBy: 'control',
    });
  });

  it('showing the arm gesture again keeps it armed (no accidental toggle)', () => {
    const engine = armed();
    const events = run(engine, [
      ...hold('open', 0, 600),
      ...gap(633, 400),
      ...hold('open', 1100, 600),
    ]);
    expect(
      events.filter((e) => e.type === 'armed' || e.type === 'disarmed').map((e) => e.type),
    ).toEqual(['armed']);
    expect(engine.armed).toBe(true);
  });

  it('a swipe made with an open hand does not re-trigger the open-hand gesture', () => {
    const engine = new Engine(config([OPEN, SWIPE_LEFT]));
    const events = fired(
      run(engine, [
        ...hold('open', 0, 800),
        ...movementFrames({
          path: PATHS.swipeLeft,
          durationMs: 450,
          random: r(),
          startTime: 833,
          restMs: 400,
        }),
      ]),
    );
    expect(events.map((e) => e.gestureId)).toEqual(['open', 'swipe-left']);
  });

  it('a separate disarm gesture disarms', () => {
    const engine = new Engine(
      config([OPEN, FIST, PEACE], {
        mode: 'armed',
        armGestureId: 'open',
        disarmGestureId: 'peace',
      }),
    );
    run(engine, [...hold('open', 0, 600), ...gap(633, 300), ...hold('peace', 1000, 600)]);
    expect(engine.armed).toBe(false);
  });

  it('disarms after the idle timeout', () => {
    const engine = armed();
    run(engine, hold('open', 0, 600));
    expect(engine.armed).toBe(true);
    expect(engine.tick(3000)).toEqual([]);
    expect(engine.tick(5000)).toEqual([{ type: 'disarmed', at: 5000, reason: 'idle' }]);
  });

  it('activity keeps it armed', () => {
    const engine = armed();
    run(engine, [...hold('open', 0, 600), ...gap(633, 2400), ...hold('fist', 3000, 600)]);
    expect(engine.tick(6000)).toEqual([]);
    expect(engine.armed).toBe(true);
  });

  it('kill blocks everything and disarms; resume does not re-arm', () => {
    const engine = armed();
    run(engine, hold('open', 0, 600));
    expect(engine.kill(700)).toEqual([{ type: 'disarmed', at: 700, reason: 'kill' }]);
    const blocked = fired(run(engine, [...gap(733, 300), ...hold('fist', 1100, 600)]));
    expect(blocked[0]).toMatchObject({ dispatch: false, blockedBy: 'killed' });
    // The arm gesture cannot arm while killed.
    run(engine, [...gap(1733, 300), ...hold('open', 2100, 600)]);
    expect(engine.armed).toBe(false);
    engine.resume();
    expect(engine.killed).toBe(false);
    expect(engine.armed).toBe(false);
  });

  it('kill also blocks always-mode actions', () => {
    const engine = new Engine(config([FIST]));
    engine.kill(0);
    expect(fired(run(engine, hold('fist', 100, 600)))[0]).toMatchObject({
      dispatch: false,
      blockedBy: 'killed',
    });
  });

  it('arm/disarm gestures never dispatch, even in always mode', () => {
    const engine = new Engine(config([OPEN, FIST], { mode: 'always', armGestureId: 'open' }));
    expect(fired(run(engine, hold('open', 0, 800)))[0]).toMatchObject({
      dispatch: false,
      blockedBy: 'control',
    });
    expect(fired(run(engine, hold('fist', 2000, 800)))[0]).toMatchObject({ dispatch: true });
  });

  it('can be armed from the UI without a gesture', () => {
    const engine = armed();
    expect(engine.setArmed(true, 0)).toEqual([{ type: 'armed', at: 0, by: 'ui' }]);
    expect(fired(run(engine, hold('fist', 100, 600)))[0]).toMatchObject({ dispatch: true });
  });
});

describe('robustness', () => {
  it('handles frames without hands', () => {
    const engine = new Engine(config([FIST]));
    expect(engine.process({ timestamp: 0, hands: [] })).toMatchObject({ hand: null, events: [] });
  });

  it('can be reconfigured without losing kill state', () => {
    const engine = new Engine(config([FIST]));
    engine.kill(0);
    engine.configure(config([FIST, PEACE]));
    expect(engine.killed).toBe(true);
  });
});
