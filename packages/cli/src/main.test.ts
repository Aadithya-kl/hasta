import { describe, expect, it } from 'vitest';
import { memoryIo } from './io';
import { main, VERSION } from './main';

async function run(argv: string[]) {
  const io = memoryIo();
  const code = await main(argv, io);
  return { code, out: io.stdout.join('\n'), err: io.stderr.join('\n') };
}

describe('hasta-pack', () => {
  it('prints help and documents the exit codes', async () => {
    const { code, out } = await run(['--help']);
    expect(code).toBe(0);
    expect(out).toMatch(/Exit codes:/);
    for (const command of ['validate', 'fmt', 'info', 'index']) expect(out).toContain(command);
  });

  it('prints help for one command', async () => {
    const { code, out } = await run(['index', '--help']);
    expect(code).toBe(0);
    expect(out).toMatch(/^hasta-pack index <registry folder>/);
  });

  it('prints the version', async () => {
    expect((await run(['--version'])).out).toBe(`hasta-pack ${VERSION} (pack format 1)`);
  });

  it('shows help and exits 2 without a command', async () => {
    const { code, out } = await run([]);
    expect(code).toBe(2);
    expect(out).toMatch(/Usage:/);
  });

  it('exits 2 for unknown commands and options, with a readable message', async () => {
    expect(await run(['check'])).toMatchObject({
      code: 2,
      err: expect.stringMatching(/Unknown command "check"/),
    });
    expect(await run(['validate', '--fast', 'x'])).toMatchObject({ code: 2 });
    expect(await run(['validate', 'no/such/file.hasta'])).toMatchObject({
      code: 2,
      err: expect.stringMatching(/Cannot find/),
    });
  });
});
