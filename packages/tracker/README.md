# @hasta/tracker

Hand tracking in the browser. Opens the webcam, runs the
[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
on every frame and gives you 21 landmarks per hand as plain numbers.

## Privacy guarantee

Camera frames never leave this package:

- Frames go from the `<video>` element straight to MediaPipe, either on the main thread
  or as an `ImageBitmap` **transferred** to our own Web Worker, which closes it right
  after inference. Only one frame is in flight at a time; nothing is queued or stored.
- We never draw frames to a canvas that we read back, never store them, never write them
  to disk and never send them anywhere.
- The only network requests are for the model and the wasm runtime, from the URLs you
  configure (by default the app's own origin, so it works offline).
- MediaPipe Tasks normally sends usage metrics (no images) to Google. The tracker blocks
  those requests (see `src/network-guard.ts`). Inside the worker, every request other
  than the model and wasm files is refused.

Only landmark numbers come out.

## Setup

Run `pnpm fetch-models` once at the repo root. It downloads `hand_landmarker.task`
(checked against a pinned SHA-256) and copies the wasm runtime into
`apps/studio/public/`, so Studio serves everything itself.

## Example

```ts
import { CameraError, createTracker, openCamera } from '@hasta/tracker';

const video = document.querySelector('video')!;
try {
  const camera = await openCamera(video); // 640×480, front camera, no audio
  const tracker = await createTracker(); // loads /models/hand_landmarker.task and /wasm/*
  tracker.start(video, (result) => {
    for (const hand of result.hands) console.info(hand.hand, hand.score, hand.points[8]);
    // result.display: the same points in 0–1 selfie-view picture coordinates, for overlays
    // result.stats: { fps, inferenceMs, mode }
  });
  // later: tracker.stop(); camera.stop(); tracker.dispose();
} catch (err) {
  if (err instanceof CameraError) showMessage(err.message); // err.kind: 'not-allowed' | 'not-found' | …
}
```

`listCameras()` returns `{ deviceId, label }` for each camera; pass a `deviceId` to
`openCamera(video, { deviceId })`.

On phones and tablets, `openCamera(video, { facingMode: 'environment' })` asks for the back
camera (`'user'`, the front camera, is the default). The handle's `facing` says which way
the opened camera really faces; pass it on so landmarks keep one convention:

```ts
const camera = await openCamera(video, { facingMode: 'environment' });
tracker.start(video, onResult, { facing: camera.facing });
```

## Coordinates

`result.hands[i].points` follow RFC 0001, section 8.1:

- **Selfie view:** x is mirrored (`x ← 1 − x`), so the picture matches what the person
  sees of themself on screen.
- **Isotropic:** x and z are multiplied by the aspect ratio (width ÷ height), y is
  unchanged, so one unit has the same length on every axis.
- **Anatomical hand:** `hand` is the person's real hand. It is derived from MediaPipe's
  handedness label in `src/convert.ts` (`anatomicalHand`).

`result.display` holds the same hands (same order) in the picture's view but **not**
isotropic: x and y are 0–1 of the picture, ready to draw on top of the video (mirrored for
the front camera, unmirrored for the back camera).

**Back camera** (`facing: 'environment'`): the back camera looks where the person looks,
so the picture is shown unmirrored. The tracker maps each point to the coordinates the
same pose would get from the front camera: x is not mirrored (a move to the person's left
is already a move left in the picture) and z is negated (depth points the other way). The
hand label is unchanged: a camera never mirrors what it records, so MediaPipe's label
names the real hand with either camera. The full reasoning is in `src/convert.ts`.

## Worker or main thread

`mode: 'auto'` (the default) starts a module Web Worker. If the worker fails to start or
does not load the model within 10 seconds, the tracker logs one warning and runs on the
main thread instead, so you always get tracking. Use `mode: 'worker'` or `mode: 'main'`
to force one. `tracker.mode` tells you which one is running.

The GPU is tried first; if it cannot start (checked with a blank warm-up frame), the
tracker falls back to the CPU. Set `delegate: 'CPU'` to skip the GPU.

## Files

| File                | What it does                                               |
| ------------------- | ---------------------------------------------------------- |
| `tracker.ts`        | `createTracker()`, backend choice, the frame loop          |
| `convert.ts`        | Pure MediaPipe → Hasta coordinate conversion (unit tested) |
| `camera.ts`         | `openCamera()`, `listCameras()`, `CameraError`             |
| `landmarker.ts`     | Loads MediaPipe (GPU → CPU fallback) and runs one frame    |
| `worker.ts`         | The Web Worker                                             |
| `worker-backend.ts` | Main-thread side of the worker: transfers frames, timeouts |
| `main-backend.ts`   | Runs MediaPipe on the main thread                          |
| `messages.ts`       | Typed messages between the two                             |
| `network-guard.ts`  | Blocks MediaPipe's usage metrics                           |
| `stats.ts`          | FPS meter and strictly increasing timestamps               |
