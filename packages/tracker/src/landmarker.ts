/**
 * Creating and running MediaPipe's HandLandmarker. Used by both the worker and the
 * main-thread backend, so the two behave the same.
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { ImageSource } from '@mediapipe/tasks-vision';
import type { RawHandResult } from './convert';
import type { LandmarkerConfig } from './options';

export interface LoadedLandmarker {
  landmarker: HandLandmarker;
  delegate: 'GPU' | 'CPU';
}

/**
 * Load the wasm runtime and the model, trying the GPU first (unless `config.delegate`
 * is 'CPU') and falling back to the CPU if the GPU fails to start.
 *
 * `moduleWasm` picks the ES-module build of the wasm loader. A module worker needs it:
 * `importScripts` is not available there, so tasks-vision loads the loader with
 * `import()`, which only works for the module build. On the main thread the classic
 * build is loaded with a <script> tag.
 */
export async function loadLandmarker(
  config: LandmarkerConfig,
  moduleWasm: boolean,
): Promise<LoadedLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(config.wasmBaseUrl, moduleWasm);
  const create = async (delegate: 'GPU' | 'CPU'): Promise<HandLandmarker> => {
    const landmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: config.modelUrl, delegate },
      runningMode: 'VIDEO',
      numHands: config.numHands,
      minHandDetectionConfidence: config.minDetectionConfidence,
      minHandPresenceConfidence: config.minPresenceConfidence,
      minTrackingConfidence: config.minTrackingConfidence,
    });
    try {
      warmUp(landmarker);
    } catch (err) {
      landmarker.close();
      throw err;
    }
    return landmarker;
  };

  if (config.delegate === 'GPU') {
    try {
      return { landmarker: await create('GPU'), delegate: 'GPU' };
    } catch (err) {
      console.warn('Hasta tracker: GPU not available, using the CPU instead.', err);
    }
  }
  return { landmarker: await create('CPU'), delegate: 'CPU' };
}

/**
 * Run one blank frame through the model so GPU problems show up now (and we can fall
 * back to the CPU) rather than on the first real frame. Uses timestamp 0: every real
 * frame uses performance.now(), which is larger.
 */
function warmUp(landmarker: HandLandmarker): void {
  landmarker.detectForVideo(new ImageData(64, 64), 0);
}

/** Run the model on one frame and keep only the numbers we need. */
export function detect(
  landmarker: HandLandmarker,
  image: ImageSource,
  timestamp: number,
): { result: RawHandResult; inferenceMs: number } {
  const start = performance.now();
  const r = landmarker.detectForVideo(image, timestamp);
  const inferenceMs = performance.now() - start;
  return {
    inferenceMs,
    result: {
      landmarks: r.landmarks.map((hand) => hand.map(({ x, y, z }) => ({ x, y, z }))),
      handedness: (r.handedness ?? r.handednesses ?? []).map((cats) =>
        cats.map(({ categoryName, score }) => ({ categoryName, score })),
      ),
    },
  };
}
