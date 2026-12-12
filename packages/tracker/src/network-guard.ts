/**
 * Keeps MediaPipe's usage metrics on the device.
 *
 * @mediapipe/tasks-vision (checked in 1.4.0) sends performance and usage metrics
 * (no images, no landmarks) to Google every 60 s with `fetch`. Hasta promises that
 * nothing leaves the device except landmark numbers inside the app, so we wrap `fetch`
 * and refuse those requests. When the first request fails, MediaPipe's logger stops
 * trying for the rest of the session.
 */

/** Hosts that MediaPipe sends metrics to. */
export const TELEMETRY_HOSTS: readonly string[] = ['odml.pa.googleapis.com'];

const GUARDED = Symbol.for('hasta.fetchGuard');

/** The bit of a global scope (window or worker) that we touch. */
export interface FetchScope {
  fetch: typeof fetch;
  location?: { href: string };
}

/** Is `url` a request we allow? */
export type FetchFilter = (url: URL) => boolean;

/** Refuses requests to MediaPipe's metrics endpoint and lets everything else through. */
export const blockTelemetry: FetchFilter = (url) => !TELEMETRY_HOSTS.includes(url.hostname);

/**
 * Wrap `scope.fetch` so requests for which `allow` returns false are rejected with a
 * TypeError (as if the network were down). Safe to call more than once: only the first
 * call on a scope installs the guard.
 */
export function installFetchGuard(scope: FetchScope, allow: FetchFilter): void {
  const current = scope.fetch as typeof fetch & { [GUARDED]?: true };
  if (typeof current !== 'function' || current[GUARDED]) return;

  let reported = false;
  const guarded = ((input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let url: URL | null = null;
    try {
      url = new URL(href, scope.location?.href);
    } catch {
      // Not a URL we can parse; let fetch itself report the error.
    }
    if (url && !allow(url)) {
      if (!reported)
        console.info(`Hasta: blocked a request to ${url.origin} (nothing leaves the device).`);
      reported = true;
      return Promise.reject(new TypeError(`Hasta: blocked a request to ${url.origin}`));
    }
    return current.call(scope, input, init);
  }) as typeof fetch & { [GUARDED]?: true };
  guarded[GUARDED] = true;
  scope.fetch = guarded;
}
