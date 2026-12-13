/**
 * Validation for `.hasta` packs: the JSON Schema check (via Ajv) plus the
 * cross-reference rules JSON Schema cannot express (RFC 0001, section 6).
 *
 * Every error is turned into a short sentence with a readable location, so a pack
 * author can fix a file without knowing what JSON Schema is.
 */
import { Ajv2020, type ErrorObject } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import schema from '../schema/pack.v1.schema.json' with { type: 'json' };
import type { Pack, PackIssue } from './types';

const SLUG_PATTERN = '^[a-z0-9]+(-[a-z0-9]+)*$';

/** Stop listing after this many problems; one pass of fixes usually reveals the rest. */
export const MAX_REPORTED_ISSUES = 20;

// ajv-formats is CommonJS; depending on the bundler the function is the module itself
// or its `default` export.
const addFormats = ((addFormatsModule as unknown as { default?: unknown }).default ??
  addFormatsModule) as unknown as (ajv: Ajv2020) => void;

let compiled: ReturnType<Ajv2020['compile']> | null = null;

function schemaValidator(): ReturnType<Ajv2020['compile']> {
  if (!compiled) {
    const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
    addFormats(ajv);
    compiled = ajv.compile(schema);
  }
  return compiled;
}

/** The published JSON Schema, for tools that want it. */
export const packSchema: unknown = schema;

/**
 * Check a parsed JSON value against the current schema and the cross-reference rules.
 * Returns an empty array when the pack is valid.
 */
export function validatePack(value: unknown): PackIssue[] {
  const validate = schemaValidator();
  if (!validate(value)) {
    return formatAjvErrors(validate.errors ?? [], value);
  }
  return checkReferences(value as Pack).slice(0, MAX_REPORTED_ISSUES);
}

/** Type guard version of {@link validatePack}. */
export function isValidPack(value: unknown): value is Pack {
  return validatePack(value).length === 0;
}

// ---------------------------------------------------------------------------
// Cross-reference rules
// ---------------------------------------------------------------------------

function checkReferences(pack: Pack): PackIssue[] {
  const issues: PackIssue[] = [];
  const gestureIds = new Set<string>();

  pack.gestures.forEach((gesture, i) => {
    const where = gesturePath(i, gesture.label);
    if (gestureIds.has(gesture.id)) {
      issues.push({ path: `${where} → id`, message: `the id "${gesture.id}" is used twice` });
    }
    gestureIds.add(gesture.id);

    if (gesture.kind === 'dynamic') {
      gesture.templates.forEach((template, j) => {
        const frames = template.frames;
        if (frames[0] && frames[0].t !== 0) {
          issues.push({
            path: `${where} → templates[${j}] → frames[0] → t`,
            message: `the first frame must have t = 0 (found ${frames[0].t})`,
          });
        }
        for (let k = 1; k < frames.length; k++) {
          const prev = frames[k - 1];
          const cur = frames[k];
          if (prev && cur && cur.t <= prev.t) {
            issues.push({
              path: `${where} → templates[${j}] → frames[${k}] → t`,
              message: `frame times must increase (found ${cur.t} after ${prev.t})`,
            });
            break;
          }
        }
      });
    }
  });

  const bound = new Set<string>();
  pack.bindings.forEach((binding, i) => {
    const where = `bindings[${i}] → gestureId`;
    if (!gestureIds.has(binding.gestureId)) {
      issues.push({
        path: where,
        message: `there is no gesture with the id "${binding.gestureId}"`,
      });
    }
    if (bound.has(binding.gestureId)) {
      issues.push({
        path: where,
        message: `the gesture "${binding.gestureId}" already has a binding (one per gesture)`,
      });
    }
    bound.add(binding.gestureId);
  });

  const { mode, armGestureId, disarmGestureId } = pack.activation;
  if (mode === 'armed' && armGestureId === null) {
    issues.push({
      path: 'activation → armGestureId',
      message: 'choose an arm gesture when mode is "armed"',
    });
  }
  for (const [field, id] of [
    ['armGestureId', armGestureId],
    ['disarmGestureId', disarmGestureId],
  ] as const) {
    if (id === null) continue;
    if (!gestureIds.has(id)) {
      issues.push({
        path: `activation → ${field}`,
        message: `there is no gesture with the id "${id}"`,
      });
    } else if (bound.has(id)) {
      issues.push({
        path: `activation → ${field}`,
        message: `"${id}" controls arming, so it cannot also have a binding`,
      });
    }
  }
  if (armGestureId !== null && armGestureId === disarmGestureId) {
    issues.push({
      path: 'activation → disarmGestureId',
      message:
        'choose a different gesture to disarm, or null to disarm only by timeout or from Studio',
    });
  }

  return issues;
}

// ---------------------------------------------------------------------------
// Turning Ajv errors into readable sentences
// ---------------------------------------------------------------------------

function gesturePath(index: number, label: unknown): string {
  return typeof label === 'string' && label.length > 0
    ? `gestures[${index}] ("${label}")`
    : `gestures[${index}]`;
}

/** Turn a JSON pointer like `/gestures/2/threshold` into `gestures[2] ("Swipe") → threshold`. */
export function readablePath(pointer: string, root: unknown): string {
  if (pointer === '') return '';
  const parts = pointer
    .split('/')
    .slice(1)
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  const out: string[] = [];
  let node: unknown = root;
  for (const part of parts) {
    const isIndex = Array.isArray(node) && /^\d+$/.test(part);
    const next: unknown = isIndex
      ? (node as unknown[])[Number(part)]
      : node && typeof node === 'object'
        ? (node as Record<string, unknown>)[part]
        : undefined;
    if (isIndex) {
      const prev = out.pop() ?? '';
      const label =
        prev === 'gestures' && next && typeof next === 'object'
          ? (next as { label?: unknown }).label
          : undefined;
      out.push(prev === 'gestures' ? gesturePath(Number(part), label) : `${prev}[${part}]`);
    } else {
      out.push(part);
    }
    node = next;
  }
  return out.join(' → ');
}

function describeValue(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `a list of ${value.length}`;
  if (typeof value === 'string') {
    const short = value.length > 40 ? `${value.slice(0, 37)}…` : value;
    return `"${short}"`;
  }
  if (typeof value === 'object') return 'an object';
  return String(value);
}

function valueAt(pointer: string, root: unknown): unknown {
  let node: unknown = root;
  for (const raw of pointer.split('/').slice(1)) {
    const part = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node && typeof node === 'object') {
      node = (node as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return node;
}

const TYPE_NAMES: Record<string, string> = {
  string: 'text',
  number: 'a number',
  integer: 'a whole number',
  boolean: 'true or false',
  object: 'an object',
  array: 'a list',
  null: 'null',
};

function messageFor(
  error: ErrorObject,
  root: unknown,
  extraFieldHint = '(check the spelling; experiments go in "extensions")',
): { path: string; message: string } | null {
  const found = valueAt(error.instancePath, root);
  const path = readablePath(error.instancePath, root);
  const p = error.params as Record<string, unknown>;
  const field = (name: unknown) => (path ? `${path} → ${String(name)}` : String(name));

  switch (error.keyword) {
    case 'required':
      return { path: field(p.missingProperty), message: 'is missing' };
    case 'additionalProperties':
      return {
        path: field(p.additionalProperty),
        message: `is not a known field ${extraFieldHint}`,
      };
    case 'type': {
      const wanted = String(p.type)
        .split(',')
        .map((t) => TYPE_NAMES[t] ?? t)
        .join(' or ');
      return { path, message: `must be ${wanted} (found ${describeValue(found)})` };
    }
    case 'minimum':
      return {
        path,
        message: `must be at least ${String(p.limit)} (found ${describeValue(found)})`,
      };
    case 'maximum':
      return {
        path,
        message: `must be at most ${String(p.limit)} (found ${describeValue(found)})`,
      };
    case 'minLength':
      return {
        path,
        message:
          p.limit === 1 ? 'must not be empty' : `must be at least ${String(p.limit)} characters`,
      };
    case 'maxLength':
      return { path, message: `must be at most ${String(p.limit)} characters` };
    case 'minItems':
      return {
        path,
        message: `needs at least ${String(p.limit)} items (found ${describeValue(found)})`,
      };
    case 'maxItems':
      return {
        path,
        message: `can have at most ${String(p.limit)} items (found ${describeValue(found)})`,
      };
    case 'maxProperties':
      return { path, message: `can have at most ${String(p.limit)} fields` };
    case 'enum':
      return {
        path,
        message: `must be one of ${(p.allowedValues as unknown[]).map((v) => JSON.stringify(v)).join(', ')} (found ${describeValue(found)})`,
      };
    case 'const':
      if (error.instancePath === '/schemaVersion') {
        return { path, message: `must be 1 (found ${describeValue(found)})` };
      }
      return {
        path,
        message: `must be ${JSON.stringify(p.allowedValue)} (found ${describeValue(found)})`,
      };
    case 'pattern':
      if (p.pattern === SLUG_PATTERN) {
        return {
          path,
          message: `must use lowercase letters, numbers and single dashes, like "swipe-left" (found ${describeValue(found)})`,
        };
      }
      return {
        path,
        message: `has characters that are not allowed (found ${describeValue(found)})`,
      };
    case 'format':
      if (p.format === 'date-time') {
        return {
          path,
          message: `must be a date and time like "2026-12-12T10:00:00Z" (found ${describeValue(found)})`,
        };
      }
      return {
        path,
        message: `must be a valid ${String(p.format)} (found ${describeValue(found)})`,
      };
    // `if`/`then`, `oneOf` wrappers repeat what the specific errors already say.
    case 'if':
    case 'oneOf':
      return null;
    default:
      return { path, message: error.message ?? 'is not valid' };
  }
}

/** Options for reusing the readable-error formatter with other schemas (bundles). */
export interface SchemaErrorOptions {
  /** Message when Ajv gave nothing usable. */
  fallback?: string;
  /** Added after "is not a known field". */
  extraFieldHint?: string;
}

/** @internal Turn Ajv errors into readable issues. Used by the bundle validator too. */
export function formatAjvErrors(
  errors: ErrorObject[],
  root: unknown,
  options: SchemaErrorOptions = {},
): PackIssue[] {
  // A nullable slug (`oneOf: [slug, null]`) reports "must be text" and "must be null"
  // for one mistake. Keep the first error per location and keyword family.
  const seen = new Set<string>();
  const issues: PackIssue[] = [];
  for (const error of errors) {
    const issue = messageFor(error, root, options.extraFieldHint);
    if (!issue) continue;
    const key = `${issue.path}|${error.keyword === 'type' ? 'type' : issue.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push(issue);
    if (issues.length >= MAX_REPORTED_ISSUES) break;
  }
  if (issues.length === 0) {
    issues.push({
      path: '',
      message: options.fallback ?? 'the file does not match the pack format',
    });
  }
  return issues;
}

/** Format issues as plain text lines, for CLIs and logs. */
export function formatIssues(issues: PackIssue[]): string {
  return issues.map((i) => (i.path ? `• ${i.path}: ${i.message}` : `• ${i.message}`)).join('\n');
}
