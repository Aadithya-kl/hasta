/**
 * Export a .hasta pack as a C header for hasta-lite.
 *
 *   pnpm -s embedded:export <pack.hasta> [--name <prefix>] [--out <file.h>]
 *
 * Without --out the header goes to standard output. `-s` stops pnpm from printing its
 * own banner into the file. The pack is read with @hasta/pack's parsePack(), so a broken
 * or unsafe file is refused with the same readable errors Studio shows.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parsePack } from '@hasta/pack';
import { packToCHeader } from './c-header';

function usage(message: string): never {
  console.error(message);
  console.error('Usage: pnpm -s embedded:export <pack.hasta> [--name <prefix>] [--out <file.h>]');
  process.exit(2);
}

function main(argv: readonly string[]): void {
  let input: string | undefined;
  let name: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === '--name' || arg === '--out') {
      const value = argv[++i];
      if (!value) usage(`${arg} needs a value.`);
      if (arg === '--name') name = value;
      else out = value;
    } else if (arg.startsWith('-')) {
      usage(`Unknown option ${arg}.`);
    } else if (input === undefined) {
      input = arg;
    } else {
      usage('Give exactly one pack file.');
    }
  }
  if (!input) usage('Give a pack file.');

  const result = parsePack(readFileSync(input, 'utf8'));
  if (!result.ok) {
    console.error(`${input} is not a valid pack:`);
    for (const e of result.errors) console.error(`  ${e.path || '(file)'}: ${e.message}`);
    process.exit(1);
  }
  const header = packToCHeader(result.pack, { name, source: basename(input) });
  if (out) writeFileSync(out, header);
  else process.stdout.write(header);
}

main(process.argv.slice(2));
