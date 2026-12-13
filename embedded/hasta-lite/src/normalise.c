/*
 * Normalisation method wrist-palm-v1 (RFC 0001, section 8.2).
 * Port of packages/core/src/normalise.ts.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#include <math.h>

#include "hasta_lite.h"

static float dist3(const hasta_point *a, const hasta_point *b) {
  float dx = a->x - b->x;
  float dy = a->y - b->y;
  float dz = a->z - b->z;
  return sqrtf(dx * dx + dy * dy + dz * dz);
}

float hasta_palm_size(const hasta_point points[HASTA_LANDMARKS]) {
  if (points == NULL) return 0.0f;
  return (dist3(&points[HASTA_LM_MIDDLE_MCP], &points[HASTA_LM_WRIST]) +
          dist3(&points[HASTA_LM_PINKY_MCP], &points[HASTA_LM_INDEX_MCP])) /
         2.0f;
}

hasta_status hasta_normalise(const hasta_point points[HASTA_LANDMARKS], hasta_hand hand,
                             int mirror, float out[HASTA_FEATURES]) {
  float size;
  float flip;
  hasta_point wrist;
  int i;
  if (points == NULL || out == NULL) return HASTA_ERR_ARGUMENT;
  size = hasta_palm_size(points);
  /* Written as !(a > b) so NaN also counts as degenerate, like core. */
  if (!(size > HASTA_MIN_PALM)) return HASTA_ERR_DEGENERATE;
  wrist = points[HASTA_LM_WRIST];
  flip = (mirror && hand == HASTA_HAND_LEFT) ? -1.0f : 1.0f;
  for (i = 0; i < HASTA_LANDMARKS; i++) {
    out[i * 3] = (flip * (points[i].x - wrist.x)) / size;
    out[i * 3 + 1] = (points[i].y - wrist.y) / size;
    out[i * 3 + 2] = (points[i].z - wrist.z) / size;
  }
  return HASTA_OK;
}
