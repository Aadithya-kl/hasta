/**
 * Rules for packs in the community registry, `packs/community/<author>/<pack-id>.hasta`
 * (RFC 0002). They add to the format rules in @hasta/pack; they never change them, so a
 * pack that passes here is still an ordinary version 1 pack that Studio can import.
 */
import { serializePack, type Pack, type PackIssue } from '@hasta/pack';
import { PACK_EXTENSION } from './files';
import { layoutIssue } from './layout';

/**
 * Licences a registry pack may use. All are open licences that allow sharing and
 * remixing; CC-BY-4.0 is the default from RFC 0001.
 */
export const ALLOWED_LICENCES: readonly string[] = [
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'CC0-1.0',
  'Apache-2.0',
];

/**
 * An author handle is the GitHub username of the person who submits the pack, in
 * lowercase: 1 to 39 letters, digits or single dashes, not starting or ending with a dash.
 * `hasta` is reserved for packs maintained by the project.
 */
export const AUTHOR_HANDLE_PATTERN = /^[a-z0-9](?:-?[a-z0-9])*$/;
export const AUTHOR_HANDLE_MAX = 39;

/** The folders that hold the registry, relative to the repository root. */
export const COMMUNITY_DIR = ['packs', 'community'] as const;

/** Where a file sits inside packs/community, and what that means. */
export type CommunityPlace =
  | { kind: 'pack'; author: string; fileId: string; segments: string[] }
  | { kind: 'ignored' }
  | { kind: 'misplaced'; message: string };

/**
 * Classify a file by its path relative to packs/community, given as folder and file
 * names (`['alice', 'swipe-deck.hasta']`).
 */
export function classifyCommunityPath(segments: readonly string[]): CommunityPlace {
  const name = segments[segments.length - 1] ?? '';
  const isPack = name.toLowerCase().endsWith(PACK_EXTENSION);
  // Dotfiles (.gitkeep, .DS_Store) are never packs and never published.
  if (name.startsWith('.')) return { kind: 'ignored' };

  if (segments.length === 1) {
    if (isPack) {
      return {
        kind: 'misplaced',
        message:
          'Packs go in a folder named after your GitHub username: packs/community/<author>/<pack-id>.hasta',
      };
    }
    // README.md and other notes about the registry itself.
    if (name.toLowerCase().endsWith('.md')) return { kind: 'ignored' };
    return {
      kind: 'misplaced',
      message: 'Only README files and author folders belong directly in packs/community.',
    };
  }
  if (segments.length > 2) {
    return {
      kind: 'misplaced',
      message:
        'Packs go directly in the author folder (packs/community/<author>/<pack-id>.hasta), not in sub-folders.',
    };
  }
  if (!isPack) {
    return {
      kind: 'misplaced',
      message: 'Only .hasta pack files belong in an author folder.',
    };
  }
  return {
    kind: 'pack',
    author: segments[0]!,
    fileId: name.slice(0, -PACK_EXTENSION.length),
    segments: [...segments],
  };
}

/**
 * Find the part of a path after `packs/community/`, or null if the file is not inside a
 * `packs/community` folder. Takes the last match, so a checkout that itself lives in a
 * folder called packs/community still works.
 */
export function segmentsInsideCommunity(segments: readonly string[]): string[] | null {
  for (let i = segments.length - 2; i >= 0; i--) {
    if (segments[i] === COMMUNITY_DIR[0] && segments[i + 1] === COMMUNITY_DIR[1]) {
      return segments.slice(i + 2);
    }
  }
  return null;
}

export function isValidAuthorHandle(handle: string): boolean {
  return handle.length <= AUTHOR_HANDLE_MAX && AUTHOR_HANDLE_PATTERN.test(handle);
}

/** The registry-wide name of a pack: `author/pack-id`. */
export function namespacedId(author: string, packId: string): string {
  return `${author}/${packId}`;
}

/**
 * Check a valid pack against the registry rules. `place` is where its file sits and
 * `text` is the exact file content (needed for the canonical-format check).
 */
export function registryIssues(
  place: { author: string; fileId: string },
  pack: Pack,
  text: string,
): PackIssue[] {
  const issues: PackIssue[] = [];

  if (!isValidAuthorHandle(place.author)) {
    issues.push({
      path: '',
      message: `The folder "${place.author}" is not a valid author handle. Use your GitHub username in lowercase (letters, numbers and single dashes, at most ${AUTHOR_HANDLE_MAX} characters).`,
    });
  }
  if (place.fileId !== pack.id) {
    issues.push({
      path: 'id',
      message: `the file name must match the pack id: rename the file to "${pack.id}${PACK_EXTENSION}", or change "id" to "${place.fileId}".`,
    });
  }
  if (!ALLOWED_LICENCES.includes(pack.license)) {
    issues.push({
      path: 'license',
      message: `"${pack.license}" is not accepted in the registry. Choose one of ${ALLOWED_LICENCES.join(', ')}.`,
    });
  }
  const layout = layoutIssue(text, serializePack(pack));
  if (layout) issues.push(layout);
  return issues;
}

// A rough e-mail pattern. Good enough to remind a reviewer, not to prove anything.
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

/**
 * Things a reviewer should look at but that are not errors: the author may well want to
 * publish a contact address. RFC 0002 leaves personal data in free text to the author.
 */
export function registryWarnings(pack: Pack): string[] {
  const warnings: string[] = [];
  const fields: Array<[string, string | undefined]> = [
    ['name', pack.name],
    ['description', pack.description],
    ['author → name', pack.author.name],
    ['notes', pack.notes],
  ];
  for (const [field, value] of fields) {
    if (value && EMAIL.test(value)) {
      warnings.push(
        `${field} contains what looks like an e-mail address. It will be public; remove it unless you want that.`,
      );
    }
  }
  return warnings;
}
