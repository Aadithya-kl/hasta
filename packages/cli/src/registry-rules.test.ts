import { parsePack } from '@hasta/pack';
import { describe, expect, it } from 'vitest';
import {
  classifyCommunityPath,
  isValidAuthorHandle,
  registryIssues,
  registryWarnings,
  segmentsInsideCommunity,
} from './registry-rules';
import { samplePack, samplePackText } from './testing';

function parsed(text: string) {
  const result = parsePack(text);
  if (!result.ok) throw new Error('fixture is invalid');
  return result.pack;
}

describe('author handles', () => {
  it('accepts lowercase GitHub-style usernames', () => {
    for (const ok of ['hasta', 'a', 'sam-lee', 'x1-y2', 'a'.repeat(39)]) {
      expect(isValidAuthorHandle(ok)).toBe(true);
    }
  });

  it('rejects capitals, dots, double or edge dashes and long names', () => {
    for (const bad of ['Sam', 'sam.lee', 'sam--lee', '-sam', 'sam-', '', 'a'.repeat(40)]) {
      expect(isValidAuthorHandle(bad)).toBe(false);
    }
  });
});

describe('where files sit in packs/community', () => {
  it('finds the part after packs/community, from POSIX or Windows segments', () => {
    expect(
      segmentsInsideCommunity(['home', 'me', 'hasta', 'packs', 'community', 'a', 'x.hasta']),
    ).toEqual(['a', 'x.hasta']);
    expect(
      segmentsInsideCommunity(['C:', 'Users', 'me', 'packs', 'community', 'a', 'x.hasta']),
    ).toEqual(['a', 'x.hasta']);
    expect(segmentsInsideCommunity(['packs', 'examples', 'x.hasta'])).toBeNull();
  });

  it('classifies packs, ignored files and misplaced files', () => {
    expect(classifyCommunityPath(['alice', 'swipes.hasta'])).toMatchObject({
      kind: 'pack',
      author: 'alice',
      fileId: 'swipes',
    });
    expect(classifyCommunityPath(['README.md']).kind).toBe('ignored');
    expect(classifyCommunityPath(['alice', '.gitkeep']).kind).toBe('ignored');
    expect(classifyCommunityPath(['swipes.hasta'])).toMatchObject({ kind: 'misplaced' });
    expect(classifyCommunityPath(['alice', 'old', 'swipes.hasta'])).toMatchObject({
      kind: 'misplaced',
    });
    expect(classifyCommunityPath(['alice', 'swipes.json'])).toMatchObject({ kind: 'misplaced' });
    expect(classifyCommunityPath(['alice', 'x.hasta-contrib'])).toMatchObject({
      kind: 'misplaced',
    });
  });
});

describe('registry rules', () => {
  const place = { author: 'alice', fileId: 'test-pack' };

  it('accepts a canonical pack with an allowed licence and matching file name', () => {
    const text = samplePackText();
    expect(registryIssues(place, parsed(text), text)).toEqual([]);
  });

  it('requires the file name to match the id', () => {
    const text = samplePackText();
    const issues = registryIssues({ ...place, fileId: 'other' }, parsed(text), text);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toMatch(/rename the file to "test-pack.hasta"/);
  });

  it('refuses licences outside the allow-list', () => {
    const text = samplePackText('test-pack', { license: 'CC-BY-NC-4.0' });
    const issues = registryIssues(place, parsed(text), text);
    expect(issues.map((i) => i.path)).toEqual(['license']);
    expect(issues[0]!.message).toMatch(/CC0-1.0/);
  });

  it('refuses an invalid author folder', () => {
    const text = samplePackText();
    const issues = registryIssues({ ...place, author: 'Alice' }, parsed(text), text);
    expect(issues[0]!.message).toMatch(/not a valid author handle/);
  });

  it('refuses files that are not in the standard layout, with a hint for CRLF', () => {
    const text = samplePackText();
    const minified = JSON.stringify(JSON.parse(text));
    expect(registryIssues(place, parsed(minified), minified)[0]!.message).toMatch(/hasta-pack fmt/);
    const crlf = text.replace(/\n/g, '\r\n');
    expect(registryIssues(place, parsed(crlf), crlf)[0]!.message).toMatch(/CRLF/);
  });

  it('warns about e-mail addresses but does not fail', () => {
    expect(registryWarnings(samplePack())).toEqual([]);
    const warnings = registryWarnings(samplePack('x', { notes: 'Write to sam@example.org' }));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/^notes/);
  });
});
