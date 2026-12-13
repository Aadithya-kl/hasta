import path from 'node:path';
import { serializeContribution } from '@hasta/pack';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../args';
import { memoryIo } from '../io';
import { sampleBundle, sampleBundleText, samplePackText, tempDir, writeTree } from '../testing';
import { runValidate, validateFile, validateInputs, VALIDATE_FLAGS } from './validate';

function run(argv: string[]) {
  const io = memoryIo();
  const code = runValidate(parseArgs(['validate', ...argv], VALIDATE_FLAGS), io);
  return { code, out: io.stdout.join('\n'), err: io.stderr.join('\n') };
}

describe('validate: packs', () => {
  it('accepts valid packs and searches folders', () => {
    const root = tempDir();
    writeTree(root, {
      'a.hasta': samplePackText('a'),
      'sub/b.hasta': samplePackText('b'),
      'notes.txt': 'hi',
    });
    const results = validateInputs([root]);
    expect(results.map((r) => path.basename(r.file))).toEqual(['a.hasta', 'b.hasta']);
    expect(results.every((r) => r.errors.length === 0)).toBe(true);
    expect(run([root]).code).toBe(0);
  });

  it('reports broken files by name with readable messages, and exits 1', () => {
    const root = tempDir();
    const bad = JSON.parse(samplePackText()) as Record<string, any>;
    bad.gestures[0].threshold = 1.4;
    writeTree(root, {
      'broken.hasta': '{ "schemaVersion": 1, ',
      'wrong.hasta': JSON.stringify(bad),
    });
    const { code, err } = run([root]);
    expect(code).toBe(1);
    expect(err).toContain(`${path.join(root, 'broken.hasta')}: 1 problem`);
    expect(err).toMatch(/cut off|not valid JSON/);
    expect(err).toContain('gestures[0] ("Fist") → threshold: must be at most 1 (found 1.4)');
    expect(err).toMatch(/2 with problems/);
  });

  it('accepts non-canonical files unless --canonical is given', () => {
    const root = tempDir();
    writeTree(root, { 'a.hasta': JSON.stringify(JSON.parse(samplePackText('a'))) });
    expect(run([root]).code).toBe(0);
    const strict = run(['--canonical', root]);
    expect(strict.code).toBe(1);
    expect(strict.err).toMatch(/standard layout/);
  });

  it('treats a missing path as a usage error and an empty folder as a problem', () => {
    expect(() => run(['does-not-exist.hasta'])).toThrow(/Cannot find/);
    expect(run([tempDir()]).code).toBe(1);
  });
});

describe('validate --registry', () => {
  function registry(files: Record<string, string>): string {
    const root = tempDir();
    writeTree(root, files);
    return path.join(root, 'packs', 'community');
  }

  it('accepts a correct registry and ignores the README', () => {
    const dir = registry({
      'packs/community/README.md': '# Community',
      'packs/community/alice/test-pack.hasta': samplePackText(),
    });
    const { code, out } = run(['--registry', dir]);
    expect(code).toBe(0);
    expect(out).toMatch(/Checked 1 file against the format and the registry rules/);
  });

  it('reports misplaced, misnamed, non-canonical and badly licensed packs', () => {
    const dir = registry({
      'packs/community/loose.hasta': samplePackText('loose'),
      'packs/community/alice/other-name.hasta': samplePackText(),
      'packs/community/alice/flat.hasta': JSON.stringify(JSON.parse(samplePackText('flat'))),
      'packs/community/alice/nc.hasta': samplePackText('nc', { license: 'CC-BY-NC-4.0' }),
      'packs/community/alice/stray.json': '{}',
      'packs/community/Bob/test-pack.hasta': samplePackText(),
    });
    const results = validateInputs([dir], { registry: true });
    const byName = Object.fromEntries(
      results.map((r) => [path.relative(dir, r.file).split(path.sep).join('/'), r.errors]),
    );
    expect(byName['loose.hasta']![0]!.message).toMatch(/folder named after your GitHub username/);
    expect(byName['alice/other-name.hasta']![0]!.message).toMatch(/must match the pack id/);
    expect(byName['alice/flat.hasta']![0]!.message).toMatch(/standard layout/);
    expect(byName['alice/nc.hasta']![0]!.path).toBe('license');
    expect(byName['alice/stray.json']![0]!.message).toMatch(/Only .hasta pack files/);
    expect(byName['Bob/test-pack.hasta']![0]!.message).toMatch(/not a valid author handle/);
    expect(run(['--registry', dir]).code).toBe(1);
  });

  it('refuses a pack outside packs/community', () => {
    const root = tempDir();
    writeTree(root, { 'elsewhere/test-pack.hasta': samplePackText() });
    const result = validateFile(path.join(root, 'elsewhere', 'test-pack.hasta'), {
      registry: true,
    });
    expect(result!.errors[0]!.message).toMatch(/inside packs\/community/);
  });

  it('is fine with an empty registry', () => {
    const dir = registry({ 'packs/community/README.md': '# Community' });
    expect(run(['--registry', dir]).code).toBe(0);
  });
});

describe('validate: contribution bundles', () => {
  it('accepts a valid bundle', () => {
    const root = tempDir();
    writeTree(root, { 'c.hasta-contrib': sampleBundleText() });
    const { code, out } = run([root]);
    expect(code).toBe(0);
    expect(out).toContain('ok  ');
  });

  it('reports a broken bundle readably', () => {
    const root = tempDir();
    const bad = JSON.parse(sampleBundleText()) as Record<string, unknown>;
    bad.recordedAt = '2026-12-13';
    writeTree(root, { 'c.hasta-contrib': JSON.stringify(bad, null, 2) });
    const { code, err } = run([root]);
    expect(code).toBe(1);
    expect(err).toContain('recordedAt: is not a known field');
  });

  it('prints unknown concepts as warnings without failing', () => {
    const root = tempDir();
    const bundle = sampleBundle();
    bundle.samples[0]!.concept = 'snap';
    writeTree(root, { 'c.hasta-contrib': serializeContribution(bundle) });
    const { code, err } = run([root]);
    expect(code).toBe(0);
    expect(err).toMatch(/warning: "snap"/);
  });

  it('checks the standard layout with --canonical', () => {
    const root = tempDir();
    writeTree(root, { 'c.hasta-contrib': JSON.stringify(JSON.parse(sampleBundleText())) });
    expect(run([root]).code).toBe(0);
    expect(run(['--canonical', root]).code).toBe(1);
  });
});
