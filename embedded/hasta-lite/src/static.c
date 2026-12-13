/*
 * Distances, confidence and static gestures (nearest template).
 * Port of packages/core/src/confidence.ts and static-recogniser.ts.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#include <math.h>

#include "hasta_lite.h"
#include "internal.h"

float hasta_shape_distance(const float a[HASTA_FEATURES], const float b[HASTA_FEATURES]) {
  float sum = 0.0f;
  int i;
  for (i = 0; i < HASTA_LANDMARKS; i++) {
    float dx = a[i * 3] - b[i * 3];
    float dy = a[i * 3 + 1] - b[i * 3 + 1];
    float dz = (a[i * 3 + 2] - b[i * 3 + 2]) * HASTA_Z_WEIGHT;
    sum += dx * dx + dy * dy + dz * dz;
  }
  return sqrtf(sum / (float)HASTA_LANDMARKS);
}

float hasta_confidence(float distance, float sigma) {
  float r = distance / sigma;
  return expf(-r * r);
}

int hasta_hand_allowed(hasta_hand_rule rule, hasta_hand hand) {
  if (rule == HASTA_RULE_ANY) return 1;
  if (rule == HASTA_RULE_LEFT) return hand == HASTA_HAND_LEFT;
  return hand == HASTA_HAND_RIGHT;
}

size_t hasta_insert_score(hasta_score *scores, size_t count, size_t max_scores,
                          hasta_score score) {
  size_t pos = 0;
  size_t k;
  /*
   * Core sorts with a stable sort, so equal distances keep pack order: the new score
   * goes after every score that is not further away.
   */
  while (pos < count && !(score.distance < scores[pos].distance)) pos++;
  if (pos >= max_scores) return count;
  if (count < max_scores) count++;
  for (k = count - 1; k > pos; k--) scores[k] = scores[k - 1];
  scores[pos] = score;
  return count;
}

size_t hasta_score_static(const hasta_pack *pack, const float shape[HASTA_FEATURES],
                          hasta_hand hand, hasta_score *scores, size_t max_scores) {
  size_t count = 0;
  size_t g;
  if (pack == NULL || shape == NULL || (scores == NULL && max_scores > 0)) return 0;
  for (g = 0; g < pack->gesture_count; g++) {
    const hasta_gesture *gesture = &pack->gestures[g];
    float best = INFINITY;
    hasta_score score;
    size_t t;
    if (gesture->kind != HASTA_KIND_STATIC || gesture->static_templates == NULL) continue;
    if (!hasta_hand_allowed(gesture->handedness, hand) || gesture->template_count == 0) continue;
    for (t = 0; t < gesture->template_count; t++) {
      float d = hasta_shape_distance(shape, gesture->static_templates[t]);
      if (d < best) best = d;
    }
    score.gesture = (int)g;
    score.distance = best;
    score.confidence = hasta_confidence(best, HASTA_STATIC_SIGMA);
    count = hasta_insert_score(scores, count, max_scores, score);
  }
  return count;
}

hasta_decision hasta_decide(const hasta_pack *pack, const hasta_score *scores, size_t count,
                            float ambiguity_ratio) {
  hasta_decision decision;
  float threshold = 1.0f;
  decision.match = -1;
  decision.has_best = 0;
  decision.best.gesture = -1;
  decision.best.distance = INFINITY;
  decision.best.confidence = 0.0f;
  if (pack == NULL || scores == NULL || count == 0) {
    decision.rejected = HASTA_REJECT_NO_GESTURES;
    return decision;
  }
  decision.best = scores[0];
  decision.has_best = 1;
  /* Core falls back to a threshold of 1 for an unknown id. */
  if (scores[0].gesture >= 0 && (size_t)scores[0].gesture < pack->gesture_count) {
    threshold = pack->gestures[scores[0].gesture].threshold;
  }
  if (scores[0].confidence < threshold) {
    decision.rejected = HASTA_REJECT_BELOW_THRESHOLD;
    return decision;
  }
  /* If the runner-up is almost as close, we cannot tell them apart: say "unknown". */
  if (count > 1 && scores[1].distance > 0.0f &&
      scores[0].distance / scores[1].distance > ambiguity_ratio) {
    decision.rejected = HASTA_REJECT_AMBIGUOUS;
    return decision;
  }
  decision.match = scores[0].gesture;
  decision.rejected = HASTA_ACCEPTED;
  return decision;
}

hasta_status hasta_classify_static(const hasta_pack *pack,
                                   const hasta_point points[HASTA_LANDMARKS], hasta_hand hand,
                                   hasta_decision *out) {
  float shape[HASTA_FEATURES];
  hasta_score scores[2];
  size_t count;
  hasta_status status;
  if (pack == NULL || points == NULL || out == NULL) return HASTA_ERR_ARGUMENT;
  status = hasta_normalise(points, hand, pack->mirror, shape);
  if (status != HASTA_OK) return status;
  /* The decision only looks at the two best scores. */
  count = hasta_score_static(pack, shape, hand, scores, 2);
  *out = hasta_decide(pack, scores, count, HASTA_AMBIGUITY_RATIO);
  return HASTA_OK;
}
