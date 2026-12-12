/** Main-thread backend: simplest and works everywhere, but inference blocks the UI thread. */
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { Backend } from './backend';
import { detect, loadLandmarker } from './landmarker';
import { blockTelemetry, installFetchGuard } from './network-guard';
import type { LandmarkerConfig } from './options';

export async function createMainBackend(config: LandmarkerConfig): Promise<Backend> {
  // On the main thread the app may fetch other things, so only MediaPipe's metrics are blocked.
  installFetchGuard(window, blockTelemetry);
  let landmarker: HandLandmarker | null = (await loadLandmarker(config, false)).landmarker;
  return {
    mode: 'main',
    // The video element goes straight to MediaPipe: no copy of the frame is made here.
    async detect(video, timestamp) {
      if (!landmarker) throw new Error('Tracker disposed.');
      return detect(landmarker, video, timestamp);
    },
    dispose() {
      landmarker?.close();
      landmarker = null;
    },
  };
}
