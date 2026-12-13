/**
 * A tiny command-line argument parser.
 *
 * hasta-pack has four commands and a handful of flags, so a dependency would be more code
 * to review than this file. Rules:
 *   - the first word that does not start with `-` is the command;
 *   - `--flag` is a boolean, `--flag value` or `--flag=value` takes a value when the flag
 *     is declared as taking one;
 *   - `--` ends the options, so a file called `--odd.hasta` can still be passed;
 *   - unknown flags are an error rather than silently ignored.
 */

export interface FlagSpec {
  /** True if the flag needs a value (`--out file`). */
  value: boolean;
}

export type FlagSpecs = Readonly<Record<string, FlagSpec>>;

export interface ParsedArgs {
  command: string | null;
  positionals: string[];
  flags: Record<string, string | true>;
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

/** Flags every command accepts. */
export const GLOBAL_FLAGS: FlagSpecs = {
  help: { value: false },
  version: { value: false },
};

/**
 * Split argv into a command, positional arguments and flags.
 * `specs` lists the flags that are allowed (merged with GLOBAL_FLAGS).
 */
export function parseArgs(argv: readonly string[], specs: FlagSpecs = {}): ParsedArgs {
  const allowed: FlagSpecs = { ...GLOBAL_FLAGS, ...specs };
  const result: ParsedArgs = { command: null, positionals: [], flags: {} };
  let optionsEnded = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!optionsEnded && arg === '--') {
      optionsEnded = true;
      continue;
    }
    if (!optionsEnded && arg.startsWith('-') && arg !== '-') {
      if (arg === '-h') {
        result.flags.help = true;
        continue;
      }
      if (arg === '-v') {
        result.flags.version = true;
        continue;
      }
      if (!arg.startsWith('--')) {
        throw new UsageError(`Unknown option "${arg}". Run "hasta-pack --help" for the list.`);
      }
      const eq = arg.indexOf('=');
      const name = arg.slice(2, eq === -1 ? undefined : eq);
      const spec = allowed[name];
      if (!spec) {
        throw new UsageError(`Unknown option "--${name}". Run "hasta-pack --help" for the list.`);
      }
      if (!spec.value) {
        if (eq !== -1) throw new UsageError(`The option "--${name}" does not take a value.`);
        result.flags[name] = true;
        continue;
      }
      const value = eq !== -1 ? arg.slice(eq + 1) : argv[++i];
      if (value === undefined || value === '') {
        throw new UsageError(`The option "--${name}" needs a value, for example --${name}=FILE.`);
      }
      result.flags[name] = value;
      continue;
    }
    if (result.command === null && !optionsEnded) {
      result.command = arg;
    } else {
      result.positionals.push(arg);
    }
  }
  return result;
}

/** Read a string flag, or undefined when it was not given. */
export function stringFlag(args: ParsedArgs, name: string): string | undefined {
  const value = args.flags[name];
  return typeof value === 'string' ? value : undefined;
}
