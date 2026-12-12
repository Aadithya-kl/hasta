/**
 * Static gestures: nearest-template matching.
 *
 * Each gesture has a few recorded templates (normalised hand shapes). For a live hand we
 * find the closest template of every gesture; the gesture's distance is that closest
 * one. No training step: adding a template takes effect immediately.
 */
import { confidenceFromDistance, shapeDistance, STATIC_SIGMA } from './confidence';
import { handAllowed, type Hand, type HandRule } from './landmarks';

export interface StaticModel {
  id: string;
  handedness: HandRule;
  /** Normalised shapes, 63 numbers each. */
  templates: ReadonlyArray<ArrayLike<number>>;
}

export interface Score {
  id: string;
  distance: number;
  confidence: number;
}

/** Score a live hand shape against every gesture that accepts this hand. Best first. */
export function scoreStatic(
  models: readonly StaticModel[],
  shape: ArrayLike<number>,
  hand: Hand,
): Score[] {
  const scores: Score[] = [];
  for (const model of models) {
    if (!handAllowed(model.handedness, hand) || model.templates.length === 0) continue;
    let best = Infinity;
    for (const template of model.templates) {
      best = Math.min(best, shapeDistance(shape, template));
    }
    scores.push({
      id: model.id,
      distance: best,
      confidence: confidenceFromDistance(best, STATIC_SIGMA),
    });
  }
  return scores.sort((a, b) => a.distance - b.distance);
}

export type Rejection = 'no-gestures' | 'below-threshold' | 'ambiguous';

export interface Decision {
  /** The accepted gesture, or null for "unknown". */
  match: Score | null;
  /** Best candidate even if rejected (for the live confidence meter). */
  best: Score | null;
  rejected: Rejection | null;
}

/**
 * If the runner-up is almost as close as the winner, we cannot tell them apart, so we
 * say "unknown" rather than guess. 0.8 means the winner must be at least 20% closer.
 */
export const AMBIGUITY_RATIO = 0.8;

/** Apply the per-gesture threshold and the ambiguity rule to a ranked score list. */
export function decide(
  scores: readonly Score[],
  thresholdOf: (id: string) => number,
  ambiguityRatio = AMBIGUITY_RATIO,
): Decision {
  const best = scores[0] ?? null;
  if (!best) return { match: null, best: null, rejected: 'no-gestures' };
  if (best.confidence < thresholdOf(best.id))
    return { match: null, best, rejected: 'below-threshold' };
  const second = scores[1];
  if (second && second.distance > 0 && best.distance / second.distance > ambiguityRatio) {
    return { match: null, best, rejected: 'ambiguous' };
  }
  return { match: best, best, rejected: null };
}
