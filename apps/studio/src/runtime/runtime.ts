/**
 * The Studio runtime: camera → tracker → engine → adapters → daemon.
 *
 * This is plain TypeScript (no React), so it is easy to follow and to test. React
 * components read a snapshot of its state through `useSnapshot()` (state/studio-context.tsx),
 * refreshed about 10 times a second rather than on every camera frame.
 *
 * Privacy: only landmark numbers reach this file. The tracker owns the camera frames
 * and never hands them out (packages/tracker).
 */
import {
  Engine,
  engineConfigFromPack,
  type Decision,
  type DynamicReport,
  type EngineEvent,
  type Hand,
  type Score,
} from '@hasta/core';
import type { Pack } from '@hasta/pack';
import {
  AdapterError,
  AdapterRegistry,
  DaemonClient,
  DaemonError,
  type DaemonStatus,
  type ConnectionState,
  type Welcome,
} from '@hasta/adapter-sdk';
import { osInput } from '@hasta/adapter-os-input';
import { presenter } from '@hasta/adapter-presenter';
import {
  createTracker,
  openCamera,
  CameraError,
  type CameraFacing,
  type CameraHandle,
  type Tracker,
  type TrackerResult,
} from '@hasta/tracker';
import { t } from '../i18n';

export type CameraState = 'off' | 'starting' | 'on' | 'error';

export interface LogEntry {
  id: number;
  at: number;
  kind: 'fired' | 'sent' | 'armed' | 'disarmed' | 'error' | 'info';
  text: string;
}

export interface FiredInfo {
  gestureId: string;
  label: string;
  confidence: number;
  at: number;
  dispatch: boolean;
  blockedBy: string | null;
}

export interface Snapshot {
  camera: CameraState;
  cameraError: string | null;
  /** Which way the running (or last) camera faces. The preview is mirrored only for 'user'. */
  cameraFacing: CameraFacing;
  fps: number;
  inferenceMs: number;
  trackerMode: 'worker' | 'main' | null;
  hand: Hand | null;
  moving: boolean;
  staticDecision: Decision | null;
  staticScores: Score[];
  lastDynamic: DynamicReport | null;
  lastFired: FiredInfo | null;
  armed: boolean;
  /** Studio's own kill switch (Esc). */
  killed: boolean;
  daemonState: ConnectionState;
  daemonStatus: DaemonStatus;
  welcome: Welcome | null;
  /** Masked token of the current pairing, if any. */
  pairedToken: string | null;
  log: LogEntry[];
}

export type FrameListener = (result: TrackerResult) => void;
export type EventListener = (event: EngineEvent) => void;

const MAX_LOG = 60;
const SNAPSHOT_INTERVAL_MS = 100;

export class Runtime {
  readonly registry = new AdapterRegistry([osInput, presenter]);
  private engine: Engine;
  private pack: Pack;
  private tracker: Tracker | null = null;
  private trackerPromise: Promise<Tracker> | null = null;
  private camera: CameraHandle | null = null;
  private client: DaemonClient;
  private frameListeners = new Set<FrameListener>();
  private eventListeners = new Set<EventListener>();
  private snapshotListeners = new Set<() => void>();
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setInterval> | null = null;
  private logId = 0;
  private state: Snapshot;
  /** When false (recording, or testing without actions), nothing is sent to the daemon. */
  private dispatchEnabled = true;

  constructor(pack: Pack, client = new DaemonClient()) {
    this.pack = pack;
    this.engine = new Engine(engineConfigFromPack(pack));
    this.client = client;
    this.state = {
      camera: 'off',
      cameraError: null,
      cameraFacing: 'user',
      fps: 0,
      inferenceMs: 0,
      trackerMode: null,
      hand: null,
      moving: false,
      staticDecision: null,
      staticScores: [],
      lastDynamic: null,
      lastFired: null,
      armed: false,
      killed: false,
      daemonState: 'disconnected',
      daemonStatus: { killed: true, reason: 'startup' },
      welcome: null,
      pairedToken: null,
      log: [],
    };
    client.on('state', (daemonState) => this.update({ daemonState, welcome: client.welcome }));
    client.on('status', (daemonStatus) => this.update({ daemonStatus }));
  }

  /**
   * Start background work (the idle timer). Call once mounted; `dispose()` undoes it.
   * Safe to call again after dispose (React StrictMode mounts effects twice in dev).
   */
  start(): void {
    // The idle timeout must work even when no camera frames arrive.
    this.idleTimer ??= setInterval(
      () => this.handleEvents(this.engine.tick(performance.now())),
      500,
    );
  }

  // ---------------------------------------------------------------------------
  // Snapshot store (for React's useSyncExternalStore)

  getSnapshot = (): Snapshot => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  };

  private update(partial: Partial<Snapshot>, immediate = true): void {
    this.state = { ...this.state, ...partial };
    if (immediate) this.emitSnapshot();
    else this.scheduleSnapshot();
  }

  private scheduleSnapshot(): void {
    if (this.snapshotTimer !== null) return;
    this.snapshotTimer = setTimeout(() => {
      this.snapshotTimer = null;
      this.emitSnapshot();
    }, SNAPSHOT_INTERVAL_MS);
  }

  private emitSnapshot(): void {
    for (const l of this.snapshotListeners) l();
  }

  // ---------------------------------------------------------------------------
  // Pack and settings

  setPack(pack: Pack): void {
    this.pack = pack;
    this.engine.configure(engineConfigFromPack(pack));
    this.update({ armed: this.engine.armed });
  }

  getPack(): Pack {
    return this.pack;
  }

  setDispatchEnabled(enabled: boolean): void {
    this.dispatchEnabled = enabled;
  }

  setArmed(armed: boolean): void {
    this.handleEvents(this.engine.setArmed(armed, performance.now()));
  }

  // ---------------------------------------------------------------------------
  // Camera and tracking

  /** Load the tracker early (it downloads nothing from the internet, only local files). */
  preloadTracker(): Promise<Tracker> {
    this.trackerPromise ??= createTracker({
      modelUrl: new URL('models/hand_landmarker.task', document.baseURI).href,
      wasmBaseUrl: new URL('wasm', document.baseURI).href,
    });
    return this.trackerPromise;
  }

  /**
   * Start a camera: a specific `deviceId` from the picker, or else the front ('user') or
   * back ('environment') camera. The tracker is told which way the camera faces, so
   * landmarks keep the selfie convention of RFC 0001 §8.1 with either camera.
   */
  async startCamera(
    video: HTMLVideoElement,
    options: { deviceId?: string; facing?: CameraFacing } = {},
  ): Promise<void> {
    this.stopCamera();
    this.update({ camera: 'starting', cameraError: null });
    try {
      const [tracker, camera] = await Promise.all([
        this.preloadTracker(),
        openCamera(video, {
          ...(options.deviceId ? { deviceId: options.deviceId } : {}),
          facingMode: options.facing ?? 'user',
        }),
      ]);
      this.tracker = tracker;
      this.camera = camera;
      tracker.start(video, (result) => this.handleFrame(result), { facing: camera.facing });
      this.update({ camera: 'on', trackerMode: tracker.mode, cameraFacing: camera.facing });
    } catch (error) {
      this.trackerPromise = null;
      this.camera?.stop();
      this.camera = null;
      const message =
        error instanceof CameraError
          ? error.message
          : /model|fetch|404|wasm/i.test(String(error))
            ? t('camera.missingModel')
            : error instanceof Error
              ? error.message
              : // A failed script or worker load rejects with a bare Event ("[object Event]"):
                // most often the tracker files could not be loaded (offline before first use).
                t('camera.trackerLoadFailed');
      this.update({ camera: 'error', cameraError: message });
    }
  }

  stopCamera(): void {
    this.tracker?.stop();
    this.camera?.stop();
    this.camera = null;
    if (this.state.camera !== 'off') {
      this.update({ camera: 'off', hand: null, staticDecision: null, fps: 0 });
    }
  }

  /** Called for every tracked frame (landmarks only). */
  onFrame(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  /** Called for every engine event (fired, armed, disarmed). */
  onEvent(listener: EventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /** Feed a frame (public so tests can drive the runtime without a camera). */
  handleFrame(result: TrackerResult): void {
    for (const l of this.frameListeners) l(result);
    const out = this.engine.process(result);
    this.update(
      {
        fps: result.stats.fps,
        inferenceMs: result.stats.inferenceMs,
        hand: out.hand,
        moving: out.moving,
        staticDecision: out.static,
        staticScores: out.staticScores,
        lastDynamic: out.dynamic ?? this.state.lastDynamic,
        armed: out.armed,
      },
      false,
    );
    this.handleEvents(out.events);
  }

  // ---------------------------------------------------------------------------
  // Events → actions

  private label(gestureId: string): string {
    return this.pack.gestures.find((g) => g.id === gestureId)?.label ?? gestureId;
  }

  private handleEvents(events: EngineEvent[]): void {
    for (const event of events) {
      for (const l of this.eventListeners) l(event);
      if (event.type === 'armed') {
        this.log('armed', t('log.armed'));
        this.update({ armed: true });
      } else if (event.type === 'disarmed') {
        this.log('disarmed', t(`log.disarmed.${event.reason}`));
        this.update({ armed: false });
      } else {
        const label = this.label(event.gestureId);
        this.update({
          lastFired: {
            gestureId: event.gestureId,
            label,
            confidence: event.confidence,
            at: event.at,
            dispatch: event.dispatch,
            blockedBy: event.blockedBy,
          },
        });
        this.log(
          'fired',
          t('log.fired', { label, confidence: Math.round(event.confidence * 100) }),
        );
        if (event.dispatch && this.dispatchEnabled && !this.state.killed) {
          void this.dispatch(event.gestureId, label);
        }
      }
    }
  }

  private async dispatch(gestureId: string, label: string): Promise<void> {
    const binding = this.pack.bindings.find((b) => b.gestureId === gestureId && b.enabled);
    if (!binding) return;
    try {
      const commands = this.registry.commandsFor(binding);
      const action =
        this.registry.action(binding.adapterId, binding.action)?.label ?? binding.action;
      if (this.client.state !== 'connected') {
        this.log('info', t('log.notSent', { label, action }));
        return;
      }
      for (const command of commands) await this.client.send(command);
      this.log('sent', t('log.sent', { label, action }));
    } catch (error) {
      const message =
        error instanceof AdapterError || error instanceof DaemonError
          ? error.message
          : String(error);
      this.log('error', t('log.error', { label, message }));
    }
  }

  // ---------------------------------------------------------------------------
  // Kill switch

  /** Stop all actions immediately: in Studio and in the daemon. */
  kill(): void {
    this.handleEvents(this.engine.kill(performance.now()));
    this.update({ killed: true });
    if (this.client.state === 'connected') void this.client.kill().catch(() => undefined);
  }

  /** Allow actions again (Studio and daemon). Hasta stays disarmed until armed again. */
  async resume(): Promise<void> {
    this.engine.resume();
    this.update({ killed: false });
    if (this.client.state === 'connected') {
      try {
        await this.client.resume();
      } catch (error) {
        this.log('error', String(error instanceof Error ? error.message : error));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Daemon

  async connectDaemon(token: string, url?: string): Promise<void> {
    if (url) this.client = this.rebuildClient(url);
    const welcome = await this.client.connect(token);
    const masked = token.trim().toUpperCase().split('-');
    this.update({
      welcome,
      pairedToken: masked.map((g, i) => (i === masked.length - 1 ? g : '••••')).join('-'),
    });
    // Pairing is a deliberate act by the user, so it also resumes the daemon from its
    // start-up stop, unless Studio itself is stopped.
    if (!this.state.killed && welcome.killed && welcome.reason === 'startup') {
      await this.client.resume();
    }
  }

  disconnectDaemon(): void {
    this.client.close();
    this.update({ pairedToken: null, welcome: null });
  }

  /** Resume the daemon only (after a hotkey or disconnect stop). */
  async resumeDaemon(): Promise<void> {
    await this.client.resume();
  }

  private rebuildClient(url: string): DaemonClient {
    this.client.close();
    const client = new DaemonClient({ url });
    client.on('state', (daemonState) => this.update({ daemonState, welcome: client.welcome }));
    client.on('status', (daemonStatus) => this.update({ daemonStatus }));
    return client;
  }

  // ---------------------------------------------------------------------------

  log(kind: LogEntry['kind'], text: string): void {
    const entry: LogEntry = { id: ++this.logId, at: Date.now(), kind, text };
    this.update({ log: [entry, ...this.state.log].slice(0, MAX_LOG) }, false);
  }

  dispose(): void {
    this.stopCamera();
    // Dispose the tracker even if it is still loading, and forget it so a later
    // start() loads a fresh one instead of reusing a disposed one.
    const pending = this.trackerPromise;
    this.trackerPromise = null;
    this.tracker = null;
    void pending?.then((tracker) => tracker.dispose()).catch(() => undefined);
    this.client.close();
    if (this.idleTimer !== null) clearInterval(this.idleTimer);
    this.idleTimer = null;
    if (this.snapshotTimer !== null) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = null;
  }
}
