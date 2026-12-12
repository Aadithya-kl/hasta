/**
 * The messages between the main thread and the tracker worker.
 *
 * Only two things ever cross: a video frame going IN (an ImageBitmap that is
 * transferred, never copied, and closed by the worker), and landmark numbers coming OUT.
 */
import type { RawHandResult } from './convert';
import type { LandmarkerConfig } from './options';

/** Main thread → worker. */
export type ToWorker =
  | { type: 'init'; config: LandmarkerConfig }
  | { type: 'detect'; id: number; frame: ImageBitmap; timestamp: number }
  | { type: 'dispose' };

/** Worker → main thread. */
export type FromWorker =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'init-error'; message: string }
  | { type: 'result'; id: number; result: RawHandResult; inferenceMs: number }
  | { type: 'detect-error'; id: number; message: string };
