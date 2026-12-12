import { describe, expect, it, vi } from 'vitest';
import {
  AdapterError,
  AdapterRegistry,
  checkCommand,
  DaemonClient,
  defineAdapter,
  keyLabel,
  maskToken,
  parsePairingHash,
  resolveParams,
  type WebSocketLike,
} from './index';

class FakeSocket implements WebSocketLike {
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: WebSocketLike['onopen'] = null;
  onmessage: WebSocketLike['onmessage'] = null;
  onclose: WebSocketLike['onclose'] = null;
  onerror: WebSocketLike['onerror'] = null;
  constructor(private readonly respond: (msg: Record<string, unknown>, s: FakeSocket) => void) {
    queueMicrotask(() => {
      this.readyState = 1;
      this.onopen?.({});
    });
  }
  send(data: string) {
    const msg = JSON.parse(data) as Record<string, unknown>;
    this.sent.push(msg);
    queueMicrotask(() => this.respond(msg, this));
  }
  reply(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  close() {
    this.readyState = 3;
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code, reason: '' });
  }
}

const GOOD = 'K7QF-2MXD-9PZA-HT3W';

function fakeDaemon(): { client: DaemonClient; socket: () => FakeSocket } {
  let last: FakeSocket | null = null;
  let killed = true;
  const client = new DaemonClient({
    timeoutMs: 200,
    createSocket: () => {
      last = new FakeSocket((msg, s) => {
        if (msg.type === 'hello') {
          if (msg.token === GOOD) {
            s.reply({
              type: 'welcome',
              v: 1,
              daemon: 'hasta-daemon/0.1.0',
              platform: 'windows',
              commands: ['key_press'],
              killed,
              reason: 'startup',
            });
          } else {
            s.reply({ type: 'error', code: 'unauthorized', message: 'bad token' });
            s.drop(4401);
          }
        } else if (msg.type === 'resume') {
          killed = false;
          s.reply({ type: 'status', killed: false, reason: null });
        } else if (msg.type === 'kill') {
          killed = true;
          s.reply({ type: 'status', killed: true, reason: 'client' });
        } else if (msg.type === 'command') {
          s.reply(
            killed
              ? { type: 'error', id: msg.id, code: 'killed', message: 'Killed' }
              : { type: 'ack', id: msg.id },
          );
        }
      });
      return last;
    },
  });
  return { client, socket: () => last! };
}

describe('DaemonClient', () => {
  it('pairs, resumes and sends a command', async () => {
    const { client, socket } = fakeDaemon();
    const welcome = await client.connect(` ${GOOD} `);
    expect(welcome).toMatchObject({ platform: 'windows', killed: true, reason: 'startup' });
    expect(client.state).toBe('connected');
    expect(socket().sent[0]).toEqual({
      type: 'hello',
      v: 1,
      token: GOOD,
      client: 'hasta-studio/0.1.0',
    });
    await expect(client.send({ kind: 'key_press', key: 'right' })).rejects.toMatchObject({
      code: 'killed',
    });
    expect(await client.resume()).toEqual({ killed: false, reason: null });
    await expect(client.send({ kind: 'key_press', key: 'right' })).resolves.toBeUndefined();
  });

  it('rejects a wrong token with a friendly message', async () => {
    const { client } = fakeDaemon();
    await expect(client.connect('WRONG-TOKEN')).rejects.toMatchObject({ code: 'unauthorized' });
    expect(client.state).toBe('disconnected');
  });

  it('reports pushed status changes (hotkey) to listeners', async () => {
    const { client, socket } = fakeDaemon();
    await client.connect(GOOD);
    const seen = vi.fn();
    client.on('status', seen);
    socket().reply({ type: 'status', killed: true, reason: 'hotkey' });
    expect(seen).toHaveBeenCalledWith({ killed: true, reason: 'hotkey' });
    expect(client.status.reason).toBe('hotkey');
  });

  it('treats a dropped connection as killed and fails pending commands', async () => {
    const { client, socket } = fakeDaemon();
    await client.connect(GOOD);
    await client.resume();
    const states: string[] = [];
    client.on('state', (s) => states.push(s));
    socket().drop();
    expect(client.status).toEqual({ killed: true, reason: 'disconnect' });
    expect(states).toEqual(['disconnected']);
    await expect(client.send({ kind: 'key_press', key: 'a' })).rejects.toMatchObject({
      code: 'closed',
    });
  });

  it('times out when the daemon never answers', async () => {
    const client = new DaemonClient({
      timeoutMs: 50,
      createSocket: () => new FakeSocket(() => undefined),
    });
    await expect(client.connect(GOOD)).rejects.toMatchObject({ code: 'timeout' });
  });
});

describe('commands', () => {
  it('accepts allow-listed commands', () => {
    expect(checkCommand({ kind: 'key_press', key: 'page_down' })).toBeNull();
    expect(checkCommand({ kind: 'key_combo', keys: ['ctrl', 'shift', 'p'] })).toBeNull();
    expect(checkCommand({ kind: 'mouse_click', button: 'left', count: 2 })).toBeNull();
    expect(checkCommand({ kind: 'scroll', dx: 0, dy: -3 })).toBeNull();
  });

  it('refuses what the daemon would refuse', () => {
    expect(checkCommand({ kind: 'key_press', key: 'rm -rf' })).toMatch(/not a key/);
    expect(checkCommand({ kind: 'key_combo', keys: ['p', 'ctrl'] })).toMatch(/modifier keys/);
    expect(checkCommand({ kind: 'key_combo', keys: ['cmd', 'r'] })).toMatch(/blocked/);
    expect(checkCommand({ kind: 'key_combo', keys: ['shift', 'ctrl', 'f12'] })).toMatch(/blocked/);
    expect(checkCommand({ kind: 'scroll', dx: 0, dy: 0 })).toMatch(/direction/);
    expect(checkCommand({ kind: 'scroll', dx: 0, dy: 21 })).toMatch(/-20 to 20/);
    expect(checkCommand({ kind: 'type_text', text: 'hi' } as never)).toMatch(/Unknown/);
  });

  it('labels keys for people', () => {
    expect(keyLabel('page_up')).toBe('Page Up');
    expect(keyLabel('f5')).toBe('F5');
    expect(keyLabel('cmd')).toBe('Win/Cmd');
  });
});

describe('adapters', () => {
  const demo = defineAdapter({
    id: 'demo',
    name: 'Demo',
    description: 'Test adapter',
    version: '1.0.0',
    actions: [
      {
        id: 'press',
        label: 'Press',
        description: '',
        params: [{ name: 'key', label: 'Key', type: 'key', default: 'space' }],
      },
      { id: 'bad', label: 'Bad', description: '', params: [] },
    ],
    toCommands(actionId, params) {
      if (actionId === 'bad') return [{ kind: 'key_combo', keys: ['cmd', 'r'] }];
      return [{ kind: 'key_press', key: params.key as string }];
    },
  });
  const registry = new AdapterRegistry([demo]);

  it('fills defaults', () => {
    expect(registry.commandsFor({ adapterId: 'demo', action: 'press', params: {} })).toEqual([
      { kind: 'key_press', key: 'space' },
    ]);
  });

  it('explains bad params, unknown adapters and unsafe output', () => {
    expect(() => resolveParams(demo.actions[0]!, { key: 'nope' })).toThrow(/not a key/);
    expect(() => registry.commandsFor({ adapterId: 'spotify', action: 'x', params: {} })).toThrow(
      /not installed/,
    );
    expect(() => registry.commandsFor({ adapterId: 'demo', action: 'bad', params: {} })).toThrow(
      AdapterError,
    );
  });

  it('checks the number of keys in a combo param', () => {
    const combo = {
      id: 'combo',
      label: 'Combo',
      description: '',
      params: [{ name: 'keys', label: 'Keys', type: 'keys' as const, default: ['ctrl', 'c'] }],
    };
    expect(resolveParams(combo, {})).toEqual({ keys: ['ctrl', 'c'] });
    expect(() => resolveParams(combo, { keys: ['c'] })).toThrow(/2 to 4/);
    expect(() => resolveParams(combo, { keys: ['ctrl', 'alt', 'shift', 'cmd', 'c'] })).toThrow(
      /2 to 4/,
    );
  });

  it('validates definitions', () => {
    expect(() => defineAdapter({ ...demo, id: 'Bad Id' })).toThrow(/slug/);
    expect(() => registry.register(demo)).toThrow(/already registered/);
  });
});

describe('pairing helpers', () => {
  it('reads the pairing link', () => {
    expect(parsePairingHash('#pair=k7qf-2mxd-9pza-ht3w')).toBe(GOOD);
    expect(parsePairingHash('#other=1')).toBeNull();
  });

  it('masks tokens', () => {
    expect(maskToken(GOOD)).toBe('••••-••••-••••-HT3W');
  });
});
