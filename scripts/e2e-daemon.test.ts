/**
 * End to end, minus the camera: synthetic hand frames → engine → presenter adapter →
 * DaemonClient → the real Python daemon in --dry-run mode (it logs commands instead of
 * pressing keys). Proves the whole chain agrees on the protocol, including pairing,
 * the startup kill, the allow-list and the kill switch.
 *
 * Runs when a Python with the daemon installed is found:
 *   HASTA_DAEMON_PYTHON=/path/to/python pnpm test
 * or daemon/.venv exists (see daemon/README.md). Otherwise it is skipped.
 * Needs a global WebSocket (Node 22+, the minimum Hasta supports).
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Engine, engineConfigFromPack, type TrackerFrame } from '@hasta/core';
import { holdFrames, movementFrames, PATHS, POSES, seededRandom } from '@hasta/core/testing';
import { parsePack } from '@hasta/pack';
import { AdapterRegistry, DaemonClient, DaemonError, type WebSocketLike } from '@hasta/adapter-sdk';
import { osInput } from '@hasta/adapter-os-input';
import { presenter } from '@hasta/adapter-presenter';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ORIGIN = 'http://127.0.0.1:5173';

function findPython(): string | null {
  if (process.env.HASTA_DAEMON_PYTHON) return process.env.HASTA_DAEMON_PYTHON;
  for (const p of ['daemon/.venv/bin/python', 'daemon/.venv/Scripts/python.exe']) {
    if (existsSync(ROOT + p)) return ROOT + p;
  }
  return null;
}

const python = findPython();
const canRun = python !== null && typeof globalThis.WebSocket === 'function';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });
}

/** A browser-like socket: Node's WebSocket sends no Origin unless asked. */
const createSocket = (url: string) =>
  new (WebSocket as unknown as new (url: string, init: unknown) => WebSocketLike)(url, {
    headers: { Origin: ORIGIN },
  });

describe.skipIf(!canRun)('Studio pipeline ↔ real daemon (dry run)', () => {
  let daemon: ChildProcessWithoutNullStreams;
  let output = '';
  let token = '';
  let url = '';

  beforeAll(async () => {
    const port = await freePort();
    url = `ws://127.0.0.1:${port}`;
    daemon = spawn(
      python!,
      ['-m', 'hasta_daemon', '--dry-run', '--no-hotkey', '--port', String(port)],
      { cwd: ROOT + 'daemon', env: { ...process.env, PYTHONUNBUFFERED: '1' } },
    );
    daemon.stdout.on('data', (d: Buffer) => (output += d.toString()));
    daemon.stderr.on('data', (d: Buffer) => (output += d.toString()));
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const match = /Pairing token:\s+([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3})/.exec(output);
      if (match && output.includes('Listening on')) {
        token = match[1]!;
        return;
      }
      if (daemon.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`The daemon did not start:\n${output}`);
  }, 20000);

  afterAll(() => {
    daemon?.kill();
  });

  /** Wait until the daemon has logged `text` (it logs from another process). */
  async function logged(text: string): Promise<void> {
    const deadline = Date.now() + 3000;
    while (!output.includes(text)) {
      if (Date.now() > deadline) throw new Error(`Never logged "${text}":\n${output}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  it('refuses a wrong token', async () => {
    const client = new DaemonClient({ url, createSocket });
    await expect(client.connect('AAAA-BBBB-CCCC-DDDD')).rejects.toMatchObject({
      code: 'unauthorized',
    });
    client.close();
  });

  it('runs the presenter pack: gestures become dry-run key presses', async () => {
    const result = parsePack(
      readFileSync(ROOT + 'packs/examples/one-hand-presenter.hasta', 'utf8'),
    );
    if (!result.ok) throw new Error('example pack is invalid');
    const pack = result.pack;

    const client = new DaemonClient({ url, createSocket });
    const welcome = await client.connect(token);
    expect(welcome.killed).toBe(true); // the daemon starts with actions stopped

    // While stopped, commands are refused.
    await expect(client.send({ kind: 'key_press', key: 'right' })).rejects.toMatchObject({
      code: 'killed',
    });
    await client.resume();

    // Not on the allow-list: refused by the daemon even if a client asks.
    await expect(
      client.send({ kind: 'key_combo', keys: ['ctrl', 'alt', 'delete'] } as never),
    ).rejects.toBeInstanceOf(DaemonError);

    // Drive the engine exactly as Studio's runtime does.
    const registry = new AdapterRegistry([osInput, presenter]);
    const engine = new Engine(engineConfigFromPack(pack));
    const random = seededRandom(7);
    const frames: TrackerFrame[] = [
      ...holdFrames({ pose: POSES.open, durationMs: 900, random }),
      ...movementFrames({ path: PATHS.swipeLeft, durationMs: 450, random, startTime: 1500 }),
      ...movementFrames({ path: PATHS.swipeRight, durationMs: 450, random, startTime: 3500 }),
    ];
    const sent: string[] = [];
    for (const frame of frames) {
      for (const event of engine.process(frame).events) {
        if (event.type !== 'fired' || !event.dispatch) continue;
        const binding = pack.bindings.find((b) => b.gestureId === event.gestureId);
        if (!binding) continue;
        for (const command of registry.commandsFor(binding)) {
          await client.send(command);
          sent.push(JSON.stringify(command));
        }
      }
    }
    expect(sent).toEqual([
      JSON.stringify({ kind: 'key_press', key: 'right' }),
      JSON.stringify({ kind: 'key_press', key: 'left' }),
    ]);
    await logged('[dry-run] key_press right');
    await logged('[dry-run] key_press left');

    // Kill switch: after a kill, nothing more gets through.
    await client.kill();
    await expect(client.send({ kind: 'key_press', key: 'right' })).rejects.toMatchObject({
      code: 'killed',
    });
    client.close();
  });

  it('treats a dropped connection as a kill', async () => {
    const client = new DaemonClient({ url, createSocket });
    await client.connect(token);
    await client.resume();
    client.close();
    await logged('reason: disconnect');

    const again = new DaemonClient({ url, createSocket });
    const welcome = await again.connect(token);
    expect(welcome.killed).toBe(true);
    again.close();
  });
});
