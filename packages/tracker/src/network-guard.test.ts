import { describe, expect, it, vi } from 'vitest';
import { blockTelemetry, installFetchGuard } from './network-guard';
import type { FetchScope } from './network-guard';

function fakeScope(): FetchScope & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    location: { href: 'http://127.0.0.1:5173/studio/' },
    fetch: vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response('ok');
    }) as unknown as typeof fetch,
  };
}

describe('installFetchGuard', () => {
  it('blocks MediaPipe metrics and lets other requests through', async () => {
    const scope = fakeScope();
    installFetchGuard(scope, blockTelemetry);
    await expect(
      scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }),
    ).rejects.toThrow(TypeError);
    await expect(scope.fetch('/models/hand_landmarker.task')).resolves.toBeInstanceOf(Response);
    expect(scope.calls).toEqual(['/models/hand_landmarker.task']);
  });

  it('resolves relative URLs against the scope location', async () => {
    const scope = fakeScope();
    const seen: string[] = [];
    installFetchGuard(scope, (url) => {
      seen.push(url.href);
      return true;
    });
    await scope.fetch('wasm/x.wasm');
    await scope.fetch(new URL('http://example.test/a'));
    await scope.fetch(new Request('http://example.test/b'));
    expect(seen).toEqual([
      'http://127.0.0.1:5173/studio/wasm/x.wasm',
      'http://example.test/a',
      'http://example.test/b',
    ]);
  });

  it('supports an allow-list', async () => {
    const scope = fakeScope();
    installFetchGuard(scope, (url) => url.pathname.startsWith('/wasm/'));
    await expect(scope.fetch('http://127.0.0.1:5173/wasm/a.wasm')).resolves.toBeDefined();
    await expect(scope.fetch('https://cdn.example.com/a.wasm')).rejects.toThrow(/blocked/);
  });

  it('installs only once', async () => {
    const scope = fakeScope();
    installFetchGuard(scope, () => true);
    const first = scope.fetch;
    installFetchGuard(scope, () => false);
    expect(scope.fetch).toBe(first);
    await expect(scope.fetch('/x')).resolves.toBeDefined();
  });
});
