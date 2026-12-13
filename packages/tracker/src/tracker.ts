/**
 * createTracker(): picks a backend (worker or main thread) and runs the frame loop.
 *
 * The loop takes at most one frame at a time: while a frame is being processed, new
 * frames are skipped rather than queued, so latency stays low on slow machines.
 */
import type { Backend } from './backend';
import { toTrackerHands, type CameraFacing } from './convert';
import { createMainBackend } from './main-backend';
import { resolveConfig } from './options';
import type { LandmarkerConfig, TrackerOptions, TrackerResult } from './options';
import { FpsMeter, nextTimestamp } from './stats';
import { createWorkerBackend } from './worker-backend';

export interface TrackStartOptions {
  /**
   * Which way the camera faces (see `CameraHandle.facing`). Default 'user'. Landmarks
   * follow RFC 0001 §8.1 for both; see the back-camera notes in convert.ts.
   */
  facing?: CameraFacing;
}

export interface Tracker {
  readonly mode: 'worker' | 'main';
  /** Begin processing frames from a playing <video>. Calls onResult for every processed frame. */
  start(
    video: HTMLVideoElement,
    onResult: (r: TrackerResult) => void,
    options?: TrackStartOptions,
  ): void;
  /** Stop the loop. You can call start() again afterwards. */
  stop(): void;
  /** Free the model and terminate the worker. The tracker cannot be used afterwards. */
  dispose(): void;
}

/** Load the hand model and get ready to track. Rejects only if no backend can start. */
export async function createTracker(options: TrackerOptions = {}): Promise<Tracker> {
  const config = resolveConfig(options, document.baseURI);
  return new FrameLoop(await createBackend(config, options.mode ?? 'auto'));
}

async function createBackend(
  config: LandmarkerConfig,
  mode: 'auto' | 'worker' | 'main',
): Promise<Backend> {
  if (mode === 'main') return createMainBackend(config);
  if (mode === 'worker') return createWorkerBackend(config);
  try {
    return await createWorkerBackend(config);
  } catch (err) {
    console.warn('Hasta tracker: the Web Worker did not start, tracking on the main thread.', err);
    return createMainBackend(config);
  }
}

class FrameLoop implements Tracker {
  /** Bumped on every start/stop, so callbacks from an older run can tell they are stale. */
  private generation = 0;
  private cancelNext: (() => void) | null = null;
  private busy = false;
  private lastTimestamp = 0;
  private lastVideoTime = -1;
  private readonly fps = new FpsMeter();
  private reportedError = false;
  private disposed = false;

  constructor(private readonly backend: Backend) {}

  get mode(): 'worker' | 'main' {
    return this.backend.mode;
  }

  start(
    video: HTMLVideoElement,
    onResult: (r: TrackerResult) => void,
    options: TrackStartOptions = {},
  ): void {
    if (this.disposed) throw new Error('This tracker has been disposed.');
    this.stop();
    const generation = this.generation;
    const facing = options.facing ?? 'user';
    this.lastVideoTime = -1;
    this.fps.reset();
    this.schedule(video, () => this.tick(video, onResult, generation, facing));
  }

  stop(): void {
    this.generation++;
    this.cancelNext?.();
    this.cancelNext = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.backend.dispose();
  }

  /** Call `fn` on the next video frame (or the next animation frame as a fallback). */
  private schedule(video: HTMLVideoElement, fn: () => void): void {
    if (typeof video.requestVideoFrameCallback === 'function') {
      const handle = video.requestVideoFrameCallback(fn);
      this.cancelNext = () => video.cancelVideoFrameCallback(handle);
    } else {
      const handle = requestAnimationFrame(fn);
      this.cancelNext = () => cancelAnimationFrame(handle);
    }
  }

  private tick(
    video: HTMLVideoElement,
    onResult: (r: TrackerResult) => void,
    generation: number,
    facing: CameraFacing,
  ): void {
    if (generation !== this.generation) return;
    this.schedule(video, () => this.tick(video, onResult, generation, facing));

    // Skip: a frame is still being processed, the video has no picture yet, or this
    // is the same frame as last time.
    if (this.busy) return;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;
    if (video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;

    const timestamp = nextTimestamp(this.lastTimestamp, performance.now());
    this.lastTimestamp = timestamp;
    const { videoWidth, videoHeight } = video;
    this.busy = true;

    this.backend
      .detect(video, timestamp)
      .then(({ result, inferenceMs }) => {
        if (generation !== this.generation) return;
        const { hands, display } = toTrackerHands(result, videoWidth, videoHeight, facing);
        const stats = { fps: this.fps.tick(timestamp), inferenceMs, mode: this.mode };
        try {
          onResult({ timestamp, hands, display, stats });
        } catch (err) {
          console.error('Hasta tracker: the onResult callback threw.', err);
        }
      })
      .catch((err: unknown) => {
        if (generation !== this.generation || this.reportedError) return;
        this.reportedError = true; // report once, keep trying on later frames
        console.error('Hasta tracker: a frame could not be processed.', err);
      })
      .finally(() => {
        this.busy = false;
      });
  }
}
