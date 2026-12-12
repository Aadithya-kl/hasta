/**
 * The Engine: turns a stream of tracker frames into gesture events.
 *
 * Per frame it:
 *   1. picks the most confident hand and smooths its landmarks (1€ filter),
 *   2. scores static gestures (only while the hand is still),
 *   3. feeds the motion segmenter and scores dynamic gestures when a movement ends,
 *   4. applies hold time, cooldown, "release to re-arm", activation and the kill switch.
 *
 * It never touches the DOM, the camera or the network, and time always comes from the
 * frames (or tick(now)), so every behaviour can be tested with plain numbers.
 */
import {
  DynamicRecogniser,
  minExtentFor,
  MotionSegmenter,
  pathExtent,
  samplesToFrames,
  type MotionFrame,
} from './dynamic';
import { LM, type Hand, type HandObservation, type HandRule, type TrackerFrame } from './landmarks';
import { normaliseShape, palmSize } from './normalise';
import { LandmarkSmoother } from './one-euro';
import {
  decide,
  scoreStatic,
  type Decision,
  type Score,
  type StaticModel,
} from './static-recogniser';

export interface EngineGesture {
  id: string;
  kind: 'static' | 'dynamic';
  handedness: HandRule;
  threshold: number;
  cooldownMs: number;
  holdMs: number;
  repeat: boolean;
  /** Static: normalised shapes. */
  staticTemplates?: ReadonlyArray<ArrayLike<number>>;
  /** Dynamic: recorded movements. */
  dynamicTemplates?: ReadonlyArray<readonly MotionFrame[]>;
}

export interface ActivationConfig {
  mode: 'always' | 'armed';
  armGestureId: string | null;
  disarmGestureId: string | null;
  idleTimeoutMs: number;
}

export interface EngineConfig {
  gestures: readonly EngineGesture[];
  mirror: boolean;
  /** Multiplier for the minimum movement size of dynamic gestures. */
  gestureSize: number;
  activation: ActivationConfig;
  /** Smooth landmarks with the 1€ filter (default true). */
  smoothing?: boolean;
}

export type BlockReason = 'killed' | 'not-armed' | 'control';

export type EngineEvent =
  | {
      type: 'fired';
      gestureId: string;
      kind: 'static' | 'dynamic';
      confidence: number;
      at: number;
      /** True when the bound action should run. */
      dispatch: boolean;
      /** Why it should not run, when dispatch is false. */
      blockedBy: BlockReason | null;
    }
  | { type: 'armed'; at: number; by: string }
  | { type: 'disarmed'; at: number; reason: 'gesture' | 'idle' | 'kill' };

export interface DynamicReport {
  at: number;
  /** Size of the movement in palm units. */
  extent: number;
  /** False when the movement was smaller than the gesture-size setting allows. */
  bigEnough: boolean;
  scores: Score[];
  decision: Decision | null;
}

export interface EngineFrameResult {
  events: EngineEvent[];
  /** The hand used for recognition, or null if none. */
  hand: Hand | null;
  /** Static scoring for this frame (null while moving or without a hand). */
  static: Decision | null;
  /** Every static gesture's score this frame, best first (empty while moving). */
  staticScores: Score[];
  /** Set on the frame where a movement finished. */
  dynamic: DynamicReport | null;
  moving: boolean;
  armed: boolean;
  killed: boolean;
}

/** A static candidate may flicker out for this long without being lost. */
export const GRACE_MS = 150;
/** The hand must leave a shape for this long before it counts as "released". */
export const RELEASE_MS = 200;
/** A static shape must be seen in at least this many frames before it fires. */
export const MIN_STATIC_FRAMES = 3;
/** Static gestures only count while the wrist moves slower than this (palm units/s). */
export const STILL_SPEED = 2.0;
/** After a dynamic gesture fires, ignore movements for this long (the hand comes back). */
export const DYNAMIC_SETTLE_MS = 450;
/** After the hand disappears for this long, forget smoothing and motion state. */
export const HAND_LOST_MS = 250;

interface StaticState {
  candidate: string | null;
  since: number;
  frames: number;
  lastSeen: Map<string, number>;
  latched: Set<string>;
}

export class Engine {
  private config!: EngineConfig;
  private byId = new Map<string, EngineGesture>();
  private staticModels: StaticModel[] = [];
  private dynamic = new DynamicRecogniser([]);
  private readonly smoother = new LandmarkSmoother();
  private readonly segmenter = new MotionSegmenter();
  private segmentHand: Hand | null = null;
  private stat: StaticState = Engine.freshStatic();
  private lastFired = new Map<string, number>();
  private dynamicQuietUntil = -Infinity;
  private lastHandAt = -Infinity;
  private armedState = false;
  private lastActivity = 0;
  private killedState = false;

  constructor(config: EngineConfig) {
    this.configure(config);
  }

  private static freshStatic(): StaticState {
    return { candidate: null, since: 0, frames: 0, lastSeen: new Map(), latched: new Set() };
  }

  /** Replace gestures and settings. Arming and kill state are kept; candidates reset. */
  configure(config: EngineConfig): void {
    this.config = config;
    this.byId = new Map(config.gestures.map((g) => [g.id, g]));
    this.staticModels = config.gestures
      .filter((g) => g.kind === 'static')
      .map((g) => ({ id: g.id, handedness: g.handedness, templates: g.staticTemplates ?? [] }));
    this.dynamic = new DynamicRecogniser(
      config.gestures
        .filter((g) => g.kind === 'dynamic')
        .map((g) => ({ id: g.id, handedness: g.handedness, templates: g.dynamicTemplates ?? [] })),
    );
    this.stat = Engine.freshStatic();
    if (config.activation.mode === 'always') this.armedState = false;
  }

  get armed(): boolean {
    return this.armedState;
  }

  get killed(): boolean {
    return this.killedState;
  }

  /** Stop all actions now. Disarms. Stays killed until resume(). */
  kill(now: number): EngineEvent[] {
    this.killedState = true;
    return this.disarm(now, 'kill');
  }

  /** Allow actions again (the user still has to arm, in armed mode). */
  resume(): void {
    this.killedState = false;
  }

  /** Arm or disarm from the UI (for people who cannot or do not want to use the arm gesture). */
  setArmed(armed: boolean, now: number): EngineEvent[] {
    if (armed && !this.armedState && !this.killedState && this.config.activation.mode === 'armed') {
      this.armedState = true;
      this.lastActivity = now;
      return [{ type: 'armed', at: now, by: 'ui' }];
    }
    if (!armed) return this.disarm(now, 'gesture');
    return [];
  }

  /** Advance time without a frame (checks the idle timeout). Call it from a timer. */
  tick(now: number): EngineEvent[] {
    const { mode, idleTimeoutMs } = this.config.activation;
    if (mode === 'armed' && this.armedState && now - this.lastActivity > idleTimeoutMs) {
      return this.disarm(now, 'idle');
    }
    return [];
  }

  process(frame: TrackerFrame): EngineFrameResult {
    const now = frame.timestamp;
    const events: EngineEvent[] = [...this.tick(now)];
    const observation = pickHand(frame.hands);
    const result: EngineFrameResult = {
      events,
      hand: observation?.hand ?? null,
      static: null,
      staticScores: [],
      dynamic: null,
      moving: false,
      armed: this.armedState,
      killed: this.killedState,
    };

    if (!observation) {
      if (now - this.lastHandAt > HAND_LOST_MS) this.forgetHand();
      this.releaseLatches(now);
      this.dropCandidateAfterGrace(now);
      return this.finish(result);
    }
    if (this.segmentHand !== observation.hand || now - this.lastHandAt > HAND_LOST_MS) {
      this.forgetHand();
      this.segmentHand = observation.hand;
    }
    this.lastHandAt = now;

    const points =
      this.config.smoothing === false
        ? observation.points
        : this.smoother.smooth(observation.points, now);
    const shape = normaliseShape(points, observation.hand, { mirror: this.config.mirror });
    const palm = palmSize(points);
    if (!shape) return this.finish(result);

    // Dynamic: feed the segmenter.
    const wrist = points[LM.WRIST]!;
    const finished = this.segmenter.push({
      t: now,
      wrist: [wrist.x, wrist.y, wrist.z],
      palm,
      landmarks: shape,
    });
    const moving = this.segmenter.state === 'moving' || this.segmenter.speed > STILL_SPEED;
    result.moving = moving;
    if (finished && this.dynamic.size > 0) {
      result.dynamic = this.scoreMovement(samplesToFrames(finished), observation.hand, now, events);
    }

    // Static: only while the hand is still.
    if (this.staticModels.length > 0) {
      if (moving) {
        // Moving is not "letting go": keep held shapes latched so a swipe made with an
        // open hand does not count as releasing and re-showing the open hand.
        for (const id of this.stat.latched) this.stat.lastSeen.set(id, now);
        this.stat.candidate = null;
        this.stat.frames = 0;
      } else {
        const scores = scoreStatic(this.staticModels, shape, observation.hand);
        const decision = decide(scores, (id) => this.threshold(id));
        result.static = decision;
        result.staticScores = scores;
        this.updateStatic(decision, now, events);
      }
    }
    this.releaseLatches(now);
    return this.finish(result);
  }

  // -------------------------------------------------------------------------

  private finish(result: EngineFrameResult): EngineFrameResult {
    result.armed = this.armedState;
    result.killed = this.killedState;
    return result;
  }

  private threshold(id: string): number {
    return this.byId.get(id)?.threshold ?? 1;
  }

  private forgetHand(): void {
    this.smoother.reset();
    this.segmenter.cancel();
  }

  private dropCandidateAfterGrace(now: number): void {
    const c = this.stat.candidate;
    if (c !== null && now - (this.stat.lastSeen.get(c) ?? -Infinity) > GRACE_MS) {
      this.stat.candidate = null;
      this.stat.frames = 0;
    }
  }

  private releaseLatches(now: number): void {
    for (const id of [...this.stat.latched]) {
      if (now - (this.stat.lastSeen.get(id) ?? -Infinity) > RELEASE_MS)
        this.stat.latched.delete(id);
    }
  }

  private updateStatic(decision: Decision, now: number, events: EngineEvent[]): void {
    const match = decision.match?.id ?? null;
    if (match === null) {
      this.dropCandidateAfterGrace(now);
      return;
    }
    this.stat.lastSeen.set(match, now);
    if (this.stat.candidate !== match) {
      this.stat.candidate = match;
      this.stat.since = now;
      this.stat.frames = 1;
    } else {
      this.stat.frames++;
    }
    const gesture = this.byId.get(match);
    if (!gesture) return;
    const heldLongEnough =
      now - this.stat.since >= gesture.holdMs && this.stat.frames >= MIN_STATIC_FRAMES;
    const cooled = now - (this.lastFired.get(match) ?? -Infinity) >= gesture.cooldownMs;
    const rearmed = gesture.repeat || !this.stat.latched.has(match);
    if (heldLongEnough && cooled && rearmed) {
      this.stat.latched.add(match);
      this.fire(gesture, decision.match!.confidence, now, events);
    }
  }

  private scoreMovement(
    frames: MotionFrame[],
    hand: Hand,
    now: number,
    events: EngineEvent[],
  ): DynamicReport {
    const extent = pathExtent(frames);
    const bigEnough = extent >= minExtentFor(this.config.gestureSize);
    const report: DynamicReport = { at: now, extent, bigEnough, scores: [], decision: null };
    if (!bigEnough || now < this.dynamicQuietUntil) return report;
    report.scores = this.dynamic.score(frames, hand);
    report.decision = decide(report.scores, (id) => this.threshold(id));
    const match = report.decision.match;
    const gesture = match ? this.byId.get(match.id) : undefined;
    if (
      match &&
      gesture &&
      now - (this.lastFired.get(match.id) ?? -Infinity) >= gesture.cooldownMs
    ) {
      this.dynamicQuietUntil = now + DYNAMIC_SETTLE_MS;
      this.fire(gesture, match.confidence, now, events);
    }
    return report;
  }

  private fire(
    gesture: EngineGesture,
    confidence: number,
    now: number,
    events: EngineEvent[],
  ): void {
    this.lastFired.set(gesture.id, now);
    const base = {
      type: 'fired' as const,
      gestureId: gesture.id,
      kind: gesture.kind,
      confidence,
      at: now,
    };
    const { mode, armGestureId, disarmGestureId } = this.config.activation;

    if (this.killedState) {
      events.push({ ...base, dispatch: false, blockedBy: 'killed' });
      return;
    }
    if (mode === 'always') {
      // Arm/disarm gestures are control gestures in every mode: they never dispatch.
      const control = gesture.id === armGestureId || gesture.id === disarmGestureId;
      events.push({ ...base, dispatch: !control, blockedBy: control ? 'control' : null });
      return;
    }
    if (gesture.id === disarmGestureId) {
      events.push({ ...base, dispatch: false, blockedBy: 'control' });
      events.push(...this.disarm(now, 'gesture'));
      return;
    }
    if (gesture.id === armGestureId) {
      events.push({ ...base, dispatch: false, blockedBy: 'control' });
      // Showing the arm gesture while armed keeps Hasta armed (it does not toggle):
      // people often swipe with the same open hand, and a toggle would disarm by accident.
      if (!this.armedState) {
        this.armedState = true;
        events.push({ type: 'armed', at: now, by: gesture.id });
      }
      this.lastActivity = now;
      return;
    }
    if (this.armedState) {
      this.lastActivity = now;
      events.push({ ...base, dispatch: true, blockedBy: null });
    } else {
      events.push({ ...base, dispatch: false, blockedBy: 'not-armed' });
    }
  }

  private disarm(now: number, reason: 'gesture' | 'idle' | 'kill'): EngineEvent[] {
    if (!this.armedState) return [];
    this.armedState = false;
    return [{ type: 'disarmed', at: now, reason }];
  }
}

/** The most confident hand (Phase 0 recognises one hand at a time). */
export function pickHand(hands: readonly HandObservation[]): HandObservation | null {
  let best: HandObservation | null = null;
  for (const h of hands) if (!best || h.score > best.score) best = h;
  return best;
}
