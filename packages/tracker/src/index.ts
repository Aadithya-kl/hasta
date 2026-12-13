/**
 * @hasta/tracker: hand tracking in the browser with MediaPipe Hand Landmarker.
 *
 * PRIVACY GUARANTEE
 * -----------------
 * Camera frames never leave this package. They go from the <video> element straight to
 * MediaPipe (on the main thread, or transferred as an ImageBitmap to our own Web
 * Worker, which closes it right after inference). This package never draws frames to a
 * canvas that it reads back, never stores frames, never writes them to disk and never
 * sends them over the network. The only network requests it makes are for the model
 * and the wasm runtime, from the URLs in TrackerOptions; MediaPipe's own usage metrics
 * are blocked (see network-guard.ts). Only landmark numbers come out of the tracker.
 */
export { createTracker } from './tracker';
export type { Tracker, TrackStartOptions } from './tracker';
export type { TrackerOptions, TrackerResult, TrackerStats } from './options';
export { CameraError, listCameras, openCamera, reportedFacing } from './camera';
export type { CameraErrorKind, CameraHandle, OpenCameraOptions } from './camera';
export { anatomicalHand, toTrackerHands } from './convert';
export type { CameraFacing, ConvertedHands, RawCategory, RawHandResult } from './convert';
