/**
 * Runs the real executable in a child process, the way `pnpm hasta-pack` does. This is
 * the test that proves Node's type stripping plus bin/resolve-ts.mjs can load the
 * workspace TypeScript on each CI platform (Windows, macOS, Linux).
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { terminalSafe } from './io';

const BIN = fileURLToPath(new URL('../bin/hasta-pack.mjs', import.meta.url));
const EXAMPLE = fileURLToPath(
  new URL('../../../packs/examples/one-hand-presenter.hasta', import.meta.url),
);

function hastaPack(...args: string[]) {
  return spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8' });
}

describe('bin/hasta-pack.mjs', () => {
  it('starts and prints the version', () => {
    const result = hastaPack('--version');
    // Some Node 22 releases warn that type stripping is experimental; that is harmless.
    const stderr = result.stderr
      .split('\n')
      .filter((line) => line && !/ExperimentalWarning|--trace-warnings/.test(line));
    expect(stderr).toEqual([]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^hasta-pack \d+\.\d+\.\d+ \(pack format 1\)\n$/);
  });

  it('validates a real pack and returns exit codes', () => {
    expect(hastaPack('validate', EXAMPLE).status).toBe(0);
    expect(hastaPack('validate', 'no-such-file.hasta').status).toBe(2);
  });
});

describe('terminal output', () => {
  it('neutralises control characters from untrusted text', () => {
    expect(terminalSafe('Fist\u001b[2J\u0007 ok\tnext\nline')).toBe('Fist?[2J? ok\tnext\nline');
  });
});
