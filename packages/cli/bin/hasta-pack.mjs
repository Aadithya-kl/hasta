#!/usr/bin/env node
// Entry point for the `hasta-pack` command.
//
// Like every Hasta package, the CLI is TypeScript source with no build step. Node 22.18
// and later strip TypeScript types by themselves, so this file only has to:
//   1. check that the running Node can do that, with a clear message if not;
//   2. register resolve-ts.mjs so extensionless imports between workspace packages work;
//   3. run src/main.ts and turn its result into the process exit code.
// It is plain JavaScript so it starts the same way from `node`, `pnpm` or an npm-style
// bin shim on Windows, without a shell.
import { register } from 'node:module';

if (!process.features.typescript) {
  console.error(
    `hasta-pack needs Node.js 22.18 or newer, which can run TypeScript directly (this is Node ${process.versions.node}).`,
  );
  process.exit(2);
}

register('./resolve-ts.mjs', import.meta.url);

const { main } = await import('../src/main.ts');
process.exitCode = await main(process.argv.slice(2));
