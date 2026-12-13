// Run Vitest with environment variables set, the same way on Windows, macOS and Linux
// (`FOO=1 vitest` only works in Unix shells).
//
//   node scripts/vitest-with-env.mjs HASTA_WRITE_EXAMPLES=1 -- scripts/example-packs.test.ts
import { startVitest } from 'vitest/node';

const split = process.argv.indexOf('--');
const assignments = process.argv.slice(2, split === -1 ? undefined : split);
const files = split === -1 ? [] : process.argv.slice(split + 1);

for (const pair of assignments) {
  const eq = pair.indexOf('=');
  if (eq < 1) throw new Error(`Expected NAME=value, got "${pair}"`);
  process.env[pair.slice(0, eq)] = pair.slice(eq + 1);
}

const vitest = await startVitest('test', files, { run: true });
await vitest?.close();
process.exitCode = process.exitCode ?? (vitest?.state.getCountOfFailedTests() ? 1 : 0);
