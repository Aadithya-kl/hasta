/*
 * Motion segmenter: splits a stream of frames into separate movements.
 * Port of MotionSegmenter in packages/core/src/dynamic.ts with DEFAULT_SEGMENTER.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#include <math.h>

#include "hasta_lite.h"

#define HISTORY_MAX (HASTA_SEG_PRE_ROLL + 1)

void hasta_segmenter_cancel(hasta_segmenter *seg) {
  if (seg == NULL) return;
  seg->count = 0;
  seg->moving = 0;
  seg->history_count = 0;
  seg->window_count = 0;
  seg->speed = 0.0f;
  seg->slow = 0;
  seg->slow_since = 0.0f;
}

hasta_status hasta_segmenter_init(hasta_segmenter *seg, hasta_frame *buffer, size_t capacity) {
  if (seg == NULL || buffer == NULL || capacity < HISTORY_MAX) return HASTA_ERR_ARGUMENT;
  seg->buffer = buffer;
  seg->capacity = capacity;
  hasta_segmenter_cancel(seg);
  return HASTA_OK;
}

int hasta_segmenter_moving(const hasta_segmenter *seg) { return seg != NULL && seg->moving; }

float hasta_segmenter_speed(const hasta_segmenter *seg) { return seg ? seg->speed : 0.0f; }

static void window_drop_oldest(hasta_segmenter *seg) {
  size_t i;
  for (i = 1; i < seg->window_count; i++) seg->window[i - 1] = seg->window[i];
  seg->window_count--;
}

/*
 * Speed = distance travelled over the last ~100 ms. Measuring over a window rather than
 * between two frames cancels out tracker jitter, which would otherwise look like motion.
 */
static void update_speed(hasta_segmenter *seg, const hasta_frame *frame) {
  const hasta_speed_sample *oldest;
  hasta_speed_sample sample;
  float dt, dx, dy;
  /* Out-of-order or repeated timestamps keep the previous speed. */
  if (seg->window_count > 0 && frame->t <= seg->window[seg->window_count - 1].t) return;
  if (seg->window_count == HASTA_SPEED_WINDOW_MAX) window_drop_oldest(seg);
  sample.t = frame->t;
  sample.x = frame->wrist[0];
  sample.y = frame->wrist[1];
  seg->window[seg->window_count++] = sample;
  while (seg->window_count > 2 &&
         frame->t - seg->window[1].t >= HASTA_SEG_SPEED_WINDOW_MS) {
    window_drop_oldest(seg);
  }
  oldest = &seg->window[0];
  dt = (frame->t - oldest->t) / 1000.0f;
  if (dt <= 0.0f || frame->palm <= 0.0f) {
    seg->speed = 0.0f;
    return;
  }
  dx = frame->wrist[0] - oldest->x;
  dy = frame->wrist[1] - oldest->y;
  seg->speed = sqrtf(dx * dx + dy * dy) / frame->palm / dt;
}

static void history_push(hasta_segmenter *seg, const hasta_frame *frame) {
  size_t i;
  if (seg->history_count == HISTORY_MAX) {
    for (i = 1; i < HISTORY_MAX; i++) seg->history[i - 1] = seg->history[i];
    seg->history_count--;
  }
  seg->history[seg->history_count++] = *frame;
}

size_t hasta_segmenter_push(hasta_segmenter *seg, const hasta_frame *frame) {
  float first_t;
  size_t i;
  if (seg == NULL || frame == NULL || seg->buffer == NULL) return 0;
  /* A long gap starts afresh instead of looking like a jump. */
  if (seg->window_count > 0 &&
      frame->t - seg->window[seg->window_count - 1].t > HASTA_SEG_MAX_GAP_MS) {
    hasta_segmenter_cancel(seg);
  }
  update_speed(seg, frame);
  history_push(seg, frame);

  if (!seg->moving) {
    if (seg->speed > HASTA_SEG_START_SPEED) {
      /* Keep the pre-roll so the beginning of the motion is not lost. */
      for (i = 0; i < seg->history_count; i++) seg->buffer[i] = seg->history[i];
      seg->count = seg->history_count;
      seg->moving = 1;
      seg->slow = 0;
    }
    return 0;
  }

  if (seg->count == seg->capacity) {
    /* The movement does not fit: drop it, as core drops one that lasts too long. */
    hasta_segmenter_cancel(seg);
    return 0;
  }
  seg->buffer[seg->count++] = *frame;
  first_t = seg->buffer[0].t;
  if (frame->t - first_t > HASTA_SEG_MAX_DURATION_MS) {
    hasta_segmenter_cancel(seg);
    return 0;
  }
  if (seg->speed < HASTA_SEG_STOP_SPEED) {
    if (!seg->slow) {
      seg->slow = 1;
      seg->slow_since = frame->t;
    }
    if (frame->t - seg->slow_since >= HASTA_SEG_STOP_HOLD_MS) {
      size_t done = seg->count;
      seg->count = 0;
      seg->moving = 0;
      seg->slow = 0;
      return frame->t - first_t >= HASTA_SEG_MIN_DURATION_MS ? done : 0;
    }
  } else {
    seg->slow = 0;
  }
  return 0;
}
