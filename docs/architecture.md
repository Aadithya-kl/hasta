# Hasta architecture

This document explains how Hasta is put together: where data comes from, where it goes,
which package owns which job, and where to make a change. It is written for a new
contributor and should take about an evening to read. Every constant and file name
here is taken from the code; if you change one, please update this file as well.

Related documents:

- [docs/rfcs/0001-pack-format.md](rfcs/0001-pack-format.md): the `.hasta` pack format,
  normalisation and confidence formulas (normative).
- [docs/protocol.md](protocol.md): the WebSocket protocol between Studio and the daemon
  (normative).
- [docs/accessibility.md](accessibility.md): accessibility commitments and the current
  audit of Studio.
- [CONTRIBUTING.md](../CONTRIBUTING.md): set-up, workflow and testing rules.

## 1. The big picture

Hasta lets a person record their own hand gestures with a webcam and map them to
keyboard and mouse actions. Everything runs on the person's computer. Camera pictures
never leave the browser tab; only 21 landmark points per hand are used, and only in
memory.

```text
                         BROWSER TAB (Hasta Studio, apps/studio)
  +-----------------------------------------------------------------------------------+
  |                                                                                   |
  |  webcam --getUserMedia--> <video> (front camera mirrored with CSS, never recorded)|
  |                              |                                                    |
  |                              | one frame at a time, skipped if busy               |
  |                              v                                                    |
  |  packages/tracker   createImageBitmap(video) --transfer--> Web Worker             |
  |                     (main-thread fallback)      MediaPipe HandLandmarker          |
  |                                                 bitmap.close() right after use    |
  |                              |                                                    |
  |                              | landmark numbers only (convert.ts: selfie view,    |
  |                              v  isotropic, anatomical hand)                       |
  |  packages/core      Engine.process(frame)                                         |
  |                       pickHand -> 1 Euro smoothing -> normaliseShape              |
  |                       |-> static:  scoreStatic (RMS, nearest template) -> decide  |
  |                       |-> dynamic: MotionSegmenter -> resample 32 + DTW -> decide |
  |                       '-> hold / cooldown / release / activation / kill           |
  |                              |                                                    |
  |                              | EngineEvent { type: 'fired', dispatch, ... }       |
  |                              v                                                    |
  |  apps/studio        Runtime: pack.bindings -> AdapterRegistry.commandsFor()       |
  |  packages/adapter-sdk        (adapters/os-input, adapters/presenter)              |
  |                              |                                                    |
  |                              | DaemonCommand (key_press, key_combo,               |
  |                              v  mouse_click, scroll)                              |
  |                     DaemonClient --- WebSocket ws://127.0.0.1:47615 ---------+    |
  |                                                                              |    |
  |   .hasta pack files  <--- export / import (Pack screen, packages/pack) --->  |    |
  |   (JSON, numbers only)                                                       |    |
  +------------------------------------------------------------------------------|----+
                                                                                 |
                         SAME COMPUTER, 127.0.0.1 only                           v
  +-----------------------------------------------------------------------------------+
  |  daemon/hasta_daemon (Python, asyncio)                                            |
  |   Host + Origin check -> hello (lockout, version, token) -> per command:          |
  |   envelope -> rate limit -> allow-list -> kill switch -> sink (asyncio.to_thread) |
  |                                                    ^                    |         |
  |              Ctrl+Shift+F12 hotkey thread ---------'                    v         |
  |                                                              pynput: OS input     |
  +-----------------------------------------------------------------------------------+
```

The daemon is optional. Without it, Studio still records, tests and exports gestures; it
just cannot press keys.

## 2. Repository layout

| Path                   | Package name               | What it does                                                            |
| ---------------------- | -------------------------- | ----------------------------------------------------------------------- |
| `packages/core`        | `@hasta/core`              | Landmark types, normalisation, smoothing, recognisers, the `Engine`.    |
| `packages/tracker`     | `@hasta/tracker`           | Camera, MediaPipe Hand Landmarker (worker or main thread), conversion.  |
| `packages/pack`        | `@hasta/pack`              | The `.hasta` format: types, JSON Schema, validation, load/save.         |
| `packages/adapter-sdk` | `@hasta/adapter-sdk`       | The `Adapter` interface, command checks and the `DaemonClient`.         |
| `packages/cli`         | `@hasta/cli`               | `hasta-pack`: validate, format, describe and index packs.               |
| `adapters/os-input`    | `@hasta/adapter-os-input`  | Reference adapter: press a key, a shortcut, click, scroll.              |
| `adapters/presenter`   | `@hasta/adapter-presenter` | Slides adapter built on os-input's helpers.                             |
| `apps/studio`          | `@hasta/studio`            | The React + Vite web app.                                               |
| `daemon/`              | `hasta-daemon` (Python)    | Localhost WebSocket server that turns allow-listed commands into input. |
| `embedded/`            | `hasta-lite` (C99)         | The recogniser in C for microcontrollers, a pack exporter, a demo.      |
| `packs/examples`       |                            | Example packs, generated from synthetic hands by a script.              |
| `packs/community`      |                            | The community pack registry (RFC 0002), plus generated index files.     |
| `scripts/`             |                            | `fetch-models.mjs` and the example-pack generator/test.                 |

All TypeScript packages are source-only (`"main": "./src/index.ts"`); there is no
separate build step for libraries. Vite bundles them into Studio, and the `hasta-pack`
command runs them directly in Node (section 5.1).

## 3. `packages/core`: the recogniser

Pure TypeScript. No DOM, no camera, no network, and time is always passed in. That makes
every behaviour testable with plain numbers, and means core could run anywhere
(a worker, Node, a phone).

### 3.1 Key files

| File                        | Main exports                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `landmarks.ts`              | `LANDMARK_COUNT` (21), `FEATURE_LENGTH` (63), `LM`, `HAND_CONNECTIONS`, `TrackerFrame`, `HandObservation`, `Hand`, `HandRule`              |
| `normalise.ts`              | `NORMALISATION_METHOD` (`'wrist-palm-v1'`), `palmSize`, `normaliseShape`, `toIsotropic`                                                    |
| `one-euro.ts`               | `OneEuroFilter`, `LandmarkSmoother`, `DEFAULT_ONE_EURO`                                                                                    |
| `confidence.ts`             | `Z_WEIGHT`, `STATIC_SIGMA`, `DYNAMIC_SIGMA`, `shapeDistance`, `confidenceFromDistance`, `distanceForConfidence`                            |
| `static-recogniser.ts`      | `scoreStatic`, `decide`, `AMBIGUITY_RATIO`, `Score`, `Decision`                                                                            |
| `dynamic.ts`                | `MotionSegmenter`, `DEFAULT_SEGMENTER`, `DynamicRecogniser`, `dtw`, `resample`, `prepare`, `pathExtent`, `samplesToFrames`, `minExtentFor` |
| `engine.ts`                 | `Engine`, `pickHand`, `EngineConfig`, `EngineEvent`, timing constants                                                                      |
| `calibration.ts`            | `averageShapes`, `suggestStaticThreshold`, `suggestDynamicThreshold`                                                                       |
| `from-pack.ts`              | `engineConfigFromPack` (typed structurally, so core does not depend on `@hasta/pack`)                                                      |
| `testing/synthetic-hand.ts` | Deterministic synthetic hands for tests (exported as `@hasta/core/testing`)                                                                |

### 3.2 Per-frame pipeline

`Engine.process(frame)` does this for every `TrackerFrame`:

1. **Idle check.** `tick(now)` disarms if the idle timeout has passed (section 3.6).
2. **Pick one hand.** `pickHand` takes the hand with the highest tracker score. Phase 0
   recognises one hand at a time.
3. **Hand lost or switched.** With no hand, or when the hand changes from left to right,
   or after a gap longer than `HAND_LOST_MS` = **250 ms**, the smoother and segmenter are
   reset so state does not leak between hands.
4. **Smooth.** A 1 Euro filter per coordinate (`DEFAULT_ONE_EURO`: `minCutoff` **1.5 Hz**,
   `beta` **8**, `dCutoff` **1 Hz**, `resetAfterMs` **150**). It can be turned off with
   `EngineConfig.smoothing = false`.
5. **Normalise** with `normaliseShape` (section 3.3). A degenerate hand returns `null` and
   the frame is skipped.
6. **Dynamic:** feed the wrist to the `MotionSegmenter`; when a movement finishes, score it
   (section 3.5).
7. **Static:** only while the hand is still. "Moving" means the segmenter is in a segment
   **or** the wrist speed is above `STILL_SPEED` = **2.0** palm units per second.
8. **Timing rules, activation and kill** decide whether a match becomes a `fired` event and
   whether that event should run an action (sections 3.6 and 3.7).

The result (`EngineFrameResult`) carries the events plus the live scores that Studio's
meters show.

### 3.3 Normalisation (`wrist-palm-v1`)

The goal is that the same hand shape gives almost the same 63 numbers wherever the hand
is in the picture and however far it is from the camera (RFC 0001, section 8.2):

1. **Mirror** a left hand (`x <- -x`) if `mirror` is on, so templates are always in
   right-hand form. This is what lets a gesture recorded with one hand work with the
   other.
2. **Translate:** subtract the wrist (landmark 0).
3. **Scale:** divide by the palm size, `(|p9 - p0| + |p17 - p5|) / 2` (wrist to middle
   knuckle, and index knuckle to pinky knuckle). Below `1e-6` the hand is dropped.
4. **No rotation removal:** thumbs up must stay different from thumbs down.

Packs store values rounded to 4 decimal places (`quantise` in `packages/pack`).

### 3.4 Static gestures

- **Distance:** `shapeDistance` is the root-mean-square distance over the 21 points, in
  palm units, with the z difference multiplied by `Z_WEIGHT` = **0.5** (MediaPipe depth is
  noisy).
- **Nearest template:** `scoreStatic` takes, for each gesture that accepts this hand, the
  closest of its templates. No training step: a new template works at once.
- **Confidence:** `confidence = exp(-(d / σ)²)` with `STATIC_SIGMA` = **0.5**. A distance of
  0.3 gives about 70 %, 0.5 gives about 37 %.
- **Decision** (`decide`, shared with dynamic gestures):
  - no scored gestures: `'no-gestures'`;
  - best confidence below that gesture's `threshold`: `'below-threshold'`;
  - best distance / second-best distance above `AMBIGUITY_RATIO` = **0.8** (the winner
    must be at least 20 % closer): `'ambiguous'`, reported as unknown rather than a guess.

### 3.5 Dynamic gestures

**Segmentation.** `MotionSegmenter` measures wrist speed (x and y only, palm units per
second) over a `SPEED_WINDOW_MS` = **100 ms** window, which cancels tracker jitter.
`DEFAULT_SEGMENTER`:

| Option          | Value       | Meaning                                                  |
| --------------- | ----------- | -------------------------------------------------------- |
| `startSpeed`    | **3.0**     | A movement starts when speed goes above this.            |
| `stopSpeed`     | **1.5**     | It ends once speed stays below this...                   |
| `stopHoldMs`    | **120 ms**  | ...for this long.                                        |
| `minDurationMs` | **120 ms**  | Shorter movements are ignored.                           |
| `maxDurationMs` | **2500 ms** | Longer movements are given up.                           |
| `preRoll`       | **2**       | Frames kept from before the start, so the start is kept. |

A gap between samples longer than `MAX_GAP_MS` = **250 ms** cancels the current segment.

**Size check.** The movement is converted to frames relative to its first frame in palm
units (`samplesToFrames`; the wrist is **not** mirrored, so a swipe left stays a swipe
left). Its size, `pathExtent`, is the longer side of the wrist path's bounding box. It
must be at least `minExtentFor(gestureSize)` = `BASE_MIN_EXTENT` (**1.5**) x
`settings.gestureSize` palm units, otherwise the movement is reported with
`bigEnough: false` and not scored.

**Matching.** `prepare` resamples the movement to `RESAMPLE_POINTS` = **32** frames evenly
spaced in time, moves the wrist path to start at 0 and divides it by its extent, so small
and large swipes look alike. `movementCost` runs dynamic time warping where matching
point `i` to point `j` costs the path distance plus `SHAPE_WEIGHT` (**0.15**) x the static
shape distance. `dtw` uses a Sakoe-Chiba band of `DTW_BAND` = **0.3** (30 % of the
sequence, never narrower than the length difference) and divides the total by the longer
length. Confidence is `exp(-(c / σ)²)` with `DYNAMIC_SIGMA` = **0.3**, then the same
`decide` rules apply.

### 3.6 Engine timing rules

| Constant            | Value      | What it does                                                                                 |
| ------------------- | ---------- | -------------------------------------------------------------------------------------------- |
| `GRACE_MS`          | **150 ms** | A static candidate may flicker out for this long without being lost.                         |
| `RELEASE_MS`        | **200 ms** | A held shape must be gone this long before it counts as released ("release to re-arm").      |
| `MIN_STATIC_FRAMES` | **3**      | A static shape must be seen in at least this many frames before it fires.                    |
| `STILL_SPEED`       | **2.0**    | Static gestures are only scored below this wrist speed (palm units/s).                       |
| `DYNAMIC_SETTLE_MS` | **450 ms** | After a dynamic gesture fires, other movements are ignored this long (the hand coming back). |
| `HAND_LOST_MS`      | **250 ms** | After the hand is gone this long, smoothing and motion state are forgotten.                  |

A static gesture fires when it has been the candidate for at least its `holdMs` **and**
`MIN_STATIC_FRAMES` frames, its `cooldownMs` has passed since it last fired, and either
`repeat` is on or the shape has been released since the last time. With `repeat` on, a
held shape fires once per cooldown. While the hand is moving, held shapes stay latched,
so a swipe made with an open hand does not count as releasing and re-showing it.

A dynamic gesture fires when a movement ends, if it is big enough, outside the settle
time and past its cooldown. `holdMs` and `repeat` do not apply to dynamic gestures.

Note that the cooldown starts whenever a gesture fires, even if the action was then
blocked (by the kill switch or because Hasta was not armed).

### 3.7 Activation and the kill switch

`EngineConfig.activation` comes straight from the pack (`mode`, `armGestureId`,
`disarmGestureId`, `idleTimeoutMs`). When a gesture fires, `Engine.fire` decides:

1. **Killed:** never dispatch (`blockedBy: 'killed'`). This includes the arm gesture:
   you cannot arm while killed.
2. **Mode `always`:** dispatch.
3. **Disarm gesture:** do not dispatch (`'control'`) and disarm (reason `'gesture'`).
4. **Arm gesture:** do not dispatch (`'control'`). Arms if not armed. Showing it again while
   armed **keeps** Hasta armed and refreshes the idle timer; it never toggles, because
   people often swipe with the same open hand.
5. **Any other gesture:** if armed, dispatch and refresh the idle timer; otherwise
   `blockedBy: 'not-armed'`.

Other rules:

- **Idle timeout:** in armed mode, `tick(now)` disarms (reason `'idle'`) when
  `now - lastActivity > idleTimeoutMs`. Only the arm gesture and dispatched actions count
  as activity. Studio calls `tick` every 500 ms (and on every frame) so this works with
  no camera frames.
- **Arming from the UI:** `setArmed(true, now)` arms (event `by: 'ui'`) in armed mode when
  not killed; `setArmed(false, now)` disarms with reason `'gesture'`.
- **Kill:** `kill(now)` sets killed and disarms (reason `'kill'`). It stays killed until
  `resume()`, and `resume()` does not re-arm.
- **Reconfiguring** (`configure`, called whenever the pack changes) keeps armed and killed
  state and resets static candidates. Switching to mode `always` clears "armed".

The pack validator enforces that an armed pack has an arm gesture, that arm and disarm
are different, and that control gestures have no binding (RFC 0001, section 6).

### 3.8 Threshold suggestions

`calibration.ts` lets a new gesture work without a training step. After two or more
samples, `suggestStaticThreshold` / `suggestDynamicThreshold` compute each sample's
leave-one-out confidence, take the worst minus 0.1, raise it to 0.05 above the most
similar other gesture if possible, and clamp to `MIN_SUGGESTED` (**0.45**) to
`MAX_SUGGESTED` (**0.85**). A conflict is reported when another gesture scores 0.2 or more.

### 3.9 Where to change things in core

- **Recognition feels too eager or too strict overall:** `STATIC_SIGMA`, `DYNAMIC_SIGMA` and
  `AMBIGUITY_RATIO`. These change what thresholds in existing packs mean, so they need
  measurements and probably an RFC (RFC 0001, section 9 fixes the formulas).
- **Swipes start too late or end too early:** `DEFAULT_SEGMENTER` in `dynamic.ts`.
- **Hold, release, cooldown behaviour:** the constants and `updateStatic` in `engine.ts`.
- **Normalisation:** `normalise.ts`. Any change alters saved packs and needs an RFC and a new
  method name.
- **Two-hand gestures:** start at `pickHand` in `engine.ts`.
- Add a test next to the file you change (`*.test.ts`), driven by synthetic hands.

## 4. `packages/tracker`: camera to landmarks

The tracker owns the camera frames and only gives out numbers. Its privacy guarantee is
written at the top of `src/index.ts`.

| File                | Role                                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tracker.ts`        | `createTracker()`: picks a backend and runs the frame loop (`requestVideoFrameCallback`, or `requestAnimationFrame`). One frame in flight at a time; new frames are skipped, not queued. |
| `worker-backend.ts` | Grabs each frame with `createImageBitmap(video)` and **transfers** it to the worker. `WORKER_INIT_TIMEOUT_MS` = 10 000.                                                                  |
| `worker.ts`         | Runs MediaPipe in the worker and calls `msg.frame.close()` in a `finally`, whatever happens.                                                                                             |
| `main-backend.ts`   | Fallback on the main thread: the `<video>` goes straight to MediaPipe.                                                                                                                   |
| `landmarker.ts`     | Loads `HandLandmarker` (GPU first, CPU fallback, warm-up frame) and keeps only `landmarks` and `handedness`.                                                                             |
| `messages.ts`       | The only messages that cross to and from the worker.                                                                                                                                     |
| `convert.ts`        | Pure conversion to Hasta coordinates (section 4.1).                                                                                                                                      |
| `network-guard.ts`  | Wraps `fetch` to block MediaPipe's usage metrics (`odml.pa.googleapis.com`). In the worker, only the model and wasm URLs are allowed at all.                                             |
| `camera.ts`         | `openCamera`, `listCameras`, and `CameraError` with friendly messages (default 640 x 480, front camera).                                                                                 |
| `options.ts`        | Defaults: `numHands` 2, detection 0.6, presence 0.6, tracking 0.5, model `/models/hand_landmarker.task`, wasm `/wasm`.                                                                   |
| `stats.ts`          | `nextTimestamp` (strictly increasing timestamps) and `FpsMeter`.                                                                                                                         |

The model and the wasm runtime are fetched once by `pnpm fetch-models` into
`apps/studio/public/models/` and `apps/studio/public/wasm/` (both gitignored) and are
served from Studio's own origin.

### 4.1 Coordinate conventions

These follow RFC 0001, section 8.1 and are implemented in `convert.ts`
(`toTrackerHands`, `anatomicalHand`):

- **Selfie view:** `x <- 1 - x`, so the picture is what the person sees of themself on
  screen. Moving the hand to your own left moves it left in the picture, so "swipe left"
  means the same to everyone. Studio mirrors the front camera's `<video>` with CSS
  (`transform: scaleX(-1)`) to match.
- **Isotropic:** after mirroring, x and z are multiplied by the aspect ratio
  (width / height) and y is unchanged, so one unit has the same length on every axis.
  y grows downwards; z is negative towards the camera.
- **Anatomical handedness:** Hasta feeds MediaPipe the raw, unmirrored camera image, for
  which its "Left"/"Right" label already names the person's real hand. Never mirror the
  image before detection; that would swap the hands.
- `TrackerResult.display` holds the same hands in plain 0-1 coordinates of the picture as
  shown (not isotropic), only for drawing the overlay.
- **Back camera (phones, RFC 0004 §2):** `tracker.start(video, onResult, { facing })`
  with `facing: 'environment'` maps points to what the same pose gives with the front
  camera: x is kept (not mirrored, the picture is shown unmirrored) and z is negated (the
  two cameras face opposite ways, a half turn about the vertical axis). The hand label is
  unchanged, because a camera never mirrors what it records. A pack recorded with either
  camera works with both. Reasoning and tests: `convert.ts`, `convert.test.ts`.
- Hands without exactly 21 points or without a Left/Right label are dropped from both
  arrays, so `hands[i]` and `display[i]` always match.

### 4.2 Where to change things in the tracker

- **Detection sensitivity or number of hands:** `resolveConfig` in `options.ts`.
- **A new platform backend** (for example native mobile tracking): implement the `Backend`
  interface in `backend.ts`.
- **Anything that touches frames:** keep the rule that frames are never stored, read back
  or sent. Changes here wait one week for review (CONTRIBUTING.md).

## 5. `packages/pack`: the `.hasta` format

| File                         | Main exports                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`                   | `Pack`, `Gesture`, `Binding`, `Activation`, `CURRENT_SCHEMA_VERSION` (1), `MAX_PACK_BYTES` (5 MiB), `DEFAULT_PACK_LICENSE` (`CC-BY-4.0`)                |
| `schema/pack.v1.schema.json` | The JSON Schema (draft 2020-12).                                                                                                                        |
| `validate.ts`                | `validatePack`, `isValidPack`, `formatIssues`, `MAX_REPORTED_ISSUES` (20). Ajv plus cross-reference rules, turned into readable sentences.              |
| `serialize.ts`               | `parsePack` (size check, BOM strip, JSON parse, migrate, validate; never throws), `serializePack` (canonical key order), `packFileName` (`<id>.hasta`). |
| `migrate.ts`                 | `migrate`, `MIGRATIONS` (empty: only version 1 exists), `PackVersionError`.                                                                             |
| `create.ts`                  | `createPack`, `createStaticGesture`, `createDynamicGesture`, `GESTURE_DEFAULTS`, `slugify`, `uniqueId`, `quantise`.                                     |

Defaults used by Studio: a new pack has `mirror: true`, `gestureSize: 1`, activation mode
`always` and `idleTimeoutMs` 8000. A new static gesture has threshold 0.7, cooldown
1000 ms, hold 250 ms; a dynamic one threshold 0.6, cooldown 800 ms, hold 0.

**Where to change things:** the types, the schema and RFC 0001 must change together (the
comment at the top of `types.ts` says so). A breaking change means a new schema version
and a migration; follow the steps at the top of `migrate.ts`.

### 5.1 `packages/cli`: the `hasta-pack` command

`hasta-pack` checks and indexes packs for authors and for CI. Run it from the repository
root as `pnpm hasta-pack <command>` (`--help` lists everything).

| Command    | What it does                                                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `validate` | `parsePack` / `parseContribution` on files or folders. `--canonical` also requires the standard layout; `--registry` the RFC 0002 rules. |
| `fmt`      | Rewrites files as `serializePack` / `serializeContribution` would (`--check` only reports).                                              |
| `info`     | Plain-English summary of a pack or Commons bundle, without landmark numbers.                                                             |
| `index`    | Builds `packs/index.json` and `packs/CATALOGUE.md` from `packs/community` (`--check` compares instead of writing).                       |

Exit codes: 0 fine, 1 a file has problems or the generated files are stale, 2 wrong usage.

**How it runs without a build step.** `bin/hasta-pack.mjs` is plain JavaScript. It checks
`process.features.typescript` (Node 22.18 and later strip TypeScript types natively),
registers `bin/resolve-ts.mjs`, a resolve hook that maps the workspace's extensionless
relative imports (`./types`) to `.ts` files, and then imports `src/main.ts`. Because Node
only strips types, `packages/cli/tsconfig.json` sets `erasableSyntaxOnly`, which makes
`tsc` reject enums and other syntax that would need compiling. `src/bin.test.ts` starts the
real executable in a child process, so CI proves this works on Windows, macOS and Linux.

| File                | Job                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `args.ts`           | A small argument parser; unknown options are errors.                                               |
| `pack-file.ts`      | Reads a file (5 MiB limit before reading), decides pack or bundle by extension, runs the checks.   |
| `registry-rules.ts` | Author handles, the licence allow-list, file placement and name, and e-mail warnings.              |
| `layout.ts`         | The standard-layout check, with a hint for CRLF line endings.                                      |
| `index-builder.ts`  | Deterministic index and catalogue (code-unit sorting, no timestamps, `/` paths, escaped Markdown). |
| `commands/*.ts`     | One file per command; each core function is pure or works on paths, and returns an exit code.      |
| `io.ts`             | Output and exit codes. Control characters are replaced before printing, as pack text is untrusted. |

**Where to change things:** registry rules in `registry-rules.ts` and RFC 0002 together;
index fields in `index-builder.ts` and RFC 0002 section 6 (bump `INDEX_VERSION` if a
field changes meaning).

## 6. `packages/adapter-sdk` and the adapters

| File          | Main exports                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `commands.ts` | `DaemonCommand`, `KEY_NAMES`, `MODIFIERS`, `DENIED_COMBOS`, `checkCommand` (the same rules as the daemon's allow-list), `keyLabel`. |
| `adapter.ts`  | `Adapter`, `ActionDescriptor`, `ParamSpec`, `defineAdapter`, `resolveParams`, `AdapterRegistry`, `AdapterError`.                    |
| `client.ts`   | `DaemonClient`, `DEFAULT_DAEMON_URL` (`ws://127.0.0.1:47615`), `ERROR_HELP`, `parsePairingHash`, `maskToken`.                       |

An adapter is plain data plus one pure function, `toCommands(actionId, params)`, so it
can be tested without a daemon. `AdapterRegistry.commandsFor(binding)` finds the adapter
and action, fills in default parameters, calls `toCommands` and runs `checkCommand` on
the output, so an adapter can never send something the daemon would refuse.

`DaemonClient` speaks protocol version 1: `connect(token)` sends `hello` and resolves with
the `welcome`; `send(command)` resolves on `ack`; `kill()`, `resume()` and
`requestStatus()` resolve with the status. Replies time out after 3000 ms by default. A
dropped connection is reported as killed with reason `disconnect`, matching the daemon.
Tests pass a fake socket through the `createSocket` option.

`adapters/os-input` exports four helpers (`keyPress`, `keyCombo`, `click`, `scroll`) and
the `osInput` adapter. `adapters/presenter` builds slide actions from those helpers; it
is the pattern to copy for a new app adapter.

**Where to change things:** a new adapter goes in `adapters/<id>/` and must be added to the
registry in `apps/studio/src/runtime/runtime.ts`. A new command kind is not an adapter
change: it needs the protocol, the daemon allow-list, `commands.ts` and steering review.

## 7. The daemon (`daemon/hasta_daemon`)

The daemon is the only part of Hasta that produces real input, so it is deliberately
small and strict. The contract is [docs/protocol.md](protocol.md).

| File            | Role                                                                                                                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------- |
| `__main__.py`   | CLI (`--port`, `--allow-origin`, `--studio-url`, `--dry-run`, `--no-hotkey`, `--verbose`), start-up banner, wiring.   |
| `server.py`     | `DaemonServer`: Host/Origin checks, hello, message loop, `RateLimiter`, kill-state broadcasts.                        |
| `auth.py`       | Token generation (16 characters, `TOKEN_ALPHABET`), constant-time compare, `FailedAttemptLimiter`, Host/Origin rules. |
| `protocol.py`   | Parses client messages and builds replies; error codes and close codes; `MAX_MESSAGE_BYTES` 4096.                     |
| `allowlist.py`  | `validate_command`: the four command kinds, `KEY_NAMES`, `DENIED_COMBOS`, `SCROLL_LIMIT` 20, combos of 2-4 keys.      |
| `killswitch.py` | Thread-safe `KillSwitch`; starts killed with reason `startup`.                                                        |
| `hotkey.py`     | `start_kill_hotkey`: pynput `GlobalHotKeys` for `<ctrl>+<shift>+<f12>`.                                               |
| `sinks.py`      | `PynputSink` (real input), `LoggingSink` (`--dry-run`), `FakeSink` (tests).                                           |

### 7.1 Order of checks

For a new connection:

1. **HTTP level** (`_process_request`): exactly one `Host` header naming
   `127.0.0.1:<port>` or `localhost:<port>`, and exactly one allowed `Origin`, otherwise
   HTTP 403. The server binds to `127.0.0.1` only.
2. **Frames:** messages over 4096 bytes close with 1009; binary frames close with 1003;
   anything that does not parse is a `bad_message` error and the connection stays open.
3. **Hello** within `HELLO_TIMEOUT` (5 s), checked in the order lockout, version, token.
   Five wrong tokens within 60 s lock `hello` out for 60 s. A newly paired client replaces
   the previous one (close code 4000).

For each `command` from a paired client (`_on_command`):

1. **Envelope** (parsed by `protocol.py`): malformed means `bad_message`.
2. **Rate limit:** at most `RATE_LIMIT` = 20 commands in any `RATE_WINDOW` = 1 s, per
   connection (`rate_limited`). Refused commands do not count.
3. **Allow-list:** `validate_command` (`action_not_allowed` or `bad_message`).
4. **Kill switch:** while on, `killed`.
5. **Sink:** `await asyncio.to_thread(_run_command, sink, command)`. OS failures become
   `sink_error`. Success is `ack`.

When the paired client disconnects, the kill switch turns on with reason `disconnect`.
Only an authenticated client's `resume` turns it off; the hotkey never resumes.

### 7.2 Threading

- **asyncio event loop** (main thread): the WebSocket server and every connection handler.
- **Worker threads** via `asyncio.to_thread`: every sink call, so slow OS input never blocks
  the loop or other connections. Messages on one connection are handled in order, so a
  client's `kill` is read after any command already in progress finishes; the hotkey
  does not wait.
- **Hotkey thread:** pynput runs the global hotkey listener on its own daemon thread and
  calls `killswitch.kill("hotkey")` directly.
- `KillSwitch` guards its state with a `threading.Lock` and calls listeners on the thread
  that changed it. `DaemonServer._on_kill_state_changed` hops back to the loop with
  `loop.call_soon_threadsafe` and pushes a `status` message to the paired client.

### 7.3 Where to change things in the daemon

- **A new key name:** `allowlist.py`, `sinks.py` (`_SPECIAL_KEYS` or `_PUNCTUATION_CHARS`),
  `packages/adapter-sdk/src/commands.ts` and `docs/protocol.md` section 5.1, together.
- **A new origin by default:** `DEFAULT_ALLOWED_ORIGINS` in `auth.py` (or use
  `--allow-origin`).
- Anything touching the allow-list, token or kill switch needs a steering maintainer and
  waits one week (CONTRIBUTING.md).

## 8. Studio (`apps/studio/src`)

Studio is a React 19 + Vite app with no router and no global state library.

### 8.1 Runtime

`runtime/runtime.ts` holds the `Runtime` class, plain TypeScript that wires
camera -> tracker -> engine -> adapters -> daemon:

- owns the `Engine`, the `Tracker`, the camera handle, the `AdapterRegistry`
  (`osInput`, `presenter`) and the `DaemonClient`;
- `handleFrame(result)` feeds the engine and the frame listeners (the overlay and the
  recorder), then handles events;
- `handleEvents` logs every event and, for `fired` events with `dispatch: true`, sends the
  bound action unless dispatch is turned off (`setDispatchEnabled(false)` while recording,
  and on the Test screen unless the user opts in) or Studio's kill switch is on;
- `kill()` kills the engine and, if connected, the daemon; `resume()` resumes both
  (Hasta stays disarmed);
- `connectDaemon(token)` pairs and, if the daemon is still in its `startup` stop and
  Studio is not stopped, resumes it, because pairing is a deliberate act;
- a 500 ms interval calls `engine.tick()` so the idle timeout works without frames.

**Snapshot store.** React reads a `Snapshot` through `useSyncExternalStore`
(`useSnapshot()` in `state/studio-context.tsx`). Event-driven updates notify at once;
per-frame updates are batched to one notification every `SNAPSHOT_INTERVAL_MS`
(100 ms). The log keeps `MAX_LOG` (60) entries.

### 8.2 Pack state

`StudioProvider` (`state/studio-context.tsx`) keeps the pack in a `useReducer` with
`packReducer` (`state/pack-reducer.ts`). Every edit goes through an action (`replace`,
`meta`, `addGesture`, `updateGesture`, `setTemplates`, `removeGesture`, `setBinding`,
`activation`, `settings`, `markSaved`). The reducer keeps the pack valid: removing a
gesture removes its binding and activation references (and switches to `always` if the
arm gesture goes), and choosing a control gesture drops its binding. An effect pushes
every new pack into `runtime.setPack()`. `dirty` means unexported changes. The pack lives in memory unless the person opts in to
"remember on this device" (`state/device-store.ts`, IndexedDB, the pack's `.hasta` text
only; `state/device-memory.ts` loads it through `parsePack` and saves it after changes).
`App.tsx` warns before the page is closed when work would be lost.

### 8.3 Screens and components

| Screen (`screens/`)    | Nav label  | Purpose                                                                                    |
| ---------------------- | ---------- | ------------------------------------------------------------------------------------------ |
| `GesturesScreen.tsx`   | Gestures   | Record, re-record, rename and delete gestures. Contains the `Recorder`.                    |
| `TestScreen.tsx`       | Test       | Practise, count false triggers, live confidence meters. Actions off unless opted in.       |
| `MapScreen.tsx`        | Actions    | Choose adapter and action per gesture; threshold, cooldown, hold and repeat sliders.       |
| `ActivationScreen.tsx` | Activation | Armed or always mode, arm/disarm gestures, idle timeout, gesture size, mirror.             |
| `PackScreen.tsx`       | Pack       | Metadata, notes, export (validated first), import, example packs.                          |
| `ConnectScreen.tsx`    | Connect    | Pair with the daemon; `usePairingLink` reads `#pair=` and removes it from the address bar. |

Components (`components/`): `CameraPanel` (video, overlay canvas, stats, closest
gesture), `KillSwitch` (big Stop button plus Esc anywhere), `StatusBar`, `ActivityLog`,
`Meter`, `Slider`.

Recording (`runtime/recorder.ts`) uses exactly the same normalisation as recognition:
`captureStatic` averages `STATIC_FRAMES` (6) frames into one template and gives up after
about 30 frames without a hand; `captureDynamic` uses the same `MotionSegmenter` and
smoother as the engine, rejects movements smaller than 0.8 x `minExtentFor(gestureSize)`,
and `toPackFrames` keeps at most 120 frames.

### 8.4 i18n

`i18n/en.ts` holds every message as a key; `t(key, values)` replaces `{placeholders}` and
falls back to English. `main.tsx` calls `setLanguage(navigator.language)`. To add a
language, copy `en.ts`, translate the values and register it in `i18n/index.ts`.

### 8.5 Offline support and CSP

- **Service worker** (`public/sw.js`, registered only in production builds from
  `main.tsx`): cache `hasta-studio-v1`, same-origin GET requests only, network first with
  the cache as fallback. After registering, the page posts the list of files it already
  loaded so the model and wasm are cached too. It never sees camera frames.
- **Content Security Policy** (`vite.config.ts`, injected into `index.html` at build time
  only): `default-src 'self'`; `connect-src 'self' ws://127.0.0.1:* ws://localhost:*`, so
  the page can only talk to its own origin and the local daemon. `'wasm-unsafe-eval'` is
  for MediaPipe, `'unsafe-eval'` for Ajv's schema compiler (precompiling the validator
  would remove it), `'unsafe-inline'` styles for meter widths. The dev server has no CSP.
- Dev runs on `127.0.0.1:5173`, preview on `127.0.0.1:4173` (both strict ports); these
  match the daemon's default allowed origins.

### 8.6 Where to change things in Studio

- **A new screen:** add it to `SCREENS` in `App.tsx` and a `nav.*` message.
- **New text:** add a key to `i18n/en.ts`; never hard-code UI strings.
- **New pack edits:** add a `PackAction` and a reducer test.
- **New live data for the UI:** add it to `Snapshot` and update it from `Runtime`.
- Run through the accessibility checklist in CONTRIBUTING.md for every UI change.

## 9. Extension points for later phases (not built yet)

None of the following exists today. This section only says where each would plug in, so
that today's code does not paint us into a corner.

- **Browsing the pack registry from Studio (not built yet).** The registry itself exists
  (RFC 0002, `packs/community`, section 5.1), but Studio deliberately does not contact it:
  people download a file and import it. A future, user-started browse button needs its
  own RFC; it would read `packs/index.json`, check the SHA-256 before import, sit beside
  the import code in `PackScreen.tsx`, and go through `parsePack` like any file.
  Signatures are future work in RFC 0002.
- **Dataset contributions, "the Commons" (not built yet).** Opt-in sharing of gesture data,
  to start with its own consent-focused RFC ([RFC 0003](rfcs/0003-commons-contributions.md), Phase 2). It would be a separate, explicit export
  step from Studio. It must never be wired into the recognition path, and it must follow
  the rule in [docs/accessibility.md](accessibility.md): no inference or labelling of
  health or ability.
- **Remember on this device (built in Phase 1).** See section 8.2.
- **Mobile (not built yet).** `@hasta/core` is already platform-free. A mobile app would
  provide its own camera and tracking (implementing the tracker's `Backend` shape, or
  producing `TrackerFrame` objects directly) and its own output instead of the daemon.
  Packs would work unchanged as long as the coordinate conventions in section 4.1 are
  kept.
- **A learned model for embedded devices (not built yet).** `hasta-lite` (section 11)
  ports the template matchers to C. A small learned model could replace or sit beside
  them: anything that returns `Score[]` can be passed to `decide()`, and the engine's
  timing, activation and kill rules stay the same. A model that needs a different
  normalisation needs a new method name and an RFC; model data could travel in
  `extensions` first. A landmark model that runs on a microcontroller is also future work.
- **Two-hand gestures and sequences (not built yet).** Start at `pickHand` and the engine's
  static state; the pack format would need a new version.

## 10. Testing strategy

Run everything with `pnpm test` (Vitest, one run for all TypeScript packages, configured
in `vitest.config.ts`) and `pytest` in `daemon/`. CI runs both on Windows, macOS and
Linux (Python 3.11 and 3.13), plus lint, typecheck and a Studio build. The C library is
tested with `make -C embedded/hasta-lite test` on Linux and macOS (section 11.3).

### 10.1 TypeScript suites

| File                                                                          | Covers                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/normalise.test.ts`                                         | Translation, scale and combined invariance; wrist at origin and palm size 1; rotation kept; left-hand mirroring on/off; degenerate hands; isotropic conversion.                                                                                          |
| `packages/core/src/static-recogniser.test.ts`                                 | Each pose recognised in at least 95 % of 200 noisy samples; random noise rejected; fewer than 5 % of random hand-like poses accepted; thresholds; ambiguity; handedness.                                                                                 |
| `packages/core/src/dynamic.test.ts`                                           | DTW basics; the same swipe at 250-1500 ms; six movements told apart at different speeds and sizes; opposite swipes; fidgeting rejected; segmenter splits and ignores rest noise; gesture size.                                                           |
| `packages/core/src/engine.test.ts`                                            | Hold, release to re-arm, repeat, cooldown, still-only static scoring; one fire per swipe; return-stroke suppression; arming, disarming, idle timeout, kill/resume; robustness.                                                                           |
| `packages/tracker/src/convert.test.ts`                                        | Selfie mirroring, isotropic scaling, display coordinates, anatomical hand labels, dropped hands, no mutation; back camera (same pose gives the same landmarks and hand).                                                                                 |
| `packages/tracker/src/network-guard.test.ts`                                  | Telemetry blocked, allow-lists, relative URLs, single install.                                                                                                                                                                                           |
| `packages/tracker/src/stats.test.ts`                                          | Strictly increasing timestamps and the FPS meter.                                                                                                                                                                                                        |
| `packages/pack/src/pack.test.ts`                                              | Valid packs, readable errors for broken ones, cross-reference rules, 5 MB limit, lossless and byte-stable round trips, helpers.                                                                                                                          |
| `packages/adapter-sdk/src/sdk.test.ts`                                        | `DaemonClient` against a fake socket (pairing, wrong token, pushed status, dropped connection, timeout); command checks; adapters; pairing helpers.                                                                                                      |
| `adapters/os-input/src/index.test.ts`, `adapters/presenter/src/index.test.ts` | Each action produces the right, allow-listed commands; unsafe shortcuts refused.                                                                                                                                                                         |
| `apps/studio/src/state/pack-reducer.test.ts`                                  | Dirty flag, cascading removals, control gestures, binding order, settings.                                                                                                                                                                               |
| `apps/studio/src/screens/PackScreen.test.tsx`                                 | Import errors and example packs (jsdom, React Testing Library).                                                                                                                                                                                          |
| `packages/cli/src/**/*.test.ts`                                               | Argument parsing, registry rules (placement, names, licences, layout, CRLF), deterministic index and escaped catalogue, each command on temp folders with valid, broken and non-canonical packs and bundles, and the real executable in a child process. |
| `scripts/example-packs.test.ts`                                               | The committed example packs (and their copies in `packs/community/hasta`) are up to date and valid, and the presenter pack works end to end on synthetic gestures.                                                                                       |
| `embedded/golden.test.ts`                                                     | The committed golden vectors, demo header and demo frames are up to date; the TypeScript engine recognises the demo frames.                                                                                                                              |
| `embedded/tools/c-header.test.ts`                                             | C float and string literals, identifiers, and the `pnpm embedded:export` command exactly as written in `package.json`.                                                                                                                                   |

### 10.2 Synthetic hands

`packages/core/src/testing/synthetic-hand.ts` (importable as `@hasta/core/testing`) builds
21 landmarks from finger-curl angles, so no camera and no real person are needed:

- `seededRandom` (mulberry32) and `gaussian` make every run identical;
- `POSES` (`open`, `fist`, `point`, `peace`, `three`, `rock`, `thumbUp`, `thumbDown`, `pinch`)
  and `randomPose` for "someone just moving about";
- `sampleHand` places a pose with random position, size and rotation plus tracker-like
  noise (`addNoise`);
- `PATHS` (`swipeLeft`, `swipeRight`, `swipeUp`, `swipeDown`, `circleClockwise`,
  `circleCounter`), `movementFrames` and `holdFrames` produce whole streams of
  `TrackerFrame`s with explicit timestamps.

`packages/core/src/test-helpers.ts` adds shared helpers for core tests (for example
`recordMovement`, which runs frames through the same smoothing and segmenter as the
engine).

### 10.3 Daemon suites

`daemon/tests/`: `test_allowlist.py`, `test_auth.py`, `test_killswitch.py` (listeners,
"hotkey twice does not resume", thread safety), `test_protocol.py`, `test_server.py` (a real server on a
free port with a `FakeClock`: origins, hosts, tokens, lockout, timeouts, kill and resume,
hotkey from another thread, disconnects, replacement, rate limit, size limits, sink
errors, sink off the loop thread, token never logged), `test_sinks.py` (with a fake
pynput), `test_cli.py` (the banner matches `docs/protocol.md`) and `test_scaffold.py`.
Shared helpers are in `tests/_support.py`.

### 10.4 Rules

- **Tests never press real keys or move the mouse.** Daemon tests use `FakeSink`, and
  `PynputSink` refuses to start under pytest unless `HASTA_ALLOW_REAL_INPUT=1` is set, so a
  mistake fails instead of typing. TypeScript tests use a fake socket for the
  `DaemonClient`.
- **No sleeping and no real clock.** Pass timestamps to the engine; use `FakeClock` in the
  daemon.
- **No camera, network or model** in automated tests, and never write camera frames to disk.
- **Every bug fix comes with a test** that fails before the fix.

## 11. Embedded: `hasta-lite` (`embedded/`)

`hasta-lite` is the recognition half of `@hasta/core` in dependency-free C99, for
microcontrollers and other C programs. The user guide, with memory and CPU figures and
porting notes, is [embedded/README.md](../embedded/README.md).

### 11.1 What is ported

| TypeScript (`packages/core/src`)                                            | C (`embedded/hasta-lite/src`)                                                                                                |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `normalise.ts`: `palmSize`, `normaliseShape`                                | `normalise.c`: `hasta_palm_size`, `hasta_normalise`                                                                          |
| `confidence.ts`, `static-recogniser.ts`                                     | `static.c`: distances, `hasta_score_static`, `hasta_decide`                                                                  |
| `dynamic.ts`: `samplesToFrames`, `resample`, `prepare`, `dtw`, `pathExtent` | `dynamic.c`: `hasta_frames_relative`, `hasta_prepare`, `hasta_movement_cost`, `hasta_path_extent`, `hasta_classify_movement` |
| `dynamic.ts`: `MotionSegmenter` with `DEFAULT_SEGMENTER`                    | `segmenter.c`: `hasta_segmenter_*`                                                                                           |

Not ported: the 1€ filter, the `Engine` rules (hold, cooldown, release, activation, kill
switch), calibration and threshold suggestions. Every constant (`Z_WEIGHT`, the sigmas,
`AMBIGUITY_RATIO`, `SHAPE_WEIGHT`, `DTW_BAND`, `RESAMPLE_POINTS`, `BASE_MIN_EXTENT`, the
segmenter defaults) is a `HASTA_*` macro in `include/hasta_lite.h` that names the core
constant in its comment.

Differences that are on purpose:

- Maths is in `float`, not `double`. Results agree with core within about 2e-5.
- No allocation: the caller passes buffers. The segmenter's speed window holds at most
  `HASTA_SPEED_WINDOW_MAX` (16) samples, enough for 150 frames per second; core's grows
  as needed. A movement that does not fit the caller's buffer is dropped, like one longer
  than 2.5 s.
- Score lists keep only the best `max_scores` entries (two are enough for a decision), in
  the same order as core's stable sort.
- `hasta_classify_movement` reports a movement below the minimum size as
  `HASTA_REJECT_TOO_SMALL`, where the engine reports `bigEnough: false` and no decision.

### 11.2 The pack exporter

`embedded/tools/export-pack.ts` (`pnpm embedded:export <pack> [--name x] [--out file]`)
reads a pack with `parsePack` and writes a header of `static const` data: static
templates as they are, and dynamic templates already run through core's `prepare()` (32
points, unit-box wrist path), so a device does no work at start-up and keeps templates in
flash. It runs on plain Node with `--experimental-transform-types`; `tools/register.mjs`
adds a resolve hook for the workspace's extensionless imports, so no new dependency is
needed.

### 11.3 Keeping C and TypeScript in step

`embedded/golden.test.ts` generates `hasta-lite/test/golden.h` from `@hasta/core` and the
synthetic hands: a pack written by the same exporter, static cases, movements and a
segmenter stream, with every expected number and decision. `test/test_main.c` compares
numbers within 1e-4 and requires decisions, score order and segment boundaries to match
exactly. The generator refuses cases within 0.1 % of a threshold, so float rounding
cannot flip a decision. Like the example packs, `pnpm test` fails when the file is stale;
regenerate with `pnpm embedded:golden`.

The CI job `embedded` runs that Vitest check, then `make test` with gcc and clang on
Ubuntu and Apple clang on macOS, a build under AddressSanitizer and
UndefinedBehaviorSanitizer, the CMake build with `ctest`, and the desktop demo against
its expected output.

### 11.4 Where to change things

- **Changed a recognition constant or algorithm in core:** make the same change in
  `hasta-lite`, run `pnpm embedded:golden`, then `make -C embedded/hasta-lite test`. If
  packs are affected, the RFC changes too.
- **New fields in the C header:** `embedded/tools/c-header.ts` and the structs in
  `hasta_lite.h`, then regenerate.
