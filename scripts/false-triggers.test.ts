/**
 * False-trigger benchmark on synthetic data (no real person's hands).
 *
 * Simulates a long session of "everyday" hand activity that is NOT meant as a gesture
 * (random hand shapes held for a while, random fidgeting movements, the hand leaving
 * the frame) and counts how often the example packs would have pressed a key. It also
 * checks that deliberate gestures with natural variation are still recognised.
 *
 *   pnpm exec vitest run scripts/false-triggers.test.ts   (prints a table)
 *
 * The numbers are used in docs/phase-0-report.md. Synthetic hands are kinder than real
 * ones (no motion blur, no tracking dropouts), so treat them as a lower bound and see
 * docs/good-first-issues.md for the real-hand benchmark issue.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Engine, engineConfigFromPack, type TrackerFrame } from '@hasta/core';
import {
  holdFrames,
  movementFrames,
  PATHS,
  POSES,
  randomPose,
  seededRandom,
  type PathFn,
  type PathName,
  type PoseName,
} from '@hasta/core/testing';
import { parsePack, type Pack } from '@hasta/pack';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SESSION_MINUTES = 20;

function loadPack(file: string): Pack {
  const result = parsePack(readFileSync(ROOT + 'packs/examples/' + file, 'utf8'));
  if (!result.ok) throw new Error(`${file} is invalid`);
  return result.pack;
}

/** Concatenate segments so timestamps keep increasing. */
class Timeline {
  frames: TrackerFrame[] = [];
  now = 0;
  add(make: (start: number) => TrackerFrame[]): void {
    const seg = make(this.now);
    this.frames.push(...seg);
    this.now = (seg.at(-1)?.timestamp ?? this.now) + 1000 / 30;
  }
  absent(ms: number): void {
    this.add((start) =>
      Array.from({ length: Math.round(ms / (1000 / 30)) }, (_, i) => ({
        timestamp: start + (i * 1000) / 30,
        hands: [],
      })),
    );
  }
}

/** A random smooth path through a few waypoints (fidgeting, reaching, scratching). */
function fidgetPath(random: () => number): PathFn {
  const segments = 2 + Math.floor(random() * 4);
  const pts = Array.from(
    { length: segments + 1 },
    () => [(random() - 0.5) * 5, (random() - 0.5) * 5] as const,
  );
  return (u) => {
    const k = Math.min(segments - 1, Math.floor(u * segments));
    const f = u * segments - k;
    const a = pts[k]!;
    const b = pts[k + 1]!;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
}

/** Everyday activity that is not meant as a gesture. */
function everydaySession(seed: number, minutes: number): TrackerFrame[] {
  const random = seededRandom(seed);
  const tl = new Timeline();
  while (tl.now < minutes * 60_000) {
    const r = random();
    if (r < 0.45) {
      const pose = randomPose(random);
      tl.add((startTime) =>
        holdFrames({ pose, durationMs: 800 + random() * 3200, random, startTime }),
      );
    } else if (r < 0.85) {
      const path = fidgetPath(random);
      const pose = randomPose(random);
      tl.add((startTime) =>
        movementFrames({
          path,
          pose,
          durationMs: 500 + random() * 1500,
          size: 0.5 + random(),
          random,
          startTime,
        }),
      );
    } else {
      tl.absent(500 + random() * 2500);
    }
  }
  return tl.frames;
}

interface Run {
  dispatched: number;
  minutes: number;
  byGesture: Record<string, number>;
}

function run(pack: Pack, frames: TrackerFrame[], mode: 'always' | 'armed'): Run {
  const engine = new Engine(
    engineConfigFromPack({ ...pack, activation: { ...pack.activation, mode } }),
  );
  // Only gestures with an action can press a key.
  const bound = new Set(pack.bindings.filter((b) => b.enabled).map((b) => b.gestureId));
  let dispatched = 0;
  const byGesture: Record<string, number> = {};
  for (const frame of frames) {
    for (const e of engine.process(frame).events) {
      if (e.type === 'fired' && e.dispatch && bound.has(e.gestureId)) {
        dispatched++;
        byGesture[e.gestureId] = (byGesture[e.gestureId] ?? 0) + 1;
      }
    }
    engine.tick(frame.timestamp);
  }
  const minutes = (frames.at(-1)!.timestamp - frames[0]!.timestamp) / 60_000;
  return { dispatched, minutes, byGesture };
}

/** Deliberate gestures with natural variation: how many are recognised correctly? */
function deliberate(pack: Pack, seed: number, trials: number) {
  const random = seededRandom(seed);
  const control = new Set([pack.activation.armGestureId, pack.activation.disarmGestureId]);
  const statics = pack.gestures.filter(
    (g) => g.kind === 'static' && g.id in POSE_FOR && !control.has(g.id),
  );
  const dynamics = pack.gestures.filter((g) => g.kind === 'dynamic' && g.id in PATH_FOR);
  let correct = 0;
  let wrong = 0;
  let total = 0;
  for (let i = 0; i < trials; i++) {
    const engine = new Engine(
      engineConfigFromPack({ ...pack, activation: { ...pack.activation, mode: 'always' } }),
    );
    const useStatic = i % 2 === 0 && statics.length > 0;
    const target = useStatic
      ? statics[i % statics.length]!
      : dynamics[i % Math.max(1, dynamics.length)]!;
    if (!target) continue;
    const frames = useStatic
      ? holdFrames({
          pose: POSES[POSE_FOR[target.id]!],
          durationMs: 1500,
          random,
          noise: 0.03 + random() * 0.03,
        })
      : movementFrames({
          path: PATHS[PATH_FOR[target.id]!],
          durationMs: 300 + random() * 700,
          size: 0.8 + random() * 0.6,
          random,
        });
    const fired = frames.flatMap((f) =>
      engine.process(f).events.flatMap((e) =>
        // Control gestures (arm/disarm) never press keys, so they are not "wrong".
        e.type === 'fired' && e.blockedBy !== 'control' ? [e.gestureId] : [],
      ),
    );
    total++;
    if (fired.includes(target.id)) correct++;
    if (fired.some((id) => id !== target.id)) wrong++;
  }
  return { correct, wrong, total };
}

const POSE_FOR: Record<string, PoseName> = {
  'open-palm': 'open',
  fist: 'fist',
  'thumb-up': 'thumbUp',
  peace: 'peace',
};
const PATH_FOR: Record<string, PathName> = {
  'swipe-left': 'swipeLeft',
  'swipe-right': 'swipeRight',
  'swipe-up': 'swipeUp',
  'swipe-down': 'swipeDown',
};

describe('false-trigger benchmark (synthetic)', () => {
  const frames = everydaySession(2026, SESSION_MINUTES);

  for (const file of ['one-hand-presenter.hasta', 'media-controls.hasta']) {
    it(`${file}`, () => {
      const pack = loadPack(file);
      const always = run(pack, frames, 'always');
      const armed = run(pack, frames, 'armed');
      const hits = deliberate(pack, 11, 200);
      const perMin = (r: Run) => (r.dispatched / r.minutes).toFixed(2);
      console.info(
        [
          `\n${file}: ${always.minutes.toFixed(1)} min of synthetic everyday activity`,
          `  false triggers, always on:   ${always.dispatched} (${perMin(always)}/min) ${JSON.stringify(always.byGesture)}`,
          `  false triggers, arm gesture: ${armed.dispatched} (${perMin(armed)}/min)`,
          `  deliberate gestures:         ${hits.correct}/${hits.total} recognised, ${hits.wrong} also fired a wrong action`,
        ].join('\n'),
      );
      // Guard rails, so a change that makes things much worse fails CI.
      expect(always.dispatched / always.minutes).toBeLessThan(3);
      expect(armed.dispatched).toBeLessThanOrEqual(always.dispatched);
      expect(hits.correct / hits.total).toBeGreaterThan(0.9);
      expect(hits.wrong / hits.total).toBeLessThan(0.05);
    }, 60_000); // 20 simulated minutes per pack: slow CI runners need more than 5 s
  }
});
