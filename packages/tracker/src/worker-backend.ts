/**
 * Worker backend: runs MediaPipe in a Web Worker so inference never blocks the UI.
 *
 * Each frame is grabbed as an ImageBitmap and TRANSFERRED to the worker (not copied);
 * the worker closes it as soon as the model has run.
 */
import type { Backend, BackendResult } from './backend';
import type { FromWorker, ToWorker } from './messages';
import type { LandmarkerConfig } from './options';

/** How long the worker may take to load the wasm runtime and the model. */
export const WORKER_INIT_TIMEOUT_MS = 10_000;

export async function createWorkerBackend(config: LandmarkerConfig): Promise<Backend> {
  if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') {
    throw new Error('Web Workers or createImageBitmap are not supported here.');
  }
  // Vite recognises this exact pattern and bundles worker.ts as a module worker.
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const send = (msg: ToWorker, transfer: Transferable[] = []) => worker.postMessage(msg, transfer);

  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (r: BackendResult) => void; reject: (e: Error) => void }
  >();
  /** Set once the worker has failed or been disposed; later frames are refused at once. */
  let broken: Error | null = null;
  let fail: (e: Error) => void = () => {};

  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(`The tracker worker did not start within ${WORKER_INIT_TIMEOUT_MS / 1000} s.`),
        ),
      WORKER_INIT_TIMEOUT_MS,
    );
    fail = (err) => {
      broken ??= err;
      clearTimeout(timer);
      reject(err);
      for (const p of pending.values()) p.reject(err);
      pending.clear();
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fail(new Error(`Tracker worker error: ${event.message || 'failed to load'}`));
    };
    worker.onmessageerror = () => fail(new Error('Tracker worker sent an unreadable message.'));
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'ready':
          clearTimeout(timer);
          resolve();
          break;
        case 'init-error':
          fail(new Error(msg.message));
          break;
        case 'result':
        case 'detect-error': {
          const p = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.type === 'result') p?.resolve(msg);
          else p?.reject(new Error(msg.message));
          break;
        }
      }
    };
  });

  send({ type: 'init', config });
  try {
    await ready;
  } catch (err) {
    worker.terminate();
    throw err;
  }

  return {
    mode: 'worker',
    async detect(video, timestamp) {
      if (broken) throw broken;
      const frame = await createImageBitmap(video);
      const id = nextId++;
      return new Promise<BackendResult>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        try {
          send({ type: 'detect', id, frame, timestamp }, [frame]);
        } catch (err) {
          pending.delete(id);
          frame.close();
          reject(err as Error);
        }
      });
    },
    dispose() {
      send({ type: 'dispose' });
      worker.terminate();
      fail(new Error('Tracker disposed.'));
    },
  };
}
