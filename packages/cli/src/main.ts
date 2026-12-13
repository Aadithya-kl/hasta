/**
 * The `hasta-pack` command: argument handling, help text and dispatch to the commands.
 * Every command returns an exit code instead of calling process.exit(), so it can be
 * tested and so pending output is always flushed.
 */
import { CURRENT_SCHEMA_VERSION } from '@hasta/pack';
import packageJson from '../package.json' with { type: 'json' };
import { UsageError, parseArgs, type FlagSpecs, type ParsedArgs } from './args';
import { FMT_FLAGS, runFmt } from './commands/fmt';
import { INDEX_FLAGS, runIndex } from './commands/index-command';
import { runInfo } from './commands/info';
import { VALIDATE_FLAGS, runValidate } from './commands/validate';
import { EXIT, consoleIo, type Io } from './io';

interface Command {
  flags: FlagSpecs;
  run: (args: ParsedArgs, io: Io) => number;
  help: string;
}

const COMMANDS: Record<string, Command> = {
  validate: {
    flags: VALIDATE_FLAGS,
    run: runValidate,
    help: `hasta-pack validate <files or folders...> [--canonical] [--registry]

Check gesture packs (.hasta) and Commons contribution bundles (.hasta-contrib).
Folders are searched for both kinds of file.

  --canonical   Also require the standard layout that "hasta-pack fmt" writes.
  --registry    Apply the community registry rules (docs/rfcs/0002-pack-registry.md):
                the file is packs/community/<author>/<pack-id>.hasta, the licence is
                one of CC-BY-4.0, CC-BY-SA-4.0, CC0-1.0 or Apache-2.0, and the file is
                in the standard layout.

Example: pnpm hasta-pack validate --registry packs/community`,
  },
  fmt: {
    flags: FMT_FLAGS,
    run: runFmt,
    help: `hasta-pack fmt <files or folders...> [--check]

Rewrite packs and bundles in the standard layout (the same text Studio saves), so
pull request diffs stay small. The meaning of the file never changes.

  --check   Change nothing; fail if any file would be rewritten.`,
  },
  info: {
    flags: {},
    run: runInfo,
    help: `hasta-pack info <files...>

Describe a pack (author, licence, gestures, bindings, activation) or a contribution
bundle (id, licence, samples per concept) in plain English. Never prints landmark numbers.`,
  },
  index: {
    flags: INDEX_FLAGS,
    run: runIndex,
    help: `hasta-pack index <registry folder> [--out FILE] [--catalogue FILE] [--check]

Build the registry index (JSON) and catalogue (Markdown) from every pack in the folder.
Both are deterministic, so the same packs always give the same files.

  --out FILE        Where to write the index (default: index.json next to the folder).
  --catalogue FILE  Where to write the catalogue (default: CATALOGUE.md next to the folder).
  --check           Write nothing; fail if either file is missing or out of date.

Example: pnpm hasta-pack index packs/community`,
  },
};

export const VERSION = packageJson.version;

const GENERAL_HELP = `hasta-pack ${VERSION}: tools for Hasta gesture packs.

Usage: hasta-pack <command> [options]

Commands:
  validate   Check packs and contribution bundles, optionally with the registry rules.
  fmt        Rewrite files in the standard layout.
  info       Describe a pack or bundle in plain English.
  index      Build packs/index.json and packs/CATALOGUE.md from the registry.

Options:
  -h, --help      Show help (also "hasta-pack <command> --help").
  -v, --version   Show the version.

Exit codes:
  0  Everything is fine.
  1  A file has problems, or the index or catalogue is out of date.
  2  The command was used wrongly: unknown command or option, or a missing file.

From the Hasta repository, run it as "pnpm hasta-pack <command>".`;

/** The command name: the first argument that is not an option. */
function findCommand(argv: readonly string[]): string | undefined {
  return argv.find((arg) => !arg.startsWith('-'));
}

/** Run the CLI with the given arguments and return the exit code. */
export async function main(argv: readonly string[], io: Io = consoleIo): Promise<number> {
  try {
    const name = findCommand(argv);
    const command = name === undefined ? undefined : COMMANDS[name];
    if (name !== undefined && !command) {
      throw new UsageError(
        `Unknown command "${name}". The commands are: ${Object.keys(COMMANDS).join(', ')}.`,
      );
    }
    const args = parseArgs(argv, command?.flags);
    if (args.flags.version === true) {
      io.out(`hasta-pack ${VERSION} (pack format ${CURRENT_SCHEMA_VERSION})`);
      return EXIT.ok;
    }
    if (!command || args.flags.help === true) {
      io.out(command ? command.help : GENERAL_HELP);
      return command || args.flags.help === true ? EXIT.ok : EXIT.usage;
    }
    return command.run(args, io);
  } catch (error) {
    if (error instanceof UsageError) {
      io.err(error.message);
      return EXIT.usage;
    }
    throw error;
  }
}
