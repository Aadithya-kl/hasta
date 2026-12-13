import { describe, expect, it } from 'vitest';
import {
  buildIndex,
  escapeMarkdown,
  renderCatalogue,
  serializeIndex,
  type IndexInput,
} from './index-builder';
import { samplePack } from './testing';

function input(author: string, id: string): IndexInput {
  return {
    author,
    path: `community/${author}/${id}.hasta`,
    pack: samplePack(id),
    sha256: 'ab'.repeat(32),
    bytes: 1234,
  };
}

describe('the registry index', () => {
  it('describes each pack without templates', () => {
    const index = buildIndex([input('alice', 'swipes')]);
    expect(index.indexVersion).toBe(1);
    expect(index.packs[0]).toEqual({
      namespacedId: 'alice/swipes',
      author: 'alice',
      authorName: 'Tester',
      path: 'community/alice/swipes.hasta',
      name: 'Test pack',
      description: 'A pack for tests.',
      license: 'CC-BY-4.0',
      schemaVersion: 1,
      gestures: [
        { id: 'fist', label: 'Fist', kind: 'static' },
        { id: 'swipe-left', label: 'Swipe left', kind: 'dynamic' },
      ],
      adapters: ['os-input', 'presenter'],
      sha256: 'ab'.repeat(32),
      bytes: 1234,
    });
    expect(serializeIndex(index)).not.toContain('landmarks');
  });

  it('is sorted by namespaced id whatever the input order, so output is stable', () => {
    const a = [input('bob', 'z'), input('alice', 'b'), input('alice', 'a'), input('Bob', 'x')];
    const b = [...a].reverse();
    expect(serializeIndex(buildIndex(a))).toBe(serializeIndex(buildIndex(b)));
    expect(buildIndex(a).packs.map((p) => p.namespacedId)).toEqual([
      'Bob/x',
      'alice/a',
      'alice/b',
      'bob/z',
    ]);
  });
});

describe('the catalogue', () => {
  it('lists packs with links, licence and checksum', () => {
    const text = renderCatalogue(buildIndex([input('alice', 'swipes')]));
    expect(text).toContain('## Test pack');
    expect(text).toContain('`alice/swipes` by Tester (@alice), CC-BY-4.0');
    expect(text).toContain('[swipes.hasta](community/alice/swipes.hasta)');
    expect(text).toContain('Adapters: `os-input`, `presenter`');
    expect(text.endsWith('\n')).toBe(true);
    expect(text.endsWith('\n\n')).toBe(false);
  });

  it('says so when the registry is empty', () => {
    expect(renderCatalogue(buildIndex([]))).toMatch(/no community packs yet/);
  });

  it('shows untrusted text literally', () => {
    expect(escapeMarkdown('[click](http://x) <img src=x> **bold** a|b')).toBe(
      '\\[click\\](http://x) \\<img src=x\\> \\*\\*bold\\*\\* a\\|b',
    );
    expect(escapeMarkdown('# not a heading')).toBe('\\# not a heading');
    expect(escapeMarkdown('1. not a list')).toBe('1\\. not a list');
    expect(escapeMarkdown('two\nlines')).toBe('two lines');
  });
});
