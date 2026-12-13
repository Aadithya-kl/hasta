/** Options and public result types of the tracker. */
import type { Point3, TrackerFrame } from '@hasta/core';

export interface TrackerOptions {
  /** URL of hand_landmarker.task, default '/models/hand_landmarker.task' (resolved against document.baseURI). */
  modelUrl?: string;
  /** Base URL of the tasks-vision wasm files, default '/wasm' (resolved against document.baseURI). */
  wasmBaseUrl?: string;
  /** Most hands to track at once. Default 2. */
  numHands?: number;
  /** Minimum confidence for the palm detector to report a new hand. Default 0.6. */
  minDetectionConfidence?: number;
  /** Minimum confidence that a tracked hand is still there. Default 0.6. */
  minPresenceConfidence?: number;
  /** Minimum confidence to keep tracking instead of re-detecting. Default 0.5. */
  minTrackingConfidence?: number;
  /** 'auto' (default) tries a Web Worker and falls back to the main thread; 'worker' | 'main' force one. */
  mode?: 'auto' | 'worker' | 'main';
  /** Default 'GPU', with an automatic fallback to 'CPU' if the GPU cannot be used. */
  delegate?: 'GPU' | 'CPU';
}

export interface TrackerStats {
  /** Processed frames per second (smoothed). */
  fps: number;
  /** Time spent inside MediaPipe for the last frame, in milliseconds. */
  inferenceMs: number;
  mode: 'worker' | 'main';
}

export interface TrackerResult extends TrackerFrame {
  stats: TrackerStats;
  /**
   * Image-space points per hand (0–1, NOT isotropic) in the picture as shown: mirrored
   * for the front camera, unmirrored for the back camera. For drawing overlays.
   */
  display: Point3[][];
}

/**
 * Everything needed to build a HandLandmarker, with defaults filled in and URLs made
 * absolute. Plain data, so it can be posted to the worker.
 */
export interface LandmarkerConfig {
  modelUrl: string;
  /** Absolute, without a trailing slash. */
  wasmBaseUrl: string;
  numHands: number;
  minDetectionConfidence: number;
  minPresenceConfidence: number;
  minTrackingConfidence: number;
  delegate: 'GPU' | 'CPU';
}

/** Fill in defaults and resolve URLs against `baseUrl` (normally `document.baseURI`). */
export function resolveConfig(options: TrackerOptions, baseUrl: string): LandmarkerConfig {
  return {
    modelUrl: new URL(options.modelUrl ?? '/models/hand_landmarker.task', baseUrl).href,
    wasmBaseUrl: new URL(options.wasmBaseUrl ?? '/wasm', baseUrl).href.replace(/\/+$/, ''),
    numHands: options.numHands ?? 2,
    minDetectionConfidence: options.minDetectionConfidence ?? 0.6,
    minPresenceConfidence: options.minPresenceConfidence ?? 0.6,
    minTrackingConfidence: options.minTrackingConfidence ?? 0.5,
    delegate: options.delegate ?? 'GPU',
  };
}
