import { describe, expect, it } from 'vitest';
import { decide, scoreStatic, type StaticModel } from './static-recogniser';
import { normaliseShape } from './normalise';
import {
  POSES,
  randomPose,
  sampleHand,
  seededRandom,
  type PoseName,
} from './testing/synthetic-hand';
import { shapeOf, staticTemplates } from './test-helpers';

const NAMES: PoseName[] = ['open', 'fist', 'point', 'peace', 'thumbUp'];

function models(seed: number): StaticModel[] {
  const random = seededRandom(seed);
  return NAMES.map((name) => ({
    id: name,
    handedness: 'any',
    templates: staticTemplates(POSES[name], random),
  }));
}

const threshold = () => 0.7;

describe('static recogniser', () => {
  it('recognises each recorded pose (≥ 95% of 200 noisy samples each)', () => {
    const m = models(1);
    const random = seededRandom(2);
    for (const name of NAMES) {
      let correct = 0;
      for (let i = 0; i < 200; i++) {
        const d = decide(
          scoreStatic(m, shapeOf(sampleHand({ pose: POSES[name], random, jitter: 0.5 })), 'right'),
          threshold,
        );
        if (d.match?.id === name) correct++;
        expect(d.match === null || d.match.id === name).toBe(true); // never the wrong gesture
      }
      expect(correct / 200).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('rejects random noise as unknown (1000 random point clouds)', () => {
    const m = models(3);
    const random = seededRandom(4);
    for (let i = 0; i < 1000; i++) {
      const cloud = Array.from({ length: 21 }, () => ({
        x: random(),
        y: random(),
        z: (random() - 0.5) * 0.2,
      }));
      const shape = normaliseShape(cloud, 'right', { mirror: true });
      if (!shape) continue;
      expect(decide(scoreStatic(m, shape, 'right'), threshold).match).toBeNull();
    }
  });

  it('rarely accepts random hand-like poses (< 5% of 2000)', () => {
    const m = models(5);
    const random = seededRandom(6);
    let accepted = 0;
    for (let i = 0; i < 2000; i++) {
      const d = decide(
        scoreStatic(m, shapeOf(sampleHand({ pose: randomPose(random), random })), 'right'),
        threshold,
      );
      if (d.match) accepted++;
    }
    expect(accepted / 2000).toBeLessThan(0.05);
  });

  it('a higher threshold rejects more', () => {
    const m = models(7);
    const random = seededRandom(8);
    const live = shapeOf(sampleHand({ pose: POSES.peace, random }));
    const scores = scoreStatic(m, live, 'right');
    expect(decide(scoreStatic(m, live, 'right'), () => 0.0).match?.id).toBe('peace');
    expect(decide(scores, () => 0.9999).rejected).toBe('below-threshold');
  });

  it('says "ambiguous" when two gestures are almost equally close', () => {
    const scores = [
      { id: 'a', distance: 0.1, confidence: 0.96 },
      { id: 'b', distance: 0.11, confidence: 0.95 },
    ];
    expect(decide(scores, () => 0.5).rejected).toBe('ambiguous');
  });

  it('respects handedness', () => {
    const random = seededRandom(9);
    const m: StaticModel[] = [
      { id: 'left-only', handedness: 'left', templates: staticTemplates(POSES.fist, random) },
    ];
    expect(scoreStatic(m, shapeOf(sampleHand({ pose: POSES.fist, random })), 'right')).toEqual([]);
    expect(scoreStatic(m, shapeOf(sampleHand({ pose: POSES.fist, random })), 'left')).toHaveLength(
      1,
    );
  });

  it('reports no-gestures when nothing is recorded', () => {
    expect(decide([], threshold).rejected).toBe('no-gestures');
  });
});
