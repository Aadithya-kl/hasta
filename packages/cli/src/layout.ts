/**
 * The "standard layout" check: a file must be byte-for-byte what the serializer would
 * write for its content. Keeping files in one layout means a pull request that changes
 * one gesture shows a small diff instead of a reformatted file.
 */
import type { PackIssue } from '@hasta/pack';

export function layoutIssue(text: string, expected: string): PackIssue | null {
  if (text === expected) return null;
  // Windows editors and git settings can turn line endings into CRLF. Say so, because the
  // file looks identical in an editor.
  const hint = text.includes('\r\n')
    ? ' The file has Windows (CRLF) line endings; Hasta files use LF.'
    : '';
  return {
    path: '',
    message: `The file is not in the standard layout, which keeps pull request diffs small.${hint} Run "pnpm hasta-pack fmt <file>" to fix it.`,
  };
}
