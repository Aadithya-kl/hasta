import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cFloat, cIdentifier, cString } from './c-header';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

describe('C literals', () => {
  it('writes the shortest float literal that reads back exactly', () => {
    expect(cFloat(0)).toBe('0.0f');
    expect(cFloat(-0)).toBe('0.0f');
    expect(cFloat(3)).toBe('3.0f');
    expect(cFloat(-0.1506)).toBe('-0.1506f');
    expect(cFloat(300)).toBe('300.0f');
    expect(cFloat(1e-7)).toBe('1e-7f');
    for (const v of [0.1, 1 / 3, Math.PI, 123456.789, -2.5e-12]) {
      const text = cFloat(v);
      expect(text).toMatch(/^-?\d+(\.\d+)?(e[+-]\d+)?f$/);
      expect(text.includes('.') || text.includes('e')).toBe(true);
      expect(Math.fround(Number(text.slice(0, -1)))).toBe(Math.fround(v));
    }
    expect(() => cFloat(Infinity)).toThrow();
    expect(() => cFloat(NaN)).toThrow();
  });

  it('escapes strings safely', () => {
    expect(cString(null)).toBe('NULL');
    expect(cString('Swipe left')).toBe('"Swipe left"');
    expect(cString('a "b" \\ c')).toBe('"a \\"b\\" \\\\ c"');
    // No trigraphs, and octal escapes cannot swallow the digit that follows.
    expect(cString('??=')).toBe('"\\?\\?="');
    expect(cString('é1')).toBe('"\\303\\2511"');
    expect(cString('line\nbreak')).toBe('"line\\012break"');
  });

  it('makes C identifiers', () => {
    expect(cIdentifier('one-hand-presenter')).toBe('one_hand_presenter');
    expect(cIdentifier('3d-pack')).toBe('p_3d_pack');
    expect(cIdentifier('---')).toBe('pack');
  });
});

describe('pnpm embedded:export', () => {
  // Run exactly the command in package.json, so the documented CLI keeps working.
  const script = JSON.parse(readFileSync(ROOT + 'package.json', 'utf8')).scripts[
    'embedded:export'
  ] as string;
  const [command, ...args] = script.split(' ');
  const run = (...extra: string[]) =>
    spawnSync(command === 'node' ? process.execPath : command!, [...args, ...extra], {
      cwd: ROOT,
      encoding: 'utf8',
    });

  it('exports the presenter pack exactly like the committed demo header', () => {
    const result = run('packs/examples/one-hand-presenter.hasta', '--name', 'presenter');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      readFileSync(ROOT + 'embedded/examples/desktop-demo/presenter_pack.h', 'utf8'),
    );
  });

  it('refuses a file that is not a valid pack', () => {
    const result = run('package.json');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('is not a valid pack');
  });
});
