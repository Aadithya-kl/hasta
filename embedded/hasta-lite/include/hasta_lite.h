/*
 * hasta-lite: the Hasta gesture recogniser in dependency-free C99.
 *
 * It implements the same algorithms and constants as the TypeScript package
 * @hasta/core (packages/core/src), so a pack recorded in Hasta Studio recognises the
 * same gestures here:
 *
 *   - normalisation `wrist-palm-v1` (RFC 0001, section 8),
 *   - static gestures: nearest template, RMS distance, confidence, threshold and
 *     ambiguity decision (RFC 0001, section 9),
 *   - dynamic gestures: a motion segmenter, resampling to 32 points, a wrist path scaled
 *     to a unit box and dynamic time warping with a Sakoe-Chiba band.
 *
 * Rules the code follows so it fits on a microcontroller:
 *   - no heap allocation: the caller owns every buffer, and limits are compile-time
 *     constants below;
 *   - no global state: everything lives in structs the caller passes in;
 *   - `float` maths only (sqrtf, expf, fabsf, floorf, ceilf from math.h).
 *
 * What it does NOT do: find the hand in a camera image. It needs 21 hand landmarks per
 * frame from a tracker (MediaPipe Hands or similar) running somewhere else.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#ifndef HASTA_LITE_H
#define HASTA_LITE_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ------------------------------------------------------------------------- */
/* Sizes and constants (must match packages/core)                              */
/* ------------------------------------------------------------------------- */

/** Landmarks per hand (MediaPipe Hands topology). */
#define HASTA_LANDMARKS 21
/** 21 landmarks x (x, y, z). */
#define HASTA_FEATURES 63
/** Points per resampled movement (core: RESAMPLE_POINTS). */
#define HASTA_MAX_FRAMES 32

/** Landmark indices used by the normalisation. */
#define HASTA_LM_WRIST 0
#define HASTA_LM_INDEX_MCP 5
#define HASTA_LM_MIDDLE_MCP 9
#define HASTA_LM_PINKY_MCP 17

/** Depth is noisier than x and y, so it counts half (core: Z_WEIGHT). */
#define HASTA_Z_WEIGHT 0.5f
/** Static confidence scale (core: STATIC_SIGMA). */
#define HASTA_STATIC_SIGMA 0.5f
/** Dynamic confidence scale (core: DYNAMIC_SIGMA). */
#define HASTA_DYNAMIC_SIGMA 0.3f
/** The winner must be at least 20 % closer than the runner-up (core: AMBIGUITY_RATIO). */
#define HASTA_AMBIGUITY_RATIO 0.8f
/** Weight of hand shape next to the wrist path in DTW (core: SHAPE_WEIGHT). */
#define HASTA_SHAPE_WEIGHT 0.15f
/** Sakoe-Chiba band as a fraction of the sequence length (core: DTW_BAND). */
#define HASTA_DTW_BAND 0.3f
/** Minimum movement size in palm units at gesture size 1 (core: BASE_MIN_EXTENT). */
#define HASTA_BASE_MIN_EXTENT 1.5f
/** Palm sizes at or below this are a degenerate hand (RFC 0001, 8.2). */
#define HASTA_MIN_PALM 1e-6f

/* Motion segmenter defaults (core: DEFAULT_SEGMENTER, MAX_GAP_MS, SPEED_WINDOW_MS). */
#define HASTA_SEG_START_SPEED 3.0f
#define HASTA_SEG_STOP_SPEED 1.5f
#define HASTA_SEG_STOP_HOLD_MS 120.0f
#define HASTA_SEG_MIN_DURATION_MS 120.0f
#define HASTA_SEG_MAX_DURATION_MS 2500.0f
#define HASTA_SEG_PRE_ROLL 2
#define HASTA_SEG_MAX_GAP_MS 250.0f
#define HASTA_SEG_SPEED_WINDOW_MS 100.0f
/** Static gestures only count while the wrist is slower than this (core: STILL_SPEED). */
#define HASTA_STILL_SPEED 2.0f

/*
 * Samples kept to measure speed over SPEED_WINDOW_MS. Core keeps every sample in the
 * last 100 ms; 16 covers trackers up to about 150 frames per second. At higher rates
 * the oldest samples are dropped, which shortens the window a little.
 */
#ifndef HASTA_SPEED_WINDOW_MAX
#define HASTA_SPEED_WINDOW_MAX 16
#endif

/* ------------------------------------------------------------------------- */
/* Types                                                                       */
/* ------------------------------------------------------------------------- */

typedef enum {
  HASTA_OK = 0,
  /** Palm size is not greater than 1e-6 (or is NaN): drop this frame. */
  HASTA_ERR_DEGENERATE = -1,
  /** A NULL pointer or an impossible size was passed. */
  HASTA_ERR_ARGUMENT = -2,
  /** A movement needs at least one frame (two to be scored). */
  HASTA_ERR_TOO_SHORT = -3
} hasta_status;

/** The person's anatomical hand (RFC 0001, 8.1). */
typedef enum { HASTA_HAND_RIGHT = 0, HASTA_HAND_LEFT = 1 } hasta_hand;

/** Which hands a gesture accepts. */
typedef enum { HASTA_RULE_ANY = 0, HASTA_RULE_LEFT = 1, HASTA_RULE_RIGHT = 2 } hasta_hand_rule;

typedef enum { HASTA_KIND_STATIC = 0, HASTA_KIND_DYNAMIC = 1 } hasta_kind;

/** One landmark in isotropic selfie-view image coordinates (RFC 0001, 8.1). */
typedef struct {
  float x, y, z;
} hasta_point;

/**
 * One frame of a movement.
 *
 * Fed to the segmenter, `t` is a timestamp in ms, `wrist` is the wrist in isotropic image
 * coordinates and `palm` the palm size. hasta_frames_relative() turns that into the pack
 * form (t from 0, wrist relative to the first frame in palm units). `landmarks` is
 * always the normalised hand shape.
 *
 * Timestamps are floats: they keep 1 ms resolution up to about 4.6 hours. Rebase long
 * running clocks (for example subtract the time of the last reset) before passing them.
 */
typedef struct {
  float t;
  float wrist[3];
  float palm;
  float landmarks[HASTA_FEATURES];
} hasta_frame;

/**
 * A movement ready for DTW: resampled to 32 points, wrist path (x, y) starting at 0 and
 * scaled so the longer side of its bounding box is 1, plus the hand shape per point.
 * 8320 bytes. The pack exporter writes templates in this form so they can live in flash.
 */
typedef struct {
  float xy[HASTA_MAX_FRAMES][2];
  float shapes[HASTA_MAX_FRAMES][HASTA_FEATURES];
} hasta_movement;

/** One gesture from a pack (see embedded/tools for the exporter that writes these). */
typedef struct {
  const char *id;
  const char *label;
  hasta_kind kind;
  hasta_hand_rule handedness;
  /** Minimum confidence, 0 to 1. */
  float threshold;
  int hold_ms;
  int cooldown_ms;
  int repeat;
  size_t template_count;
  /** Static gestures: template_count normalised shapes. NULL for dynamic gestures. */
  const float (*static_templates)[HASTA_FEATURES];
  /** Dynamic gestures: template_count prepared movements. NULL for static gestures. */
  const hasta_movement *dynamic_templates;
} hasta_gesture;

typedef struct {
  const char *id;
  const char *name;
  /** Mirror left hands so they match right-hand templates (normalisation.mirror). */
  int mirror;
  /** settings.gestureSize: multiplies the minimum movement size. */
  float gesture_size;
  /** activation.armGestureId and disarmGestureId, or NULL. */
  const char *arm_gesture_id;
  const char *disarm_gesture_id;
  size_t gesture_count;
  const hasta_gesture *gestures;
} hasta_pack;

/** A gesture's best distance and confidence. `gesture` indexes pack->gestures. */
typedef struct {
  int gesture;
  float distance;
  float confidence;
} hasta_score;

typedef enum {
  HASTA_ACCEPTED = 0,
  HASTA_REJECT_NO_GESTURES = 1,
  HASTA_REJECT_BELOW_THRESHOLD = 2,
  HASTA_REJECT_AMBIGUOUS = 3,
  /** Dynamic only: the movement was smaller than 1.5 x gesture size palm units. */
  HASTA_REJECT_TOO_SMALL = 4
} hasta_rejection;

typedef struct {
  /** Index of the accepted gesture in pack->gestures, or -1 for "unknown". */
  int match;
  /** Best candidate even if rejected (for a confidence meter). Valid if has_best. */
  hasta_score best;
  int has_best;
  hasta_rejection rejected;
} hasta_decision;

/* ------------------------------------------------------------------------- */
/* Normalisation (normalise.c)                                                 */
/* ------------------------------------------------------------------------- */

/** Mean of the wrist to middle-knuckle length and the index to pinky knuckle width. */
float hasta_palm_size(const hasta_point points[HASTA_LANDMARKS]);

/**
 * wrist-palm-v1: mirror (left hand, if `mirror`), subtract the wrist, divide by palm size.
 * Returns HASTA_ERR_DEGENERATE (and leaves `out` untouched) if the palm size is not
 * greater than 1e-6.
 */
hasta_status hasta_normalise(const hasta_point points[HASTA_LANDMARKS], hasta_hand hand,
                             int mirror, float out[HASTA_FEATURES]);

/* ------------------------------------------------------------------------- */
/* Distances and static gestures (static.c)                                    */
/* ------------------------------------------------------------------------- */

/** RMS distance between two normalised shapes in palm units, z weighted by 0.5. */
float hasta_shape_distance(const float a[HASTA_FEATURES], const float b[HASTA_FEATURES]);

/** exp(-(distance / sigma)^2). */
float hasta_confidence(float distance, float sigma);

/** 1 if a gesture with this rule accepts this hand. */
int hasta_hand_allowed(hasta_hand_rule rule, hasta_hand hand);

/**
 * Score a normalised shape against every static gesture that accepts this hand.
 * Writes the best `max_scores` scores, best first (ties keep pack order), and returns
 * how many were written. Two are enough for hasta_decide().
 */
size_t hasta_score_static(const hasta_pack *pack, const float shape[HASTA_FEATURES],
                          hasta_hand hand, hasta_score *scores, size_t max_scores);

/**
 * Apply the gesture's threshold and the ambiguity rule to a ranked score list.
 * Pass HASTA_AMBIGUITY_RATIO unless you have a reason not to.
 */
hasta_decision hasta_decide(const hasta_pack *pack, const hasta_score *scores, size_t count,
                            float ambiguity_ratio);

/** Normalise, score and decide in one call (no allocation, about 1 KB of stack). */
hasta_status hasta_classify_static(const hasta_pack *pack,
                                   const hasta_point points[HASTA_LANDMARKS], hasta_hand hand,
                                   hasta_decision *out);

/* ------------------------------------------------------------------------- */
/* Dynamic gestures (dynamic.c)                                                */
/* ------------------------------------------------------------------------- */

/**
 * Turn segmenter output (absolute timestamps and wrist, per-frame palm size) into pack
 * form in place: t from 0 rounded to whole ms, wrist relative to the first frame divided
 * by the mean palm size. Same as core's samplesToFrames().
 */
void hasta_frames_relative(hasta_frame *frames, size_t count);

/** Longer side of the wrist path's (x, y) bounding box, in palm units. */
float hasta_path_extent(const hasta_frame *frames, size_t count);

/** Resample to 32 points evenly spaced in time and scale the wrist path to a unit box. */
hasta_status hasta_prepare(const hasta_frame *frames, size_t count, hasta_movement *out);

/** DTW cost between two prepared movements, divided by the sequence length. */
float hasta_movement_cost(const hasta_movement *a, const hasta_movement *b);

/**
 * Score a prepared movement against every dynamic gesture that accepts this hand.
 * Same output rules as hasta_score_static().
 */
size_t hasta_score_dynamic(const hasta_pack *pack, const hasta_movement *live, hasta_hand hand,
                           hasta_score *scores, size_t max_scores);

/**
 * Check the size, prepare, score and decide a finished movement in pack form (after
 * hasta_frames_relative). `scratch` holds the prepared movement (8320 bytes) so the
 * stack stays small. A movement with fewer than two frames has no scores, like core.
 * `extent` (optional) receives the movement size in palm units.
 */
hasta_status hasta_classify_movement(const hasta_pack *pack, const hasta_frame *frames,
                                     size_t count, hasta_hand hand, hasta_movement *scratch,
                                     hasta_decision *out, float *extent);

/* ------------------------------------------------------------------------- */
/* Motion segmenter (segmenter.c)                                              */
/* ------------------------------------------------------------------------- */

typedef struct {
  float t;
  float x;
  float y;
} hasta_speed_sample;

/**
 * Splits a stream of frames into separate movements, like core's MotionSegmenter with
 * DEFAULT_SEGMENTER options. The movement is collected in a caller-provided buffer: at
 * 30 fps a 2.5 s movement needs 2.5 * 30 + 3 = 78 frames (about 21 KB). A movement that
 * does not fit is dropped, like one longer than 2.5 s.
 */
typedef struct {
  hasta_frame *buffer;
  size_t capacity;
  /** Frames of the movement in progress (0 when still). */
  size_t count;
  int moving;
  /** Pre-roll: the last frames before a movement starts, oldest first. */
  hasta_frame history[HASTA_SEG_PRE_ROLL + 1];
  size_t history_count;
  hasta_speed_sample window[HASTA_SPEED_WINDOW_MAX];
  size_t window_count;
  float speed;
  float slow_since;
  int slow;
} hasta_segmenter;

/** Reset and attach a buffer. Returns HASTA_ERR_ARGUMENT if the buffer is too small to
 * hold the pre-roll. */
hasta_status hasta_segmenter_init(hasta_segmenter *seg, hasta_frame *buffer, size_t capacity);

/**
 * Feed one frame (t in ms, wrist in isotropic image coordinates, palm size and
 * normalised landmarks). Returns the number of frames of a finished movement, now in
 * seg->buffer[0..n), or 0. The buffer is reused by the next push, so convert and
 * classify the movement before pushing again.
 */
size_t hasta_segmenter_push(hasta_segmenter *seg, const hasta_frame *frame);

/** Forget everything (for example when the hand leaves the picture). */
void hasta_segmenter_cancel(hasta_segmenter *seg);

/** 1 while a movement is in progress. */
int hasta_segmenter_moving(const hasta_segmenter *seg);

/** Wrist speed over the last ~100 ms in palm units per second. */
float hasta_segmenter_speed(const hasta_segmenter *seg);

#ifdef __cplusplus
}
#endif

#endif /* HASTA_LITE_H */
