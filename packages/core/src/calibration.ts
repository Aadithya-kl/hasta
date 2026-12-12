/**
 * Helpers for recording: averaging samples and suggesting a threshold right after
 * recording, so a new gesture works immediately without a training step.
 */
import { confidenceFromDistance, shapeDistance, STATIC_SIGMA } from './confidence';
import { DynamicRecogniser, type MotionFrame } from './dynamic';
import { FEATURE_LENGTH } from './landmarks';

/** Average several normalised shapes into one steadier template. */
export function averageShapes(shapes: ReadonlyArray<ArrayLike<number>>): number[] {
  const out = new Array<number>(FEATURE_LENGTH).fill(0);
  if (shapes.length === 0) return out;
  for (const s of shapes) for (let i = 0; i < FEATURE_LENGTH; i++) out[i]! += s[i] as number;
  return out.map((v) => v / shapes.length);
}

export interface ThresholdSuggestion {
  /** Suggested minimum confidence. */
  threshold: number;
  /** How well each recorded sample is recognised by the others (leave-one-out), 0–1. */
  selfConfidence: number[];
  /** Another gesture that looks too similar, if any, with its best confidence. */
  conflict: { id: string; confidence: number } | null;
}

export const MIN_SUGGESTED = 0.45;
export const MAX_SUGGESTED = 0.85;
const DEFAULT_SUGGESTED = 0.7;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function suggestionFrom(self: number[], conflict: ThresholdSuggestion['conflict']): number {
  // Below the worst recorded sample, so all of them would be recognised…
  let t = self.length ? Math.min(...self) - 0.1 : DEFAULT_SUGGESTED;
  // …but above anything another gesture scores, if we can.
  if (conflict) t = Math.max(t, conflict.confidence + 0.05);
  return Math.round(clamp(t, MIN_SUGGESTED, MAX_SUGGESTED) * 100) / 100;
}

/**
 * Suggest a threshold for a static gesture from its templates, and warn if another
 * gesture's templates would also match it.
 */
export function suggestStaticThreshold(
  templates: ReadonlyArray<ArrayLike<number>>,
  others: ReadonlyArray<{ id: string; templates: ReadonlyArray<ArrayLike<number>> }>,
): ThresholdSuggestion {
  const self: number[] = [];
  if (templates.length >= 2) {
    templates.forEach((t, i) => {
      let best = Infinity;
      templates.forEach((u, j) => {
        if (i !== j) best = Math.min(best, shapeDistance(t, u));
      });
      self.push(confidenceFromDistance(best, STATIC_SIGMA));
    });
  }
  let conflict: ThresholdSuggestion['conflict'] = null;
  for (const other of others) {
    for (const o of other.templates) {
      for (const t of templates) {
        const c = confidenceFromDistance(shapeDistance(o, t), STATIC_SIGMA);
        if (!conflict || c > conflict.confidence) conflict = { id: other.id, confidence: c };
      }
    }
  }
  if (conflict && conflict.confidence < 0.2) conflict = null;
  return { threshold: suggestionFrom(self, conflict), selfConfidence: self, conflict };
}

/** The same for a dynamic gesture, using DTW between recordings. */
export function suggestDynamicThreshold(
  templates: ReadonlyArray<readonly MotionFrame[]>,
  others: ReadonlyArray<{ id: string; templates: ReadonlyArray<readonly MotionFrame[]> }>,
): ThresholdSuggestion {
  const self: number[] = [];
  if (templates.length >= 2) {
    templates.forEach((t, i) => {
      const rest = new DynamicRecogniser([
        { id: 'self', handedness: 'any', templates: templates.filter((_, j) => j !== i) },
      ]);
      self.push(rest.score(t, 'right')[0]?.confidence ?? 0);
    });
  }
  let conflict: ThresholdSuggestion['conflict'] = null;
  const mine = new DynamicRecogniser([{ id: 'mine', handedness: 'any', templates }]);
  for (const other of others) {
    for (const o of other.templates) {
      const c = mine.score(o, 'right')[0]?.confidence ?? 0;
      if (!conflict || c > conflict.confidence) conflict = { id: other.id, confidence: c };
    }
  }
  if (conflict && conflict.confidence < 0.2) conflict = null;
  return { threshold: suggestionFrom(self, conflict), selfConfidence: self, conflict };
}
