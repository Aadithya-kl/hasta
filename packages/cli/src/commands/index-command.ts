/**
 * `hasta-pack index <registry folder> [--out FILE] [--catalogue FILE] [--check]`
 *
 * Reads every pack in the registry folder (normally packs/community), applies the
 * registry rules, and writes the machine-readable index and the readable catalogue.
 * With --check it writes nothing and fails if either file is missing or out of date,
 * which is what CI runs.
 *
 * Defaults: index.json and CATALOGUE.md next to the registry folder (packs/index.json and
 * packs/CATALOGUE.md for packs/community), so the result does not depend on the folder
 * the command is run from.
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { formatIssues } from '@hasta/pack';
import { UsageError, stringFlag, type ParsedArgs } from '../args';
import { listFilesRecursive, sha256Hex, toPosixRelative } from '../files';
import {
  buildIndex,
  renderCatalogue,
  serializeIndex,
  type IndexInput,
  type RegistryIndex,
} from '../index-builder';
import { EXIT, type Io } from '../io';
import { checkPackText, loadFile } from '../pack-file';
import { classifyCommunityPath } from '../registry-rules';
import { indent, plural } from '../text';
import type { FileResult } from './validate';

export const INDEX_FLAGS = {
  out: { value: true },
  catalogue: { value: true },
  check: { value: false },
} as const;

export interface RegistryBuild {
  index: RegistryIndex;
  indexText: string;
  catalogueText: string;
  /** Files that break the format or the registry rules. Nothing is written if any. */
  problems: FileResult[];
  /** Warnings for reviewers, by file. */
  warnings: FileResult[];
}

export interface RegistryPaths {
  root: string;
  indexPath: string;
  cataloguePath: string;
}

export function defaultPaths(root: string): RegistryPaths {
  return {
    root,
    indexPath: path.join(root, '..', 'index.json'),
    cataloguePath: path.join(root, '..', 'CATALOGUE.md'),
  };
}

/** Read the registry folder and produce the index and catalogue text. Writes nothing. */
export function buildRegistry(paths: RegistryPaths): RegistryBuild {
  const indexDir = path.dirname(path.resolve(paths.indexPath));
  const catalogueDir = path.dirname(path.resolve(paths.cataloguePath));
  const inputs: IndexInput[] = [];
  const problems: FileResult[] = [];
  const warnings: FileResult[] = [];

  for (const file of listFilesRecursive(paths.root)) {
    const where = classifyCommunityPath(toPosixRelative(paths.root, file).split('/'));
    if (where.kind === 'ignored') continue;
    if (where.kind === 'misplaced') {
      problems.push({ file, errors: [{ path: '', message: where.message }], warnings: [] });
      continue;
    }
    const loaded = loadFile(file);
    if ('error' in loaded) {
      problems.push({ file, errors: [{ path: '', message: loaded.error }], warnings: [] });
      continue;
    }
    const check = checkPackText(loaded.text, { place: where });
    if (check.warnings.length > 0) warnings.push({ file, errors: [], warnings: check.warnings });
    if (!check.pack || check.errors.length > 0) {
      problems.push({ file, errors: check.errors, warnings: [] });
      continue;
    }
    inputs.push({
      author: where.author,
      path: toPosixRelative(indexDir, file),
      pack: check.pack,
      sha256: sha256Hex(loaded.bytes),
      bytes: loaded.bytes.length,
    });
  }

  const index = buildIndex(inputs);
  const fromCatalogueToIndex = toPosixRelative(catalogueDir, indexDir);
  const catalogueText = renderCatalogue(index, {
    packPrefix: fromCatalogueToIndex ? `${fromCatalogueToIndex}/` : '',
    readme: toPosixRelative(catalogueDir, path.join(paths.root, 'README.md')),
  });
  return { index, indexText: serializeIndex(index), catalogueText, problems, warnings };
}

function readIfExists(file: string): string | null {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

export function runIndex(args: ParsedArgs, io: Io): number {
  const [root, ...extra] = args.positionals;
  if (!root || extra.length > 0) {
    throw new UsageError('Name one registry folder, for example: packs/community');
  }
  let isDir = false;
  try {
    isDir = statSync(root).isDirectory();
  } catch {
    // Reported below.
  }
  if (!isDir) throw new UsageError(`"${root}" is not a folder.`);

  const defaults = defaultPaths(root);
  const paths: RegistryPaths = {
    root,
    indexPath: stringFlag(args, 'out') ?? defaults.indexPath,
    cataloguePath: stringFlag(args, 'catalogue') ?? defaults.cataloguePath,
  };
  const build = buildRegistry(paths);

  for (const w of build.warnings) {
    for (const warning of w.warnings) io.err(`${w.file}: warning: ${warning}`);
  }
  if (build.problems.length > 0) {
    for (const p of build.problems) {
      io.err(`${p.file}: ${plural(p.errors.length, 'problem')}`);
      io.err(indent(formatIssues(p.errors)));
    }
    io.err(
      `Not writing the index: ${plural(build.problems.length, 'file')} in ${root} need fixing first.`,
    );
    return EXIT.problems;
  }

  const outputs: Array<[string, string]> = [
    [paths.indexPath, build.indexText],
    [paths.cataloguePath, build.catalogueText],
  ];
  const command = `pnpm hasta-pack index ${root.split(path.sep).join('/')}`;
  if (args.flags.check === true) {
    const stale = outputs.filter(([file, text]) => readIfExists(file) !== text);
    for (const [file] of stale) io.err(`${file} is out of date. Run "${command}" and commit it.`);
    if (stale.length > 0) return EXIT.problems;
    io.out(`The index and catalogue are up to date (${plural(build.index.packs.length, 'pack')}).`);
    return EXIT.ok;
  }
  for (const [file, text] of outputs) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text, 'utf8');
    io.out(`wrote  ${file}`);
  }
  io.out(`Indexed ${plural(build.index.packs.length, 'pack')}.`);
  return EXIT.ok;
}
