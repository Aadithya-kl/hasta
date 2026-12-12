/** A backend runs the model on frames, either in a Web Worker or on the main thread. */
import type { RawHandResult } from './convert';

export interface Backend {
  readonly mode: 'worker' | 'main';
  /**
   * Run the model on the video's current frame. The caller makes sure only one call is
   * in flight at a time and that timestamps strictly increase.
   */
  detect(video: HTMLVideoElement, timestamp: number): Promise<BackendResult>;
  dispose(): void;
}

export interface BackendResult {
  result: RawHandResult;
  inferenceMs: number;
}
