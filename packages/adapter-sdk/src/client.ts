/**
 * DaemonClient: talks to the Hasta daemon over ws://127.0.0.1 (docs/protocol.md).
 *
 * Usage:
 *   const client = new DaemonClient();
 *   await client.connect('K7QF-2MXD-9PZA-HT3W');   // pairing token from the daemon terminal
 *   await client.resume();                          // the daemon starts with actions stopped
 *   await client.send({ kind: 'key_press', key: 'right' });
 *
 * The token is kept in memory only, for the lifetime of this object.
 */
import type { DaemonCommand } from './commands';

export const DEFAULT_DAEMON_URL = 'ws://127.0.0.1:47615';
export const PROTOCOL_VERSION = 1;

export type KillReason = 'startup' | 'hotkey' | 'client' | 'disconnect';

export interface Welcome {
  daemon: string;
  platform: 'windows' | 'macos' | 'linux' | string;
  commands: string[];
  killed: boolean;
  reason: KillReason | null;
}

export interface DaemonStatus {
  killed: boolean;
  reason: KillReason | null;
}

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';

/** An error from the daemon (protocol error code) or from the connection. */
export class DaemonError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DaemonError';
  }
}

/** Friendly explanations for error codes, for showing in Studio. */
export const ERROR_HELP: Record<string, string> = {
  unauthorized: 'The pairing token was not accepted. Copy it again from the daemon window.',
  locked_out: 'Too many wrong tokens. Wait a minute, then paste the token again.',
  unsupported_version: 'Studio and the daemon are different versions. Update both.',
  bad_message: 'The daemon could not read a message from Studio.',
  action_not_allowed: 'The daemon refused this action because it is not on its allow-list.',
  killed: 'Actions are stopped (kill switch). Press Resume to allow them again.',
  rate_limited: 'Too many actions at once; some were skipped.',
  sink_error: 'The operating system refused the input.',
  unreachable: 'Could not reach the daemon. Is it running? Start it with: hasta-daemon',
  closed: 'The connection to the daemon closed.',
  timeout: 'The daemon did not answer in time.',
};

/** The parts of the browser WebSocket we use, so tests can pass a fake. */
export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface DaemonClientOptions {
  url?: string;
  clientName?: string;
  /** How to open a socket; defaults to the global WebSocket. */
  createSocket?: (url: string) => WebSocketLike;
  /** How long to wait for any reply (ms). */
  timeoutMs?: number;
}

type Listener<T> = (value: T) => void;

interface Pending {
  resolve: () => void;
  reject: (e: DaemonError) => void;
  timer: ReturnType<typeof setTimeout>;
}

const OPEN = 1;

export class DaemonClient {
  private socket: WebSocketLike | null = null;
  private nextId = 1;
  private readonly pending = new Map<string, Pending>();
  private statusWaiters: Array<(s: DaemonStatus) => void> = [];
  private readonly listeners = {
    state: new Set<Listener<ConnectionState>>(),
    status: new Set<Listener<DaemonStatus>>(),
  };
  private stateValue: ConnectionState = 'disconnected';
  private statusValue: DaemonStatus = { killed: true, reason: 'startup' };
  private welcomeValue: Welcome | null = null;
  private readonly url: string;
  private readonly clientName: string;
  private readonly createSocket: (url: string) => WebSocketLike;
  private readonly timeoutMs: number;

  constructor(options: DaemonClientOptions = {}) {
    this.url = options.url ?? DEFAULT_DAEMON_URL;
    this.clientName = options.clientName ?? 'hasta-studio/0.1.0';
    this.createSocket =
      options.createSocket ?? ((url) => new WebSocket(url) as unknown as WebSocketLike);
    this.timeoutMs = options.timeoutMs ?? 3000;
  }

  get state(): ConnectionState {
    return this.stateValue;
  }

  get status(): DaemonStatus {
    return this.statusValue;
  }

  get welcome(): Welcome | null {
    return this.welcomeValue;
  }

  on(event: 'state', listener: Listener<ConnectionState>): () => void;
  on(event: 'status', listener: Listener<DaemonStatus>): () => void;
  on(event: 'state' | 'status', listener: Listener<never>): () => void {
    const set = this.listeners[event] as Set<Listener<never>>;
    set.add(listener);
    return () => set.delete(listener);
  }

  /** Open the connection and pair with the token. Resolves with the daemon's welcome. */
  connect(token: string): Promise<Welcome> {
    this.close();
    this.setState('connecting');
    return new Promise<Welcome>((resolve, reject) => {
      let settled = false;
      const fail = (error: DaemonError) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.close();
        reject(error);
      };
      const timer = setTimeout(
        () => fail(new DaemonError('timeout', ERROR_HELP.timeout!)),
        this.timeoutMs,
      );
      let socket: WebSocketLike;
      try {
        socket = this.createSocket(this.url);
      } catch {
        fail(new DaemonError('unreachable', ERROR_HELP.unreachable!));
        return;
      }
      this.socket = socket;
      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            type: 'hello',
            v: PROTOCOL_VERSION,
            token: token.trim(),
            client: this.clientName,
          }),
        );
      };
      socket.onerror = () => fail(new DaemonError('unreachable', ERROR_HELP.unreachable!));
      socket.onclose = (ev) => {
        if (!settled) {
          const code =
            ev.code === 4401 ? 'unauthorized' : ev.code === 4429 ? 'locked_out' : 'unreachable';
          fail(new DaemonError(code, ERROR_HELP[code]!));
          return;
        }
        this.handleClose();
      };
      socket.onmessage = (ev) => {
        const msg = parse(ev.data);
        if (!msg) return;
        if (!settled) {
          if (msg.type === 'welcome') {
            settled = true;
            clearTimeout(timer);
            this.welcomeValue = {
              daemon: String(msg.daemon ?? ''),
              platform: String(msg.platform ?? ''),
              commands: Array.isArray(msg.commands) ? (msg.commands as string[]) : [],
              killed: Boolean(msg.killed),
              reason: (msg.reason ?? null) as KillReason | null,
            };
            this.setStatus({ killed: this.welcomeValue.killed, reason: this.welcomeValue.reason });
            this.setState('connected');
            resolve(this.welcomeValue);
          } else if (msg.type === 'error') {
            const code = String(msg.code ?? 'closed');
            fail(new DaemonError(code, ERROR_HELP[code] ?? String(msg.message ?? code)));
          }
          return;
        }
        this.handleMessage(msg);
      };
    });
  }

  /** Run one command. Resolves on `ack`, rejects with DaemonError otherwise. */
  send(command: DaemonCommand): Promise<void> {
    const id = `c-${this.nextId++}`;
    return new Promise<void>((resolve, reject) => {
      if (!this.socket || this.stateValue !== 'connected' || this.socket.readyState !== OPEN) {
        reject(new DaemonError('closed', ERROR_HELP.closed!));
        return;
      }
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new DaemonError('timeout', ERROR_HELP.timeout!));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ type: 'command', id, command }));
    });
  }

  /** Stop all actions in the daemon. Safe to call when disconnected (does nothing then). */
  kill(): Promise<DaemonStatus> {
    return this.control('kill');
  }

  /** Allow actions again after a kill. */
  resume(): Promise<DaemonStatus> {
    return this.control('resume');
  }

  requestStatus(): Promise<DaemonStatus> {
    return this.control('status');
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.onmessage = null;
      socket.onerror = null;
      try {
        socket.close(1000, 'bye');
      } catch {
        // already closed
      }
    }
    this.failPending('closed');
    this.welcomeValue = null;
    this.setState('disconnected');
  }

  // ---------------------------------------------------------------------------

  private control(type: 'kill' | 'resume' | 'status'): Promise<DaemonStatus> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.stateValue !== 'connected') {
        reject(new DaemonError('closed', ERROR_HELP.closed!));
        return;
      }
      const timer = setTimeout(
        () => reject(new DaemonError('timeout', ERROR_HELP.timeout!)),
        this.timeoutMs,
      );
      this.statusWaiters.push((s) => {
        clearTimeout(timer);
        resolve(s);
      });
      this.socket.send(JSON.stringify({ type }));
    });
  }

  private handleMessage(msg: Record<string, unknown>): void {
    if (msg.type === 'ack') {
      const p = this.pending.get(String(msg.id));
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(String(msg.id));
        p.resolve();
      }
    } else if (msg.type === 'error') {
      const code = String(msg.code ?? 'bad_message');
      const error = new DaemonError(code, String(msg.message ?? ERROR_HELP[code] ?? code));
      const p = msg.id !== undefined ? this.pending.get(String(msg.id)) : undefined;
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(String(msg.id));
        p.reject(error);
      }
    } else if (msg.type === 'status') {
      const status = {
        killed: Boolean(msg.killed),
        reason: (msg.reason ?? null) as KillReason | null,
      };
      this.setStatus(status);
      const waiter = this.statusWaiters.shift();
      waiter?.(status);
    }
  }

  private handleClose(): void {
    this.socket = null;
    this.failPending('closed');
    // From the daemon's point of view a dropped connection is a kill (reason "disconnect").
    this.setStatus({ killed: true, reason: 'disconnect' });
    this.setState('disconnected');
  }

  private failPending(code: string): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new DaemonError(code, ERROR_HELP[code] ?? code));
      this.pending.delete(id);
    }
    this.statusWaiters = [];
  }

  private setState(state: ConnectionState): void {
    if (state === this.stateValue) return;
    this.stateValue = state;
    for (const l of this.listeners.state) l(state);
  }

  private setStatus(status: DaemonStatus): void {
    this.statusValue = status;
    for (const l of this.listeners.status) l(status);
  }
}

function parse(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string') return null;
  try {
    const value: unknown = JSON.parse(data);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Read `#pair=TOKEN` from a URL hash (the one-step pairing link the daemon prints). */
export function parsePairingHash(hash: string): string | null {
  const match = /(?:^#|&)pair=([A-Za-z0-9-]{8,40})(?:&|$)/.exec(hash);
  return match ? match[1]!.toUpperCase() : null;
}

/** Show only the last group of a token: "••••-••••-••••-HT3W". */
export function maskToken(token: string): string {
  const groups = token.trim().toUpperCase().split('-');
  return groups.map((g, i) => (i === groups.length - 1 ? g : '••••')).join('-');
}
