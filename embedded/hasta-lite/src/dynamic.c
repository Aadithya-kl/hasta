/*
 * Dynamic gestures: resampling, wrist-path normalisation and dynamic time warping.
 * Port of the scoring half of packages/core/src/dynamic.ts (segmenter.c has the rest).
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#include <math.h>

#include "hasta_lite.h"
#include "internal.h"

float hasta_js_round(float x) { return floorf(x + 0.5f); }

void hasta_frames_relative(hasta_frame *frames, size_t count) {
  float mean_palm = 0.0f;
  float t0, x0, y0, z0;
  size_t i;
  if (frames == NULL || count == 0) return;
  for (i = 0; i < count; i++) mean_palm += frames[i].palm;
  mean_palm /= (float)count;
  /* Core writes `mean || 1`: zero and NaN both fall back to 1. */
  if (!(mean_palm != 0.0f) || mean_palm != mean_palm) mean_palm = 1.0f;
  t0 = frames[0].t;
  x0 = frames[0].wrist[0];
  y0 = frames[0].wrist[1];
  z0 = frames[0].wrist[2];
  for (i = 0; i < count; i++) {
    frames[i].t = hasta_js_round(frames[i].t - t0);
    frames[i].wrist[0] = (frames[i].wrist[0] - x0) / mean_palm;
    frames[i].wrist[1] = (frames[i].wrist[1] - y0) / mean_palm;
    frames[i].wrist[2] = (frames[i].wrist[2] - z0) / mean_palm;
  }
}

/* Bounding box of a wrist path, grown one point at a time. */
typedef struct {
  float min_x, max_x, min_y, max_y;
} box2;

static void box_reset(box2 *box) {
  box->min_x = INFINITY;
  box->max_x = -INFINITY;
  box->min_y = INFINITY;
  box->max_y = -INFINITY;
}

static void box_add(box2 *box, float x, float y) {
  if (x < box->min_x) box->min_x = x;
  if (x > box->max_x) box->max_x = x;
  if (y < box->min_y) box->min_y = y;
  if (y > box->max_y) box->max_y = y;
}

/* The longer side of the box. */
static float box_extent(const box2 *box) {
  float w = box->max_x - box->min_x;
  float h = box->max_y - box->min_y;
  return w > h ? w : h;
}

float hasta_path_extent(const hasta_frame *frames, size_t count) {
  box2 box;
  size_t i;
  if (frames == NULL || count == 0) return 0.0f;
  box_reset(&box);
  for (i = 0; i < count; i++) box_add(&box, frames[i].wrist[0], frames[i].wrist[1]);
  return box_extent(&box);
}

hasta_status hasta_prepare(const hasta_frame *frames, size_t count, hasta_movement *out) {
  /* Resampled wrist positions; only x and y are used by the matcher. */
  float wrist[HASTA_MAX_FRAMES][2];
  const int n = HASTA_MAX_FRAMES;
  float first_t, duration, extent;
  box2 box;
  size_t j = 0;
  int i, k;
  if (frames == NULL || out == NULL) return HASTA_ERR_ARGUMENT;
  if (count == 0) return HASTA_ERR_TOO_SHORT;
  first_t = frames[0].t;
  duration = frames[count - 1].t - first_t;
  for (i = 0; i < n; i++) {
    /* Evenly spaced in time, then linear interpolation between the two nearest frames. */
    float t = first_t + (duration * (float)i) / (float)(n - 1);
    const hasta_frame *a;
    const hasta_frame *b;
    float span, f;
    while (j + 2 < count && frames[j + 1].t < t) j++;
    a = &frames[j];
    b = (j + 1 < count) ? &frames[j + 1] : a;
    span = b->t - a->t;
    f = 0.0f;
    if (span > 0.0f) {
      f = (t - a->t) / span;
      if (f < 0.0f) f = 0.0f;
      if (f > 1.0f) f = 1.0f;
    }
    wrist[i][0] = a->wrist[0] + (b->wrist[0] - a->wrist[0]) * f;
    wrist[i][1] = a->wrist[1] + (b->wrist[1] - a->wrist[1]) * f;
    for (k = 0; k < HASTA_FEATURES; k++) {
      out->shapes[i][k] = a->landmarks[k] + (b->landmarks[k] - a->landmarks[k]) * f;
    }
  }
  /* Scale so the longer side of the path's box is 1: small and large swipes look alike. */
  box_reset(&box);
  for (i = 0; i < n; i++) box_add(&box, wrist[i][0], wrist[i][1]);
  extent = box_extent(&box);
  if (!(extent != 0.0f) || extent != extent) extent = 1.0f;
  for (i = 0; i < n; i++) {
    out->xy[i][0] = (wrist[i][0] - wrist[0][0]) / extent;
    out->xy[i][1] = (wrist[i][1] - wrist[0][1]) / extent;
  }
  return HASTA_OK;
}

static float point_cost(const hasta_movement *a, int i, const hasta_movement *b, int j) {
  float dx = a->xy[i][0] - b->xy[j][0];
  float dy = a->xy[i][1] - b->xy[j][1];
  return sqrtf(dx * dx + dy * dy) +
         HASTA_SHAPE_WEIGHT * hasta_shape_distance(a->shapes[i], b->shapes[j]);
}

float hasta_movement_cost(const hasta_movement *a, const hasta_movement *b) {
  /* Two rows of the DTW table are enough: each cell only looks one row back. */
  float rows[2][HASTA_MAX_FRAMES + 1];
  float *prev = rows[0];
  float *cur = rows[1];
  const int n = HASTA_MAX_FRAMES;
  const int m = HASTA_MAX_FRAMES;
  const int longest = n > m ? n : m;
  int w, i, j;
  if (a == NULL || b == NULL) return INFINITY;
  /* Sakoe-Chiba band: point i may only match points near i * m / n. */
  w = (int)ceilf((float)longest * HASTA_DTW_BAND);
  if (w < (n > m ? n - m : m - n)) w = n > m ? n - m : m - n;
  for (j = 0; j <= m; j++) prev[j] = INFINITY;
  prev[0] = 0.0f;
  for (i = 1; i <= n; i++) {
    int centre = (int)hasta_js_round((float)(i * m) / (float)n);
    int j_start = centre - w < 1 ? 1 : centre - w;
    int j_end = centre + w > m ? m : centre + w;
    float *swap;
    for (j = 0; j <= m; j++) cur[j] = INFINITY;
    for (j = j_start; j <= j_end; j++) {
      float best = prev[j];
      if (cur[j - 1] < best) best = cur[j - 1];
      if (prev[j - 1] < best) best = prev[j - 1];
      cur[j] = point_cost(a, i - 1, b, j - 1) + best;
    }
    swap = prev;
    prev = cur;
    cur = swap;
  }
  return prev[m] / (float)longest;
}

size_t hasta_score_dynamic(const hasta_pack *pack, const hasta_movement *live, hasta_hand hand,
                           hasta_score *scores, size_t max_scores) {
  size_t count = 0;
  size_t g;
  if (pack == NULL || live == NULL || (scores == NULL && max_scores > 0)) return 0;
  for (g = 0; g < pack->gesture_count; g++) {
    const hasta_gesture *gesture = &pack->gestures[g];
    float best = INFINITY;
    hasta_score score;
    size_t t;
    if (gesture->kind != HASTA_KIND_DYNAMIC || gesture->dynamic_templates == NULL) continue;
    if (gesture->template_count == 0 || !hasta_hand_allowed(gesture->handedness, hand)) continue;
    for (t = 0; t < gesture->template_count; t++) {
      float c = hasta_movement_cost(live, &gesture->dynamic_templates[t]);
      if (c < best) best = c;
    }
    score.gesture = (int)g;
    score.distance = best;
    score.confidence = hasta_confidence(best, HASTA_DYNAMIC_SIGMA);
    count = hasta_insert_score(scores, count, max_scores, score);
  }
  return count;
}

hasta_status hasta_classify_movement(const hasta_pack *pack, const hasta_frame *frames,
                                     size_t count, hasta_hand hand, hasta_movement *scratch,
                                     hasta_decision *out, float *extent) {
  hasta_score scores[2];
  size_t scored = 0;
  float size;
  if (pack == NULL || out == NULL || scratch == NULL || (frames == NULL && count > 0)) {
    return HASTA_ERR_ARGUMENT;
  }
  size = hasta_path_extent(frames, count);
  if (extent != NULL) *extent = size;
  /* Like the engine: measure the raw movement before anything else. */
  if (!(size >= HASTA_BASE_MIN_EXTENT * pack->gesture_size)) {
    *out = hasta_decide(pack, NULL, 0, HASTA_AMBIGUITY_RATIO);
    out->rejected = HASTA_REJECT_TOO_SMALL;
    return HASTA_OK;
  }
  if (count >= 2) {
    hasta_status status = hasta_prepare(frames, count, scratch);
    if (status != HASTA_OK) return status;
    scored = hasta_score_dynamic(pack, scratch, hand, scores, 2);
  }
  *out = hasta_decide(pack, scores, scored, HASTA_AMBIGUITY_RATIO);
  return HASTA_OK;
}
