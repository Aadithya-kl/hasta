/**
 * `hasta-pack validate <files or folders...> [--canonical] [--registry]`
 *
 * Checks `.hasta` packs against the pack format (RFC 0001) and `.hasta-contrib` bundles
 * against the contribution format (RFC 0003).
 *   --canonical  also require the standard layout written by Hasta (see `fmt`).
 *   --registry   apply the community registry rules (RFC 0002): where the file lives, its
 *                name, its licence and the standard layout.
 */
import { formatIssues, type PackIssue } from '@hasta/pack';
import { UsageError, type ParsedArgs } from '../args';
import { expandInputs, pathSegments } from '../files';
import { EXIT, type Io } from '../io';
import { checkText, isHastaFile, loadFile, type CheckOptions } from '../pack-file';
import { classifyCommunityPath, segmentsInsideCommunity } from '../registry-rules';
import { indent, plural } from '../text';

export const VALIDATE_FLAGS = {
  registry: { value: false },
  canonical: { value: false },
} as const;

export interface ValidateOptions {
  registry?: boolean;
  canonical?: boolean;
}

export interface FileResult {
  file: string;
  errors: PackIssue[];
  warnings: string[];
}

function failure(file: string, message: string): FileResult {
  return { file, errors: [{ path: '', message }], warnings: [] };
}

/** Check one file. Returns null for files the registry ignores (README, dotfiles). */
export function validateFile(file: string, options: ValidateOptions = {}): FileResult | null {
  const check: CheckOptions = { canonical: options.canonical === true };
  if (options.registry) {
    const inside = segmentsInsideCommunity(pathSegments(file));
    if (!inside) return failure(file, 'Registry packs must be inside packs/community/<author>/.');
    const where = classifyCommunityPath(inside);
    if (where.kind === 'ignored') return null;
    if (where.kind === 'misplaced') return failure(file, where.message);
    check.place = where;
  }
  const loaded = loadFile(file);
  if ('error' in loaded) return failure(file, loaded.error);
  const { errors, warnings } = checkText(file, loaded.text, check);
  return { file, errors, warnings };
}

/**
 * Check every file named by `inputs`. Folders are searched recursively: for packs and
 * bundles normally, and for every file in registry mode, so a stray file in an author
 * folder is reported instead of skipped.
 */
export function validateInputs(
  inputs: readonly string[],
  options: ValidateOptions = {},
): FileResult[] {
  const files = expandInputs(inputs, options.registry ? () => true : isHastaFile);
  return files.flatMap((file) => validateFile(file, options) ?? []);
}

export function runValidate(args: ParsedArgs, io: Io): number {
  if (args.positionals.length === 0) {
    throw new UsageError('Name at least one file or folder, for example: packs/community');
  }
  const options: ValidateOptions = {
    registry: args.flags.registry === true,
    canonical: args.flags.canonical === true,
  };
  const results = validateInputs(args.positionals, options);

  let failed = 0;
  for (const result of results) {
    if (result.errors.length > 0) {
      failed++;
      io.err(`${result.file}: ${plural(result.errors.length, 'problem')}`);
      io.err(indent(formatIssues(result.errors)));
    } else {
      io.out(`ok  ${result.file}`);
    }
    for (const warning of result.warnings) io.err(`  warning: ${warning}`);
  }

  if (results.length === 0) {
    // An empty registry is fine; an empty folder named by hand is probably a typo.
    if (options.registry) {
      io.out('No packs found in the registry yet.');
      return EXIT.ok;
    }
    io.err('No .hasta or .hasta-contrib files found.');
    return EXIT.problems;
  }
  const rules = options.registry
    ? ' and the registry rules'
    : options.canonical
      ? ' and the standard layout'
      : '';
  const summary = `Checked ${plural(results.length, 'file')} against the format${rules}: ${results.length - failed} valid, ${failed} with problems.`;
  if (failed > 0) {
    io.err(summary);
    return EXIT.problems;
  }
  io.out(summary);
  return EXIT.ok;
}
