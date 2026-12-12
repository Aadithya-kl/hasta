/**
 * Writing and reading `.hasta` files.
 *
 * serializePack() always produces the same text for the same pack: fields in the order
 * of the RFC, two-space indentation, and lists of numbers on one line so a pack stays
 * readable. parsePack() is the single entry point for reading untrusted files.
 */
import { migrate, PackVersionError } from './migrate';
import { MAX_PACK_BYTES, type Pack, type ParseResult } from './types';
import { validatePack } from './validate';

const TOP_LEVEL_ORDER = [
  '$schema',
  'schemaVersion',
  'id',
  'name',
  'description',
  'author',
  'license',
  'created',
  'updated',
  'normalisation',
  'settings',
  'activation',
  'gestures',
  'bindings',
  'notes',
  'extensions',
] as const;

const GESTURE_ORDER = [
  'id',
  'label',
  'kind',
  'handedness',
  'threshold',
  'cooldownMs',
  'holdMs',
  'repeat',
  'templates',
] as const;

const BINDING_ORDER = ['gestureId', 'adapterId', 'action', 'params', 'enabled'] as const;
const ACTIVATION_ORDER = ['mode', 'armGestureId', 'disarmGestureId', 'idleTimeoutMs'] as const;
const FRAME_ORDER = ['t', 'wrist', 'landmarks'] as const;

type Obj = Record<string, unknown>;

function ordered(source: Obj, order: readonly string[]): Obj {
  const out: Obj = {};
  for (const key of order) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  // Keep anything unexpected at the end rather than dropping it silently.
  for (const key of Object.keys(source)) {
    if (!(key in out) && source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

/** Return a copy of the pack with every object's fields in RFC order. */
export function canonicalPack(pack: Pack): Pack {
  const top = ordered(pack as unknown as Obj, TOP_LEVEL_ORDER);
  top.author = ordered(pack.author as unknown as Obj, ['name', 'url']);
  top.normalisation = ordered(pack.normalisation as unknown as Obj, ['method', 'mirror']);
  top.activation = ordered(pack.activation as unknown as Obj, ACTIVATION_ORDER);
  top.gestures = pack.gestures.map((g) => {
    const gesture = ordered(g as unknown as Obj, GESTURE_ORDER);
    gesture.templates =
      g.kind === 'static'
        ? g.templates.map((t) => ({ landmarks: t.landmarks }))
        : g.templates.map((t) => ({
            frames: t.frames.map((f) => ordered(f as unknown as Obj, FRAME_ORDER)),
          }));
    return gesture;
  });
  top.bindings = pack.bindings.map((b) => ordered(b as unknown as Obj, BINDING_ORDER));
  return top as unknown as Pack;
}

function isNumberList(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'number');
}

function write(value: unknown, indent: string): string {
  if (isNumberList(value)) return `[${value.map((n) => JSON.stringify(n)).join(', ')}]`;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const inner = indent + '  ';
    return `[\n${value.map((v) => inner + write(v, inner)).join(',\n')}\n${indent}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}';
    const inner = indent + '  ';
    const body = entries
      .map(([k, v]) => `${inner}${JSON.stringify(k)}: ${write(v, inner)}`)
      .join(',\n');
    return `{\n${body}\n${indent}}`;
  }
  return JSON.stringify(value);
}

/** Turn a pack into `.hasta` file text (ends with a newline). */
export function serializePack(pack: Pack): string {
  return write(canonicalPack(pack), '') + '\n';
}

/** Suggested file name for a pack: `<id>.hasta`. */
export function packFileName(pack: Pick<Pack, 'id'>): string {
  return `${pack.id}.hasta`;
}

/** Byte length of a string in UTF-8, without needing TextEncoder in every runtime. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/** Describe a JSON.parse failure with a line and column when the engine tells us the position. */
function jsonErrorMessage(text: string, error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const match = /position (\d+)/.exec(raw);
  if (match) {
    const pos = Number(match[1]);
    const before = text.slice(0, pos);
    const line = before.split('\n').length;
    const column = pos - before.lastIndexOf('\n');
    return `The file is not valid JSON (problem near line ${line}, column ${column}). Was it edited by hand? Check for a missing comma or quote.`;
  }
  if (/end of (JSON )?input|unterminated|unexpected end/i.test(raw)) {
    return 'The file ends too early: it looks cut off (an incomplete download or copy?).';
  }
  return 'The file is not valid JSON. Was it edited by hand? Check for a missing comma or quote.';
}

/**
 * Read a `.hasta` file's text: size check, JSON parse, version/migration, schema and
 * cross-reference validation. Never throws for bad input; returns readable errors.
 */
export function parsePack(text: string): ParseResult {
  if (utf8Length(text) > MAX_PACK_BYTES) {
    return {
      ok: false,
      errors: [{ path: '', message: 'The file is larger than 5 MB, which is too big for a pack.' }],
    };
  }
  let data: unknown;
  try {
    // Strip a UTF-8 byte-order mark some editors add.
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    return { ok: false, errors: [{ path: '', message: jsonErrorMessage(text, error) }] };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return {
      ok: false,
      errors: [{ path: '', message: 'A pack must be a JSON object ({ … }) at the top level.' }],
    };
  }
  let migrated: { pack: Record<string, unknown>; from: number };
  try {
    migrated = migrate(data as Record<string, unknown>);
  } catch (error) {
    if (error instanceof PackVersionError) {
      return { ok: false, errors: [{ path: 'schemaVersion', message: error.message }] };
    }
    throw error;
  }
  const issues = validatePack(migrated.pack);
  if (issues.length > 0) return { ok: false, errors: issues };
  return {
    ok: true,
    pack: migrated.pack as unknown as Pack,
    migratedFrom: migrated.from === 1 ? null : migrated.from,
  };
}
