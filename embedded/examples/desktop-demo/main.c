/*
 * hasta-lite desktop demo: read landmark frames from a CSV file and print the gestures
 * of the one-hand presenter pack that it recognises.
 *
 *   make run                      uses frames.csv (synthetic, see README)
 *   ./build/desktop-demo my.csv   your own frames, same format
 *
 * It shows the whole embedded loop: normalise each frame, feed the motion segmenter,
 * classify finished movements, and classify hand shapes while the hand is still, with a
 * simple hold time and "release before firing again". Hasta's full engine adds
 * cooldowns, arming and smoothing on top; see packages/core/src/engine.ts.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "hasta_lite.h"
#include "presenter_pack.h"

/* 2.5 s at 30 fps plus the pre-roll fits comfortably. */
#define MOVEMENT_FRAMES 96
/* Like the engine: a shape must be seen this often and released this long. */
#define MIN_STATIC_FRAMES 3
#define RELEASE_MS 200.0f

/* Large buffers live outside the stack, as they would on a microcontroller. */
static hasta_frame movement[MOVEMENT_FRAMES];
static hasta_movement scratch;

static const char *rejection_text(hasta_rejection r) {
  switch (r) {
    case HASTA_REJECT_BELOW_THRESHOLD: return "not close enough to any gesture";
    case HASTA_REJECT_AMBIGUOUS: return "too close to two gestures";
    case HASTA_REJECT_TOO_SMALL: return "too small";
    case HASTA_REJECT_NO_GESTURES: return "no gestures to compare with";
    case HASTA_ACCEPTED: break;
  }
  return "accepted";
}

/* Parse "t,hand,x0,y0,z0,...". Returns 1 on success, 0 for a comment or bad line. */
static int parse_line(char *line, float *t, hasta_hand *hand,
                      hasta_point points[HASTA_LANDMARKS]) {
  char *cursor = line;
  char *end;
  int i;
  if (line[0] == '#' || line[0] == '\n' || line[0] == '\0') return 0;
  *t = strtof(cursor, &end);
  if (end == cursor || *end != ',') return 0;
  cursor = end + 1;
  if (*cursor != 'R' && *cursor != 'L') return 0;
  *hand = *cursor == 'L' ? HASTA_HAND_LEFT : HASTA_HAND_RIGHT;
  cursor++;
  for (i = 0; i < HASTA_LANDMARKS * 3; i++) {
    float value;
    if (*cursor != ',') return 0;
    cursor++;
    value = strtof(cursor, &end);
    if (end == cursor) return 0;
    cursor = end;
    if (i % 3 == 0) points[i / 3].x = value;
    else if (i % 3 == 1) points[i / 3].y = value;
    else points[i / 3].z = value;
  }
  return 1;
}

static void report(float t, int gesture, float confidence) {
  const hasta_gesture *g = &presenter_pack.gestures[gesture];
  int arm = presenter_pack.arm_gesture_id && strcmp(g->id, presenter_pack.arm_gesture_id) == 0;
  printf("%6.0f ms  %-8s %-12s %s, confidence %.2f%s\n", (double)t,
         g->kind == HASTA_KIND_STATIC ? "shape" : "movement", g->id, g->label, (double)confidence,
         arm ? " (arm gesture)" : "");
}

int main(int argc, char **argv) {
  const char *path = argc > 1 ? argv[1] : "frames.csv";
  char line[4096];
  hasta_segmenter seg;
  int candidate = -1, candidate_frames = 0, latched = -1;
  float candidate_since = 0.0f, latched_seen = 0.0f;
  FILE *file = fopen(path, "r");
  if (file == NULL) {
    fprintf(stderr, "Cannot open %s\n", path);
    return 1;
  }
  hasta_segmenter_init(&seg, movement, MOVEMENT_FRAMES);
  printf("Pack: %s, %u gestures\n", presenter_pack.name, (unsigned)presenter_pack.gesture_count);

  while (fgets(line, sizeof line, file) != NULL) {
    hasta_point points[HASTA_LANDMARKS];
    hasta_frame frame;
    hasta_hand hand;
    size_t done;
    int moving;
    if (!parse_line(line, &frame.t, &hand, points)) continue;
    if (hasta_normalise(points, hand, presenter_pack.mirror, frame.landmarks) != HASTA_OK) {
      continue; /* degenerate hand: drop the frame */
    }
    frame.wrist[0] = points[HASTA_LM_WRIST].x;
    frame.wrist[1] = points[HASTA_LM_WRIST].y;
    frame.wrist[2] = points[HASTA_LM_WRIST].z;
    frame.palm = hasta_palm_size(points);

    /* Movements: the segmenter says when one has finished. */
    done = hasta_segmenter_push(&seg, &frame);
    if (done > 0) {
      hasta_decision d;
      hasta_frames_relative(movement, done);
      hasta_classify_movement(&presenter_pack, movement, done, hand, &scratch, &d, NULL);
      if (d.match >= 0) report(frame.t, d.match, d.best.confidence);
      else
        printf("%6.0f ms  movement not recognised: %s\n", (double)frame.t,
               rejection_text(d.rejected));
    }

    /* Hand shapes: only while the hand is still. */
    moving = hasta_segmenter_moving(&seg) || hasta_segmenter_speed(&seg) > HASTA_STILL_SPEED;
    if (moving) {
      /* Moving is not letting go: an open hand that swipes stays latched. */
      latched_seen = frame.t;
      candidate = -1;
      continue;
    }
    {
      hasta_score scores[2];
      size_t count = hasta_score_static(&presenter_pack, frame.landmarks, hand, scores, 2);
      hasta_decision d = hasta_decide(&presenter_pack, scores, count, HASTA_AMBIGUITY_RATIO);
      if (d.match == latched && latched >= 0) latched_seen = frame.t;
      if (latched >= 0 && frame.t - latched_seen > RELEASE_MS) latched = -1;
      if (d.match < 0) {
        candidate = -1;
        continue;
      }
      if (d.match != candidate) {
        candidate = d.match;
        candidate_since = frame.t;
        candidate_frames = 0;
      }
      candidate_frames++;
      if (candidate != latched && candidate_frames >= MIN_STATIC_FRAMES &&
          frame.t - candidate_since >= (float)presenter_pack.gestures[candidate].hold_ms) {
        report(frame.t, candidate, d.best.confidence);
        latched = candidate;
        latched_seen = frame.t;
      }
    }
  }
  fclose(file);
  return 0;
}
