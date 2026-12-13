/**
 * Turn a parsed `.hasta` pack into C source for hasta-lite.
 *
 * Static templates are copied as they are. Dynamic templates are prepared here with
 * @hasta/core's own prepare() (resampled to 32 points, wrist path scaled to a unit box),
 * so the C side does no work at start-up and the templates can stay in flash.
 */
import { prepare, RESAMPLE_POINTS } from '@hasta/core';
import type { Gesture, Pack } from '@hasta/pack';

/**
 * The shortest C float literal that reads back as the same 32-bit float.
 * Short literals keep generated headers small and diffs readable.
 */
export function cFloat(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`cannot write ${value} as a C float`);
  const f = Math.fround(value);
  if (f === 0) return '0.0f';
  for (let precision = 1; precision <= 9; precision++) {
    let text = f.toPrecision(precision);
    if (Math.fround(Number(text)) !== f) continue;
    // Whole numbers read better as "300.0" than "3e+2". "3f" is not valid C, so add ".0".
    if (Number.isInteger(f) && Math.abs(f) < 1e9) text = String(f);
    if (!text.includes('.') && !text.includes('e')) text += '.0';
    return text + 'f';
  }
  // toPrecision(9) always round-trips a float32, so this is unreachable.
  throw new Error(`could not format ${value}`);
}

/**
 * A C string literal for any text. Non-ASCII bytes become octal escapes (at most three
 * digits, so a following digit cannot be swallowed the way it can after \x), and `?` is
 * escaped so no trigraph can appear.
 */
export function cString(text: string | null): string {
  if (text === null) return 'NULL';
  let out = '"';
  for (const byte of new TextEncoder().encode(text)) {
    if (byte === 0x22) out += '\\"';
    else if (byte === 0x5c) out += '\\\\';
    else if (byte === 0x3f) out += '\\?';
    else if (byte >= 0x20 && byte < 0x7f) out += String.fromCharCode(byte);
    else out += '\\' + byte.toString(8).padStart(3, '0');
  }
  return out + '"';
}

/** A C identifier from a slug or name: "one-hand-presenter" → "one_hand_presenter". */
export function cIdentifier(text: string): string {
  const id = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!id) return 'pack';
  return /^[0-9]/.test(id) ? `p_${id}` : id;
}

function floatList(values: readonly number[]): string {
  return values.map(cFloat).join(', ');
}

const HAND_RULE = { any: 'HASTA_RULE_ANY', left: 'HASTA_RULE_LEFT', right: 'HASTA_RULE_RIGHT' };

function templatesName(prefix: string, gesture: Gesture): string {
  return `${prefix}_${cIdentifier(gesture.id)}_templates`;
}

function staticTemplates(prefix: string, gesture: Gesture & { kind: 'static' }): string {
  const rows = gesture.templates.map((t) => `  {${floatList(t.landmarks)}},`);
  return [
    `static const float ${templatesName(prefix, gesture)}[${rows.length}][HASTA_FEATURES] HASTA_PACK_UNUSED = {`,
    ...rows,
    '};',
  ].join('\n');
}

function dynamicTemplates(prefix: string, gesture: Gesture & { kind: 'dynamic' }): string {
  const blocks = gesture.templates.map((template, i) => {
    const prepared = prepare(template.frames);
    if (prepared.xy.length !== RESAMPLE_POINTS) {
      throw new Error(`gesture "${gesture.id}" template ${i + 1} has no frames`);
    }
    return [
      `  {/* template ${i + 1} of ${gesture.templates.length}, ${template.frames.length} frames recorded */`,
      '    {',
      ...prepared.xy.map((p) => `      {${floatList(p)}},`),
      '    },',
      '    {',
      ...prepared.shapes.map((s) => `      {${floatList(s)}},`),
      '    },',
      '  },',
    ].join('\n');
  });
  return [
    `static const hasta_movement ${templatesName(prefix, gesture)}[${blocks.length}] HASTA_PACK_UNUSED = {`,
    ...blocks,
    '};',
  ].join('\n');
}

function gestureEntry(prefix: string, gesture: Gesture): string {
  const kind = gesture.kind === 'static' ? 'HASTA_KIND_STATIC' : 'HASTA_KIND_DYNAMIC';
  // A gesture without templates can never match, but keeping it keeps indices stable.
  const name = gesture.templates.length > 0 ? templatesName(prefix, gesture) : 'NULL';
  const fields = [
    cString(gesture.id),
    cString(gesture.label),
    kind,
    HAND_RULE[gesture.handedness],
    cFloat(gesture.threshold),
    String(gesture.holdMs),
    String(gesture.cooldownMs),
    gesture.repeat ? '1' : '0',
    String(gesture.templates.length),
    gesture.kind === 'static' ? name : 'NULL',
    gesture.kind === 'dynamic' ? name : 'NULL',
  ];
  return `  {${fields.join(', ')}},`;
}

/**
 * The C definitions for a pack, without include guard: `<prefix>_pack` (a hasta_pack)
 * plus the arrays it points to. Needs hasta_lite.h and HASTA_PACK_UNUSED.
 */
export function packDefinitions(pack: Pack, prefix: string): string {
  const parts: string[] = [];
  for (const gesture of pack.gestures) {
    if (gesture.templates.length === 0) continue;
    parts.push(
      gesture.kind === 'static'
        ? staticTemplates(prefix, gesture)
        : dynamicTemplates(prefix, gesture),
    );
  }
  // C has no empty arrays: a pack without gestures gets one unused placeholder entry.
  const entries = pack.gestures.length
    ? pack.gestures.map((g) => gestureEntry(prefix, g))
    : ['  {NULL, NULL, HASTA_KIND_STATIC, HASTA_RULE_ANY, 1.0f, 0, 0, 0, 0, NULL, NULL},'];
  parts.push(
    `static const hasta_gesture ${prefix}_gestures[${entries.length}] HASTA_PACK_UNUSED = {`,
    ...entries,
    '};',
  );
  const { activation } = pack;
  parts.push(
    `static const hasta_pack ${prefix}_pack HASTA_PACK_UNUSED = {`,
    `  ${cString(pack.id)},`,
    `  ${cString(pack.name)},`,
    `  ${pack.normalisation.mirror ? 1 : 0}, /* mirror left hands */`,
    `  ${cFloat(pack.settings.gestureSize)}, /* gesture size */`,
    `  ${cString(activation.armGestureId)}, /* arm gesture */`,
    `  ${cString(activation.disarmGestureId)}, /* disarm gesture */`,
    `  ${pack.gestures.length},`,
    `  ${prefix}_gestures,`,
    '};',
  );
  return parts.join('\n\n');
}

/** Rough size of the const data, for the header comment (and the README estimates). */
export function packDataBytes(pack: Pack): number {
  let floats = 0;
  for (const g of pack.gestures) {
    floats += g.templates.length * (g.kind === 'static' ? 63 : RESAMPLE_POINTS * (2 + 63));
  }
  return floats * 4;
}

/** `static __attribute__((unused))` keeps -Wunused-const-variable quiet in GCC and Clang. */
export const UNUSED_MACRO = [
  '#ifndef HASTA_PACK_UNUSED',
  '#if defined(__GNUC__) || defined(__clang__)',
  '#define HASTA_PACK_UNUSED __attribute__((unused))',
  '#else',
  '#define HASTA_PACK_UNUSED',
  '#endif',
  '#endif',
].join('\n');

export interface HeaderOptions {
  /** Prefix for every C name; defaults to the pack id. */
  name?: string;
  /** Where the pack came from, for the comment at the top. */
  source?: string;
}

/** A complete header file: `#include "<name>_pack.h"` and pass `&<name>_pack` to hasta-lite. */
export function packToCHeader(pack: Pack, options: HeaderOptions = {}): string {
  const prefix = cIdentifier(options.name ?? pack.id);
  const guard = `HASTA_PACK_${prefix.toUpperCase()}_H`;
  const counts = pack.gestures.reduce(
    (acc, g) => {
      acc[g.kind] += g.templates.length;
      return acc;
    },
    { static: 0, dynamic: 0 },
  );
  // Comments must not end early: "*/" in a pack name would close the comment.
  const safe = (text: string): string => text.replace(/\*\//g, '* /').replace(/[\r\n]+/g, ' ');
  return [
    '/*',
    ` * Generated by embedded/tools/export-pack.ts${options.source ? ` from ${safe(options.source)}` : ''}.`,
    ' * Do not edit by hand: export the pack again instead.',
    ' *',
    ` * Pack: ${safe(pack.name)} (${safe(pack.id)}), by ${safe(pack.author.name)}.`,
    ` * Template data licence: ${safe(pack.license)} (the pack's licence).`,
    ` * ${pack.gestures.length} gestures, ${counts.static} static and ${counts.dynamic} dynamic templates,`,
    ` * ${packDataBytes(pack)} bytes of const template data.`,
    ' */',
    `#ifndef ${guard}`,
    `#define ${guard}`,
    '',
    '#include "hasta_lite.h"',
    '',
    UNUSED_MACRO,
    '',
    packDefinitions(pack, prefix),
    '',
    `#endif /* ${guard} */`,
    '',
  ].join('\n');
}
