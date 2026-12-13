import { describe, expect, it } from 'vitest';
import { parseArgs, stringFlag, UsageError } from './args';

const SPECS = { registry: { value: false }, out: { value: true } } as const;

describe('parseArgs', () => {
  it('splits the command, files and flags', () => {
    const args = parseArgs(['validate', '--registry', 'a.hasta', 'b'], SPECS);
    expect(args).toEqual({
      command: 'validate',
      positionals: ['a.hasta', 'b'],
      flags: { registry: true },
    });
  });

  it('reads values written as --flag value and --flag=value', () => {
    expect(stringFlag(parseArgs(['index', '--out', 'x.json'], SPECS), 'out')).toBe('x.json');
    expect(stringFlag(parseArgs(['index', '--out=x.json'], SPECS), 'out')).toBe('x.json');
  });

  it('understands -h, -v and --', () => {
    expect(parseArgs(['-h']).flags.help).toBe(true);
    expect(parseArgs(['-v']).flags.version).toBe(true);
    expect(parseArgs(['fmt', '--', '--odd.hasta']).positionals).toEqual(['--odd.hasta']);
  });

  it('refuses unknown options and missing values with a readable message', () => {
    expect(() => parseArgs(['validate', '--registy'], SPECS)).toThrow(UsageError);
    expect(() => parseArgs(['validate', '--registy'], SPECS)).toThrow(/Unknown option "--registy"/);
    expect(() => parseArgs(['index', '--out'], SPECS)).toThrow(/needs a value/);
    expect(() => parseArgs(['validate', '--registry=yes'], SPECS)).toThrow(/does not take a value/);
    expect(() => parseArgs(['-x'])).toThrow(/Unknown option "-x"/);
  });
});
