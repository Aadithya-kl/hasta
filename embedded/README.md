# Hasta on embedded devices: `hasta-lite`

`hasta-lite` is Hasta's gesture recogniser as a small C99 library. It reads the same
`.hasta` packs as Hasta Studio and gives the same answers as `@hasta/core`, so gestures
recorded in Studio work on a microcontroller, a single-board computer or in any C or C++
program.

| Path                                              | What it is                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| [`hasta-lite/`](hasta-lite)                       | The library: `include/hasta_lite.h`, `src/*.c`, tests, Makefile and CMake. |
| [`tools/`](tools)                                 | `pnpm embedded:export`: turns a `.hasta` pack into a C header.             |
| [`golden.test.ts`](golden.test.ts)                | Generates the golden vectors and demo data from `@hasta/core` (Vitest).    |
| [`examples/desktop-demo/`](examples/desktop-demo) | A tiny program that classifies landmark frames from a CSV file.            |

## What it is, and what it is not

**It is** the part of Hasta that turns hand landmarks into gestures:

- normalisation `wrist-palm-v1` (mirror left hands, subtract the wrist, divide by palm size;
  [RFC 0001, section 8](../docs/rfcs/0001-pack-format.md#8-normalisation-method-wrist-palm-v1)),
- static gestures: nearest template, RMS distance with z weighted by 0.5, confidence
  `exp(-(d/0.5)^2)`, the gesture's threshold, the ambiguity rule (the winner must be at
  least 20 % closer than the runner-up) and the handedness filter,
- dynamic gestures: the motion segmenter, resampling to 32 points, the wrist path scaled to
  a unit box, dynamic time warping with a 30 % Sakoe-Chiba band and hand-shape weight 0.15,
  confidence `exp(-(c/0.3)^2)`, and the minimum movement size of 1.5 palm units times the
  pack's gesture size.

**It is not** a hand tracker. It needs 21 hand landmarks per frame as input, in the
isotropic selfie-view coordinates of
[RFC 0001, section 8.1](../docs/rfcs/0001-pack-format.md#81-input). MediaPipe Hands does
not run on microcontrollers. Today the landmarks have to come from somewhere else: a phone
or computer running MediaPipe that sends landmarks (63 floats per frame, about 250 bytes)
over serial, BLE or Wi-Fi, or a single-board computer that runs the tracker itself. A
landmark model small enough for a microcontroller is future work.

It also leaves out the parts of the engine that are policy rather than recognition: the
1€ smoothing filter, hold times, cooldowns, "release before firing again", arming and the
kill switch. They are a few dozen lines on top (the desktop demo shows hold and release);
see `packages/core/src/engine.ts` for the full rules.

Design rules:

- **No heap allocation.** The caller owns every buffer; sizes are compile-time constants
  (`HASTA_MAX_FRAMES` = 32 resampled points, `HASTA_SPEED_WINDOW_MAX` = 16).
- **No global state.** Everything lives in structs you pass in, so several recognisers can
  run side by side.
- **`float` maths only** (`sqrtf`, `expf`, `floorf`, `ceilf`), so a single-precision FPU is
  enough. No dependencies besides the C standard library.

## Quick start

```sh
# 1. Export a pack as a C header (from the repository root, after pnpm install).
pnpm -s embedded:export packs/examples/one-hand-presenter.hasta --name presenter > presenter_pack.h
#    or: pnpm embedded:export <pack> --name presenter --out presenter_pack.h
#    (-s keeps pnpm's own banner out of the redirected file)

# 2. Build and test the library.
make -C embedded/hasta-lite test

# 3. Run the demo.
make -C embedded/examples/desktop-demo run
```

The exporter reads the pack with `@hasta/pack`'s `parsePack()`, so broken or unsafe files
are refused with the same errors Studio shows. Static templates are copied as they are;
dynamic templates are resampled and scaled by `@hasta/core`'s own `prepare()`, so the
device does no work at start-up and the templates can stay in flash as `const` data. The
header defines `<name>_pack` (a `hasta_pack`) with each gesture's id, label, kind,
handedness, threshold, hold time, cooldown and repeat flag, plus the arm and disarm gesture
ids. The template data keeps the pack's own licence (CC BY 4.0 for the examples).

The exporter is TypeScript run by plain Node (22.18 or newer) with no extra dependencies:
`tools/register.mjs` adds a small resolve hook so Node can load the workspace's
extensionless imports.

### Using it

```c
#include "hasta_lite.h"
#include "presenter_pack.h"

static hasta_frame movement[96];   /* about 2.5 s at 30 fps, plus pre-roll */
static hasta_movement scratch;     /* 8320 bytes, used while classifying a movement */
static hasta_segmenter seg;

void setup(void) { hasta_segmenter_init(&seg, movement, 96); }

/* Call once per tracker frame. */
void on_frame(float t_ms, const hasta_point points[21], hasta_hand hand) {
  hasta_frame f;
  if (hasta_normalise(points, hand, presenter_pack.mirror, f.landmarks) != HASTA_OK) return;
  f.t = t_ms;
  f.wrist[0] = points[0].x; f.wrist[1] = points[0].y; f.wrist[2] = points[0].z;
  f.palm = hasta_palm_size(points);

  size_t n = hasta_segmenter_push(&seg, &f);
  if (n > 0) {                              /* a movement just finished */
    hasta_decision d;
    hasta_frames_relative(movement, n);
    hasta_classify_movement(&presenter_pack, movement, n, hand, &scratch, &d, NULL);
    if (d.match >= 0) { /* presenter_pack.gestures[d.match].id, e.g. "swipe-left" */ }
  }
  if (!hasta_segmenter_moving(&seg) && hasta_segmenter_speed(&seg) <= HASTA_STILL_SPEED) {
    hasta_score scores[2];
    size_t count = hasta_score_static(&presenter_pack, f.landmarks, hand, scores, 2);
    hasta_decision d = hasta_decide(&presenter_pack, scores, count, HASTA_AMBIGUITY_RATIO);
    if (d.match >= 0) { /* a hand shape; apply your hold time before acting on it */ }
  }
}
```

`hasta_classify_static()` does normalise, score and decide in one call if you do not need
the segmenter. If you segment movements yourself, put the frames in pack form (time from
0 and wrist relative to the first frame in palm units, or raw values followed by
`hasta_frames_relative()`) and call `hasta_classify_movement()`.

Timestamps are floats in milliseconds. They keep 1 ms resolution for about 4.6 hours, so
rebase a long-running clock (for example subtract the time of the last reset) before
passing it in.

## Desktop demo

[`examples/desktop-demo`](examples/desktop-demo) reads `frames.csv` and prints what the
presenter pack recognises:

```text
Pack: One-hand presenter, 5 gestures
   400 ms  shape    open-palm    Open palm (arm), confidence 0.98 (arm gesture)
  1733 ms  movement not recognised: too small
  2467 ms  movement swipe-left   Swipe left, confidence 0.99
  4433 ms  movement swipe-right  Swipe right, confidence 0.99
  6000 ms  shape    thumb-up     Thumbs up, confidence 0.97
  7767 ms  shape    fist         Fist, confidence 0.97
```

`frames.csv` is synthetic: `embedded/golden.test.ts` generates it from
`@hasta/core/testing` (an open palm held still, a swipe left, a swipe right, thumbs up and
a fist), and checks that the TypeScript engine recognises the same five gestures. Each
line is `t_ms,hand,x0,y0,z0,...,x20,y20,z20`, with `hand` `R` or `L` and coordinates in
isotropic selfie-view image units. The demo does not smooth landmarks, so tracker noise
before the first swipe makes a short movement that the size check rejects ("too small").
`make -C embedded/examples/desktop-demo check` compares the output with
`expected-output.txt`.

## How the two implementations are kept in step

`embedded/golden.test.ts` builds a pack and test cases from the synthetic hands in
`@hasta/core/testing`, runs them through `@hasta/core`, and writes the inputs and
expected results to `hasta-lite/test/golden.h`:

- 18 static cases: every pose with right and left hands, mirroring off, random poses, an
  ambiguous blend of two shapes, and two degenerate hands (all expected palm sizes,
  normalised shapes, every gesture's distance and confidence, score order and decision);
- 12 movements: swipes and circles at 15, 30 and 60 fps, a left hand, a right-hand-only
  gesture done with the left hand, movements that match nothing, a noisy one, one that is
  too small, and two with very uneven speed that depend on the exact DTW band (frames in
  pack form, extent, resampled path, DTW costs, confidences, decisions);
- a 99-frame stream for the segmenter (speed after every frame, when movements start and
  finish, and how each finished movement is classified).

`hasta-lite/test/test_main.c` checks that every number agrees within 1e-4 (absolute or
relative) and that decisions, score order, segment boundaries and status codes agree
exactly. The generator refuses cases that sit within 0.1 % of a threshold or the
ambiguity ratio, so float rounding cannot legitimately flip a decision. Inputs are rounded
before the reference is computed, so both sides read exactly the same numbers. The largest
deviation measured is 1.3e-5 absolute and 2.1e-5 relative (gcc and clang, x86-64).

`pnpm test` fails if `golden.h`, the demo header or `frames.csv` are out of date; run
`pnpm embedded:golden` after changing core's recognition code, then `make test`.

```sh
make -C embedded/hasta-lite test                 # cc, -std=c99 -Wall -Wextra -Werror -pedantic -O2
make -C embedded/hasta-lite clean test CC=clang
make -C embedded/hasta-lite clean test SANITIZE=1   # AddressSanitizer + UBSan
cmake -S embedded/hasta-lite -B build/hasta-lite && cmake --build build/hasta-lite && ctest --test-dir build/hasta-lite
```

CI runs all of these on Ubuntu (gcc and clang) and macOS (Apple clang). Windows is not in
the C job yet: its default toolchain is MSVC without `make`, and MSVC's C mode needs
different warning flags. The exporter and the golden-vector check do run on Windows in the
TypeScript job.

## Memory and CPU

Sizes are measured with `sizeof` on x86-64 (they are the same on 32-bit ARM: all members
are floats, ints, pointers and `size_t`). Stack figures come from `gcc -fstack-usage -O2`.

| What                                              | Size                                                              |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| `hasta_frame` (one frame of a movement)           | 272 bytes                                                         |
| `hasta_movement` (a prepared movement, `scratch`) | 8,320 bytes                                                       |
| `hasta_segmenter`                                 | 1,072 bytes                                                       |
| Movement buffer for the segmenter                 | 272 bytes x frames: 78 frames (21 KB) for 2.5 s at 30 fps         |
| Stack, `hasta_classify_static`                    | about 400 bytes                                                   |
| Stack, `hasta_classify_movement`                  | about 500 bytes                                                   |
| Flash, one static template                        | 252 bytes                                                         |
| Flash, one dynamic template                       | 8,320 bytes                                                       |
| Flash, presenter example pack (9 + 6 templates)   | 52 KB of templates                                                |
| Code                                              | 7.2 KB at -O2, 5.7 KB at -Os (x86-64; Thumb-2 is usually smaller) |

Work per call, counted from the algorithm (n = 32 points, band w = 10):

- **Static, per frame:** normalising is about 300 floating-point operations; each template
  costs one shape distance (21 landmarks, about 210 operations and one `sqrtf`). The
  presenter pack's 9 static templates come to about 2,200 operations.
- **Dynamic, once per finished movement:** resampling is about 6,000 operations. DTW
  visits 562 cells per template, and each cell needs a shape distance, so about 125,000
  operations and 1,124 `sqrtf` per template; the presenter's 6 dynamic templates come to
  about 750,000 operations.

Measured on an x86-64 server core (Intel Xeon, 2.1 GHz, gcc -O2): 0.4 µs per static
classification and 133 µs per movement with the presenter pack (25 µs per DTW). Estimated
for a Cortex-M4F at 168 MHz with a single-precision FPU (roughly 2 to 3 cycles per
operation including loads, 14 cycles per `sqrtf`): about 40 µs per static frame, and about
2 ms per dynamic template, so about 12 ms per movement for the presenter pack. These are
estimates, not measurements on hardware.

## Porting to a microcontroller

1. Copy `hasta-lite/include` and `hasta-lite/src` into your project, or use
   `add_subdirectory(hasta-lite)` with CMake and link `hasta_lite`. Compile as C99 (C++
   works too: the header has `extern "C"`).
2. Export your pack with `pnpm embedded:export` and include the header in one source
   file. The arrays are `static const`, so most toolchains put them in flash.
3. Give the library its buffers as `static` variables, not on the stack: the movement
   buffer for the segmenter and one `hasta_movement` scratch.
4. Feed it landmarks. They must be in isotropic selfie-view coordinates (RFC 0001,
   section 8.1): x mirrored so the image is what the person sees, x and z multiplied by
   width / height, and the anatomical hand. Getting this wrong silently swaps swipe
   directions or left and right hands.
5. To save RAM: lower the frame rate fed to the segmenter, or record shorter gestures
   (the buffer must hold `fps * 2.5 + 3` frames). To save flash: record fewer templates
   per gesture in Studio.
6. Add the engine rules you need (hold time, cooldown, release before firing again,
   arming) on top of the decisions. The desktop demo has a minimal version.

If your compiler lacks `INFINITY` (C99 `math.h`), or warns about it under fast-math
options, build without `-ffast-math`: the matchers use infinity as "no match yet".

## Licence

Apache-2.0, like the rest of Hasta's code. Templates exported from a pack keep the pack's
own licence (CC BY 4.0 by default).
