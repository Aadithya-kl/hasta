/*
 * Helpers shared between the library's source files. Not part of the public API.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#ifndef HASTA_LITE_INTERNAL_H
#define HASTA_LITE_INTERNAL_H

#include "hasta_lite.h"

/** Insert into a best-first list of at most max_scores entries; returns the new count. */
size_t hasta_insert_score(hasta_score *scores, size_t count, size_t max_scores,
                          hasta_score score);

/** JavaScript's Math.round: halves round up (towards +infinity). */
float hasta_js_round(float x);

#endif
