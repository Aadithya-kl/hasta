/**
 * `hasta-pack info <files...>`
 *
 * A readable summary of a pack (who made it, under which licence, its gestures, what each
 * one does and how activation works) or of a contribution bundle (its id, licence, and how
 * many samples of each concept it holds). Reviewers use it to understand a file in a pull
 * request without reading thousands of numbers; it never prints landmark values.
 */
import { CONSENT_STATEMENTS, formatIssues, type ContributionBundle, type Pack } from '@hasta/pack';
import { UsageError, type ParsedArgs } from '../args';
import { sha256Hex } from '../files';
import { EXIT, type Io } from '../io';
import { checkText, loadFile } from '../pack-file';
import { indent, padEnd, plural } from '../text';

export interface FileFacts {
  bytes: number;
  sha256: string;
}

function duration(ms: number): string {
  if (ms % 60000 === 0) return plural(ms / 60000, 'minute');
  if (ms % 1000 === 0) return plural(ms / 1000, 'second');
  return `${ms} ms`;
}

function describeActivation(pack: Pack): string {
  const { mode, armGestureId, disarmGestureId, idleTimeoutMs } = pack.activation;
  if (mode === 'always') {
    return 'always on: bound gestures work whenever they are recognised';
  }
  const disarm = disarmGestureId ? `"${disarmGestureId}" disarms` : 'no disarm gesture';
  return `armed by "${armGestureId}"; ${disarm}; disarms after ${duration(idleTimeoutMs)} without a gesture`;
}

/** The summary text for one valid pack. */
export function describePack(pack: Pack, facts: FileFacts): string {
  const lines: string[] = [];
  lines.push(`${pack.name} (${pack.id})`);
  if (pack.description.trim()) lines.push(indent(pack.description.trim()));
  lines.push('');
  const credit = pack.author.url ? `${pack.author.name} <${pack.author.url}>` : pack.author.name;
  const fields: Array<[string, string]> = [
    ['Author', credit],
    ['Licence', pack.license],
    ['Format', `version ${pack.schemaVersion}, ${pack.normalisation.method}`],
    ['Mirroring', pack.normalisation.mirror ? 'on (works with either hand)' : 'off'],
    ['Gesture size', `${pack.settings.gestureSize}× the default`],
    ['Activation', describeActivation(pack)],
    ['File', `${plural(facts.bytes, 'byte')}, SHA-256 ${facts.sha256}`],
  ];
  for (const [label, value] of fields) lines.push(`${padEnd(label + ':', 14)}${value}`);

  lines.push('', `Gestures (${pack.gestures.length}):`);
  if (pack.gestures.length === 0) lines.push('  none');
  const idWidth = Math.max(0, ...pack.gestures.map((g) => g.id.length)) + 2;
  for (const g of pack.gestures) {
    const details = [
      g.kind,
      plural(g.templates.length, 'template'),
      `threshold ${g.threshold}`,
      g.handedness === 'any' ? 'either hand' : `${g.handedness} hand`,
    ];
    if (g.kind === 'static' && g.holdMs > 0) details.push(`hold ${g.holdMs} ms`);
    lines.push(`  ${padEnd(g.id, idWidth)}"${g.label}": ${details.join(', ')}`);
  }

  lines.push('', `Bindings (${pack.bindings.length}):`);
  if (pack.bindings.length === 0) lines.push('  none');
  for (const b of pack.bindings) {
    const params = Object.keys(b.params).length > 0 ? ` ${JSON.stringify(b.params)}` : '';
    const off = b.enabled ? '' : ' (disabled)';
    lines.push(`  ${b.gestureId} → ${b.adapterId}: ${b.action}${params}${off}`);
  }

  if (pack.notes?.trim()) lines.push('', 'Notes:', indent(pack.notes.trim()));
  if (pack.extensions && Object.keys(pack.extensions).length > 0) {
    lines.push('', `Extensions: ${Object.keys(pack.extensions).sort().join(', ')}`);
  }
  return lines.join('\n');
}

/** The summary text for one valid contribution bundle. Counts only, no numbers. */
export function describeContribution(bundle: ContributionBundle, facts: FileFacts): string {
  const lines: string[] = [`Commons contribution ${bundle.contributionId}`, ''];
  const agreed = bundle.consent.statements.length;
  const fields: Array<[string, string]> = [
    ['Licence', bundle.license],
    ['Credit', bundle.attribution ?? 'none (CC0)'],
    [
      'Consent',
      `text version ${bundle.consent.version}, ${agreed} of ${CONSENT_STATEMENTS.length} statements agreed`,
    ],
    ['Recorder', bundle.recorder],
    [
      'Format',
      `version ${bundle.schemaVersion}, ${bundle.normalisation.method} (mirroring ${bundle.normalisation.mirror ? 'on' : 'off'})`,
    ],
    ['File', `${plural(facts.bytes, 'byte')}, SHA-256 ${facts.sha256}`],
  ];
  for (const [label, value] of fields) lines.push(`${padEnd(label + ':', 14)}${value}`);

  // Count samples per concept and kind, in a stable order.
  const counts = new Map<string, { concept: string; kind: string; n: number; frames: number }>();
  for (const s of bundle.samples) {
    const key = `${s.concept}\u0000${s.kind}`;
    const row = counts.get(key) ?? { concept: s.concept, kind: s.kind, n: 0, frames: 0 };
    row.n++;
    if (s.kind === 'dynamic') row.frames += s.frames.length;
    counts.set(key, row);
  }
  const rows = [...counts.values()].sort((a, b) =>
    a.concept === b.concept ? (a.kind < b.kind ? -1 : 1) : a.concept < b.concept ? -1 : 1,
  );
  lines.push('', `Samples (${bundle.samples.length}):`);
  if (rows.length === 0) lines.push('  none');
  const width = Math.max(0, ...rows.map((r) => r.concept.length)) + 2;
  for (const r of rows) {
    const frames = r.kind === 'dynamic' ? `, ${plural(r.frames, 'frame')} in all` : '';
    lines.push(`  ${padEnd(r.concept, width)}${r.kind}: ${plural(r.n, 'sample')}${frames}`);
  }
  return lines.join('\n');
}

export function runInfo(args: ParsedArgs, io: Io): number {
  if (args.positionals.length === 0) {
    throw new UsageError('Name the .hasta or .hasta-contrib file to describe.');
  }
  let failed = false;
  args.positionals.forEach((file, i) => {
    if (i > 0) io.out('');
    const loaded = loadFile(file);
    if ('error' in loaded) {
      failed = true;
      io.err(`${file}: ${loaded.error}`);
      return;
    }
    const facts = { bytes: loaded.bytes.length, sha256: sha256Hex(loaded.bytes) };
    const result = checkText(file, loaded.text);
    if (result.errors.length > 0) {
      failed = true;
      io.err(`${file} is not valid:`);
      io.err(indent(formatIssues(result.errors)));
      return;
    }
    if (result.kind === 'pack' && result.pack) io.out(describePack(result.pack, facts));
    if (result.kind === 'contrib' && result.bundle) {
      io.out(describeContribution(result.bundle, facts));
      for (const warning of result.warnings) io.err(`warning: ${warning}`);
    }
  });
  return failed ? EXIT.problems : EXIT.ok;
}
