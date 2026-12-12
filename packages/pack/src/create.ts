/** Helpers to make new packs and gestures with sensible defaults. */
import {
  DEFAULT_PACK_LICENSE,
  NORMALISATION_METHOD,
  type DynamicGesture,
  type Pack,
  type StaticGesture,
} from './types';

/** Default per-gesture values used by Studio when a gesture is first recorded. */
export const GESTURE_DEFAULTS = {
  static: { threshold: 0.7, cooldownMs: 1000, holdMs: 250, repeat: false },
  dynamic: { threshold: 0.6, cooldownMs: 800, holdMs: 0, repeat: false },
} as const;

/** Make a URL-and-file-safe slug from any text: "Swipe Left!" → "swipe-left". */
export function slugify(text: string, fallback = 'gesture'): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  return slug || fallback;
}

/** Make an id that is not in `taken`: "swipe", "swipe-2", "swipe-3", … */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = slugify(base).slice(0, 58).replace(/-+$/g, '') || 'gesture';
  if (!used.has(root)) return root;
  for (let n = 2; ; n++) {
    const candidate = `${root}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

export interface NewPackOptions {
  name: string;
  authorName: string;
  description?: string;
  now?: Date;
}

/** An empty, valid pack. */
export function createPack(options: NewPackOptions): Pack {
  const now = (options.now ?? new Date()).toISOString();
  return {
    schemaVersion: 1,
    id: slugify(options.name, 'my-pack'),
    name: options.name,
    description: options.description ?? '',
    author: { name: options.authorName },
    license: DEFAULT_PACK_LICENSE,
    created: now,
    updated: now,
    normalisation: { method: NORMALISATION_METHOD, mirror: true },
    settings: { gestureSize: 1 },
    activation: { mode: 'always', armGestureId: null, disarmGestureId: null, idleTimeoutMs: 8000 },
    gestures: [],
    bindings: [],
    notes: '',
  };
}

/** Round a landmark value to the 4 decimal places packs store (RFC 0001, section 3). */
export function quantise(value: number): number {
  const rounded = Math.round(value * 1e4) / 1e4;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function quantiseList(values: readonly number[]): number[] {
  return values.map(quantise);
}

export function createStaticGesture(
  id: string,
  label: string,
  templates: StaticGesture['templates'],
): StaticGesture {
  return { id, label, kind: 'static', handedness: 'any', ...GESTURE_DEFAULTS.static, templates };
}

export function createDynamicGesture(
  id: string,
  label: string,
  templates: DynamicGesture['templates'],
): DynamicGesture {
  return { id, label, kind: 'dynamic', handedness: 'any', ...GESTURE_DEFAULTS.dynamic, templates };
}
