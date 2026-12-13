/** How commands talk to the outside world, so tests can capture the output. */
export interface Io {
  /** Normal output (stdout). */
  out(text: string): void;
  /** Problems and usage errors (stderr). */
  err(text: string): void;
}

/**
 * Exit codes, documented in `hasta-pack --help`:
 *   0  everything is fine;
 *   1  a pack has problems, or generated files are out of date;
 *   2  the command was used wrongly (unknown option, missing file, unreadable file).
 */
export const EXIT = { ok: 0, problems: 1, usage: 2 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/**
 * Replace control characters (except tab and newline) with "?". Pack text comes from
 * strangers, and a reviewer running `hasta-pack info` on a pull request should not have
 * their terminal driven by escape sequences hidden in a gesture label.
 */
export function terminalSafe(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '?');
}

export const consoleIo: Io = {
  out: (text) => void process.stdout.write(terminalSafe(text) + '\n'),
  err: (text) => void process.stderr.write(terminalSafe(text) + '\n'),
};

/** An Io that remembers everything, for tests. */
export function memoryIo(): Io & { stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    out: (text) => void stdout.push(text),
    err: (text) => void stderr.push(text),
  };
}
