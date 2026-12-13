/**
 * Reading Hasta files from disk and checking them, shared by every command.
 *
 * Two kinds of file are understood:
 *   - `.hasta` gesture packs (RFC 0001), and
 *   - `.hasta-contrib` Commons contribution bundles (RFC 0003).
 * The kind is decided by the file extension, so a bundle is never mistaken for a pack.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  CONTRIB_EXTENSION,
  MAX_PACK_BYTES,
  parseContribution,
  parsePack,
  serializeContribution,
  serializePack,
  type ContributionBundle,
  type Pack,
  type PackIssue,
} from '@hasta/pack';
import { PACK_EXTENSION } from './files';
import { layoutIssue } from './layout';
import { registryIssues, registryWarnings } from './registry-rules';

export type HastaFileKind = 'pack' | 'contrib';

/** Which kind of Hasta file this is, by extension, or null for anything else. */
export function hastaFileKind(file: string): HastaFileKind | null {
  const ext = path.extname(file).toLowerCase();
  if (ext === PACK_EXTENSION) return 'pack';
  if (ext === CONTRIB_EXTENSION) return 'contrib';
  return null;
}

export function isHastaFile(file: string): boolean {
  return hastaFileKind(file) !== null;
}

export interface LoadedFile {
  file: string;
  /** The exact bytes, for the checksum and size. */
  bytes: Uint8Array;
  text: string;
}

/** Read a file, refusing oversized ones before loading them into memory. */
export function loadFile(file: string): LoadedFile | { file: string; error: string } {
  try {
    // Packs and bundles share the 5 MiB limit.
    if (statSync(file).size > MAX_PACK_BYTES) {
      return { file, error: 'The file is larger than 5 MB, which is too big for a Hasta file.' };
    }
    const bytes = readFileSync(file);
    return { file, bytes, text: bytes.toString('utf8') };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const reason =
      code === 'EISDIR'
        ? 'it is a folder'
        : code === 'EACCES' || code === 'EPERM'
          ? 'permission denied'
          : code === 'ENOENT'
            ? 'it does not exist'
            : (code ?? 'unknown error');
    return { file, error: `Cannot read the file (${reason}).` };
  }
}

export interface CheckOptions {
  /** Where the file sits in packs/community; turns on the registry rules (packs only). */
  place?: { author: string; fileId: string } | null;
  /** Also require the standard layout (implied by `place`). */
  canonical?: boolean;
}

export interface PackCheck {
  kind: 'pack';
  /** The parsed pack, or null when it is not valid. */
  pack: Pack | null;
  errors: PackIssue[];
  warnings: string[];
}

export interface ContribCheck {
  kind: 'contrib';
  bundle: ContributionBundle | null;
  errors: PackIssue[];
  warnings: string[];
}

/** Check pack text against the format and, if asked, the registry rules. Never throws. */
export function checkPackText(text: string, options: CheckOptions = {}): PackCheck {
  const result = parsePack(text);
  if (!result.ok) return { kind: 'pack', pack: null, errors: result.errors, warnings: [] };
  const { pack } = result;
  if (options.place) {
    return {
      kind: 'pack',
      pack,
      errors: registryIssues(options.place, pack, text),
      warnings: registryWarnings(pack),
    };
  }
  const layout = options.canonical ? layoutIssue(text, serializePack(pack)) : null;
  return { kind: 'pack', pack, errors: layout ? [layout] : [], warnings: [] };
}

/**
 * Check contribution bundle text. Unknown concepts are warnings, not errors: a bundle
 * made by a newer Studio may use words this version does not know yet (RFC 0003).
 */
export function checkContribText(text: string, options: CheckOptions = {}): ContribCheck {
  const result = parseContribution(text);
  if (!result.ok) return { kind: 'contrib', bundle: null, errors: result.errors, warnings: [] };
  const layout = options.canonical ? layoutIssue(text, serializeContribution(result.bundle)) : null;
  return {
    kind: 'contrib',
    bundle: result.bundle,
    errors: layout ? [layout] : [],
    warnings: result.warnings,
  };
}

/** Check a file's text according to its kind. Files of no known kind are treated as packs. */
export function checkText(
  file: string,
  text: string,
  options: CheckOptions = {},
): PackCheck | ContribCheck {
  return hastaFileKind(file) === 'contrib'
    ? checkContribText(text, options)
    : checkPackText(text, options);
}
