/**
 * File system helpers shared by the commands.
 *
 * Everything goes through node:path so the CLI behaves the same with Windows paths
 * (`packs\community\alice\x.hasta`) and POSIX paths. Paths written into generated files
 * always use `/`, so the output does not depend on the computer that made it.
 */
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { UsageError } from './args';

export const PACK_EXTENSION = '.hasta';

/** Every file under `dir`, recursively, in a stable order. Skips node_modules and .git. */
export function listFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  // Sort by plain code units rather than localeCompare: the order must be the same on
  // every machine, whatever its language settings.
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      out.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Expand command-line inputs into files. A file is kept as given; a directory becomes
 * every file inside it that `keep` accepts. A missing path is a usage error, because a
 * typo should never look like "0 packs checked, all fine".
 */
export function expandInputs(inputs: readonly string[], keep: (file: string) => boolean): string[] {
  const files: string[] = [];
  for (const input of inputs) {
    let stats;
    try {
      stats = statSync(input);
    } catch {
      throw new UsageError(`Cannot find "${input}". Check the path and try again.`);
    }
    if (stats.isDirectory()) {
      files.push(...listFilesRecursive(input).filter(keep));
    } else {
      files.push(input);
    }
  }
  return [...new Set(files)];
}

/**
 * Split a path into its folder and file names. path.resolve() turns `/` into `\` on
 * Windows, so splitting on the platform separator covers both spellings there.
 */
export function pathSegments(file: string): string[] {
  return path
    .resolve(file)
    .split(path.sep)
    .filter((s) => s.length > 0);
}

/** A relative path with `/` separators, for generated files and links. */
export function toPosixRelative(from: string, to: string): string {
  return path.relative(from, to).split(path.sep).join('/');
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
