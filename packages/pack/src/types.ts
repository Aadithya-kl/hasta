/**
 * TypeScript types for the `.hasta` pack format, version 1.
 *
 * These mirror `schema/pack.v1.schema.json` field by field. The human-readable
 * specification is docs/rfcs/0001-pack-format.md. If you change one, change all three.
 */

/** The pack format version this code reads and writes. */
export const CURRENT_SCHEMA_VERSION = 1;

/** The only normalisation method defined so far (RFC 0001, section 8). */
export const NORMALISATION_METHOD = 'wrist-palm-v1';

/** Default licence for gesture packs. Code is Apache-2.0; packs are CC BY 4.0 by default. */
export const DEFAULT_PACK_LICENSE = 'CC-BY-4.0';

/** Readers refuse files larger than this before parsing them. */
export const MAX_PACK_BYTES = 5 * 1024 * 1024;

/** 21 landmarks × (x, y, z), flattened: [x0, y0, z0, x1, …]. */
export type LandmarkArray = number[];

export interface StaticTemplate {
  landmarks: LandmarkArray;
}

export interface DynamicFrame {
  /** Milliseconds since the first frame. */
  t: number;
  /** Wrist position relative to the first frame, in palm units. */
  wrist: [number, number, number];
  landmarks: LandmarkArray;
}

export interface DynamicTemplate {
  frames: DynamicFrame[];
}

export type Handedness = 'left' | 'right' | 'any';

interface GestureBase {
  id: string;
  label: string;
  handedness: Handedness;
  /** Minimum confidence, 0–1. */
  threshold: number;
  cooldownMs: number;
  /** Static only: how long the shape must be held before it fires. */
  holdMs: number;
  /** Static only: fire again while held (true) or require release first (false). */
  repeat: boolean;
}

export interface StaticGesture extends GestureBase {
  kind: 'static';
  templates: StaticTemplate[];
}

export interface DynamicGesture extends GestureBase {
  kind: 'dynamic';
  templates: DynamicTemplate[];
}

export type Gesture = StaticGesture | DynamicGesture;
export type GestureKind = Gesture['kind'];

export interface Binding {
  gestureId: string;
  adapterId: string;
  action: string;
  params: Record<string, unknown>;
  enabled: boolean;
}

export interface Activation {
  mode: 'always' | 'armed';
  armGestureId: string | null;
  disarmGestureId: string | null;
  idleTimeoutMs: number;
}

export interface PackAuthor {
  name: string;
  url?: string;
}

export interface Pack {
  $schema?: string;
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  author: PackAuthor;
  license: string;
  created: string;
  updated: string;
  normalisation: { method: typeof NORMALISATION_METHOD; mirror: boolean };
  settings: { gestureSize: number };
  activation: Activation;
  gestures: Gesture[];
  bindings: Binding[];
  notes?: string;
  extensions?: Record<string, unknown>;
}

/** One problem found in a pack file, with a readable location. */
export interface PackIssue {
  /** Where in the file, e.g. `gestures[2] ("Swipe left") → threshold`. Empty for the whole file. */
  path: string;
  message: string;
}

export type ParseResult =
  { ok: true; pack: Pack; migratedFrom: number | null } | { ok: false; errors: PackIssue[] };
