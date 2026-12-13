import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../args';
import { memoryIo } from '../io';
import { samplePackText, tempDir, writeTree } from '../testing';
import { buildRegistry, defaultPaths, INDEX_FLAGS, runIndex } from './index-command';

function repo(files: Record<string, string>): { root: string; community: string } {
  const root = tempDir();
  writeTree(root, { 'packs/community/README.md': '# Community', ...files });
  return { root, community: path.join(root, 'packs', 'community') };
}

function run(argv: string[]) {
  const io = memoryIo();
  const code = runIndex(parseArgs(['index', ...argv], INDEX_FLAGS), io);
  return { code, out: io.stdout.join('\n'), err: io.stderr.join('\n') };
}

describe('buildRegistry', () => {
  it('indexes every pack with paths relative to the index and a checksum', () => {
    const { community } = repo({
      'packs/community/bob/b.hasta': samplePackText('b'),
      'packs/community/alice/a.hasta': samplePackText('a'),
    });
    const build = buildRegistry(defaultPaths(community));
    expect(build.problems).toEqual([]);
    expect(build.index.packs.map((p) => [p.namespacedId, p.path])).toEqual([
      ['alice/a', 'community/alice/a.hasta'],
      ['bob/b', 'community/bob/b.hasta'],
    ]);
    expect(build.index.packs[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(build.index.packs[0]!.bytes).toBe(Buffer.byteLength(samplePackText('a')));
    expect(build.catalogueText).toContain('(community/alice/a.hasta)');
    expect(build.catalogueText).toContain('[the registry README](community/README.md)');
  });

  it('gives the same output however often it runs', () => {
    const { community } = repo({ 'packs/community/alice/a.hasta': samplePackText('a') });
    const first = buildRegistry(defaultPaths(community));
    const second = buildRegistry(defaultPaths(community));
    expect(second.indexText).toBe(first.indexText);
    expect(second.catalogueText).toBe(first.catalogueText);
  });

  it('makes links relative when the outputs live elsewhere', () => {
    const { root, community } = repo({ 'packs/community/alice/a.hasta': samplePackText('a') });
    const build = buildRegistry({
      root: community,
      indexPath: path.join(root, 'out', 'index.json'),
      cataloguePath: path.join(root, 'docs', 'CATALOGUE.md'),
    });
    expect(build.index.packs[0]!.path).toBe('../packs/community/alice/a.hasta');
    expect(build.catalogueText).toContain('(../out/../packs/community/alice/a.hasta)');
    expect(build.catalogueText).toContain('(../packs/community/README.md)');
  });
});

describe('hasta-pack index', () => {
  it('writes the index and catalogue, then --check passes', () => {
    const { root, community } = repo({ 'packs/community/alice/a.hasta': samplePackText('a') });
    expect(run([community]).code).toBe(0);
    const indexFile = path.join(root, 'packs', 'index.json');
    expect(JSON.parse(readFileSync(indexFile, 'utf8')).packs).toHaveLength(1);
    expect(existsSync(path.join(root, 'packs', 'CATALOGUE.md'))).toBe(true);
    expect(run([community, '--check']).code).toBe(0);
  });

  it('--check fails when a pack changed after the index was made', () => {
    const { community } = repo({ 'packs/community/alice/a.hasta': samplePackText('a') });
    run([community]);
    writeTree(community, { 'alice/b.hasta': samplePackText('b') });
    const { code, err } = run([community, '--check']);
    expect(code).toBe(1);
    expect(err).toMatch(/index.json is out of date/);
    expect(err).toMatch(/CATALOGUE.md is out of date/);
  });

  it('--check fails when the files do not exist', () => {
    const { community } = repo({});
    expect(run([community, '--check']).code).toBe(1);
  });

  it('writes nothing while a pack breaks the rules', () => {
    const { root, community } = repo({
      'packs/community/alice/a.hasta': samplePackText('a', { license: 'proprietary' }),
    });
    const { code, err } = run([community]);
    expect(code).toBe(1);
    expect(err).toMatch(/Not writing the index/);
    expect(existsSync(path.join(root, 'packs', 'index.json'))).toBe(false);
  });

  it('honours --out and --catalogue', () => {
    const { root, community } = repo({ 'packs/community/alice/a.hasta': samplePackText('a') });
    const out = path.join(root, 'x', 'i.json');
    const cat = path.join(root, 'x', 'c.md');
    expect(run([community, '--out', out, `--catalogue=${cat}`]).code).toBe(0);
    expect(existsSync(out) && existsSync(cat)).toBe(true);
  });

  it('needs exactly one existing folder', () => {
    expect(() => run([])).toThrow(/Name one registry folder/);
    expect(() => run([path.join(tempDir(), 'missing')])).toThrow(/is not a folder/);
  });
});
