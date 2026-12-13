/**
 * `hasta-pack fmt <files or folders...> [--check]`
 *
 * Rewrites packs and contribution bundles in the standard layout produced by
 * serializePack() / serializeContribution() (fields in RFC order, two-space indentation,
 * number lists on one line, LF line endings). Registry packs must be in this layout so a
 * change to one gesture shows up as a small diff.
 *
 * fmt never changes what a file means, and it does not touch a pack's `updated` time. A
 * pack in an older format version is upgraded to the current one, as Studio would on save.
 */
import { writeFileSync } from 'node:fs';
import {
  formatIssues,
  parseContribution,
  parsePack,
  serializeContribution,
  serializePack,
  type PackIssue,
} from '@hasta/pack';
import { UsageError, type ParsedArgs } from '../args';
import { expandInputs } from '../files';
import { EXIT, type Io } from '../io';
import { hastaFileKind, isHastaFile, loadFile, type HastaFileKind } from '../pack-file';
import { indent, plural } from '../text';

export const FMT_FLAGS = { check: { value: false } } as const;

export type FormatResult =
  { ok: true; text: string; changed: boolean } | { ok: false; errors: PackIssue[] };

/** The standard-layout text for a file's content, or the reasons it cannot be formatted. */
export function formatText(text: string, kind: HastaFileKind = 'pack'): FormatResult {
  let formatted: string;
  if (kind === 'contrib') {
    const parsed = parseContribution(text);
    if (!parsed.ok) return { ok: false, errors: parsed.errors };
    formatted = serializeContribution(parsed.bundle);
  } else {
    const parsed = parsePack(text);
    if (!parsed.ok) return { ok: false, errors: parsed.errors };
    formatted = serializePack(parsed.pack);
  }
  return { ok: true, text: formatted, changed: formatted !== text };
}

export function runFmt(args: ParsedArgs, io: Io): number {
  if (args.positionals.length === 0) {
    throw new UsageError('Name at least one .hasta file or folder to format.');
  }
  const check = args.flags.check === true;
  const files = expandInputs(args.positionals, isHastaFile);
  let invalid = 0;
  let changed = 0;

  for (const file of files) {
    const loaded = loadFile(file);
    if ('error' in loaded) {
      invalid++;
      io.err(`${file}: ${loaded.error}`);
      continue;
    }
    const result = formatText(loaded.text, hastaFileKind(file) ?? 'pack');
    if (!result.ok) {
      invalid++;
      io.err(`${file}: cannot be formatted until these problems are fixed`);
      io.err(indent(formatIssues(result.errors)));
      continue;
    }
    if (!result.changed) continue;
    changed++;
    if (check) {
      io.err(`${file}: not in the standard layout`);
    } else {
      // Always LF and UTF-8, whatever the platform, so the file is identical everywhere.
      writeFileSync(file, result.text, 'utf8');
      io.out(`formatted  ${file}`);
    }
  }

  if (files.length === 0) {
    io.err('No .hasta or .hasta-contrib files found.');
    return EXIT.problems;
  }
  if (check && changed > 0) {
    io.err(
      `${changed} of ${plural(files.length, 'file')} need formatting. Run "pnpm hasta-pack fmt" on them.`,
    );
    return EXIT.problems;
  }
  if (invalid > 0) return EXIT.problems;
  io.out(
    check
      ? `${plural(files.length, 'file')} checked: all in the standard layout.`
      : `Formatted ${changed} of ${plural(files.length, 'file')}.`,
  );
  return EXIT.ok;
}
