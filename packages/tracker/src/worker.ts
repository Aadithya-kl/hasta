/**
 * The tracker's Web Worker: runs MediaPipe off the main thread so the UI stays smooth.
 *
 * It receives frames as transferred ImageBitmaps, runs the model, closes each bitmap
 * straight away and sends back only landmark numbers. Frames are never stored.
 */
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { detect, loadLandmarker } from './landmarker';
import type { FromWorker, ToWorker } from './messages';
import { installFetchGuard } from './network-guard';
import type { LandmarkerConfig } from './options';

/** The parts of the worker global scope we use (avoids pulling in the WebWorker lib, which clashes with DOM). */
interface WorkerScope {
  fetch: typeof fetch;
  location: { href: string };
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker): void;
  close(): void;
}

const scope = self as unknown as WorkerScope;
let landmarker: HandLandmarker | null = null;

/** Inside the worker we know exactly what may be fetched: the model and the wasm runtime. */
function onlyModelAndWasm(config: LandmarkerConfig) {
  return (url: URL) =>
    url.href === config.modelUrl || url.href.startsWith(`${config.wasmBaseUrl}/`);
}

async function init(config: LandmarkerConfig): Promise<void> {
  installFetchGuard(scope, onlyModelAndWasm(config));
  try {
    const loaded = await loadLandmarker(config, true);
    landmarker = loaded.landmarker;
    scope.postMessage({ type: 'ready', delegate: loaded.delegate });
  } catch (err) {
    scope.postMessage({ type: 'init-error', message: String((err as Error)?.message ?? err) });
  }
}

scope.onmessage = (event) => {
  const msg = event.data;
  switch (msg.type) {
    case 'init':
      void init(msg.config);
      break;
    case 'detect':
      try {
        if (!landmarker) throw new Error('Hand model is not loaded.');
        const { result, inferenceMs } = detect(landmarker, msg.frame, msg.timestamp);
        scope.postMessage({ type: 'result', id: msg.id, result, inferenceMs });
      } catch (err) {
        scope.postMessage({ type: 'detect-error', id: msg.id, message: String(err) });
      } finally {
        msg.frame.close(); // always free the frame, whatever happened
      }
      break;
    case 'dispose':
      landmarker?.close();
      landmarker = null;
      scope.close();
      break;
  }
};
