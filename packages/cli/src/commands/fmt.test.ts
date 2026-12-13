import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../args';
import { memoryIo } from '../io';
import { sampleBundleText, samplePackText, tempDir, writeTree } from '../testing';
import { FMT_FLAGS, formatText, runFmt } from './fmt';

function run(argv: string[]) {
  const io = memoryIo();
  const code = runFmt(parseArgs(['fmt', ...argv], FMT_FLAGS), io);
  return { code, out: io.stdout.join('\n'), err: io.stderr.join('\n') };
}

describe('formatText', () => {
  it('leaves canonical files alone', () => {
    expect(formatText(samplePackText())).toEqual({
      ok: true,
      text: samplePackText(),
      changed: false,
    });
  });

  it('restores the standard layout of packs and bundles', () => {
    const pack = formatText(JSON.stringify(JSON.parse(samplePackText())));
    expect(pack).toEqual({ ok: true, text: samplePackText(), changed: true });
    const crlf = formatText(samplePackText().replace(/\n/g, '\r\n'));
    expect(crlf.ok && crlf.text).toBe(samplePackText());
    const bundle = formatText(JSON.stringify(JSON.parse(sampleBundleText())), 'contrib');
    expect(bundle).toEqual({ ok: true, text: sampleBundleText(), changed: true });
  });

  it('refuses invalid files', () => {
    const result = formatText('{"schemaVersion": 1}');
    expect(result.ok).toBe(false);
  });
});

describe('hasta-pack fmt', () => {
  it('rewrites files in place', () => {
    const root = tempDir();
    writeTree(root, { 'a.hasta': JSON.stringify(JSON.parse(samplePackText('a'))) });
    const { code, out } = run([root]);
    expect(code).toBe(0);
    expect(out).toMatch(/Formatted 1 of 1 file/);
    expect(readFileSync(path.join(root, 'a.hasta'), 'utf8')).toBe(samplePackText('a'));
  });

  it('only reports with --check', () => {
    const root = tempDir();
    const flat = JSON.stringify(JSON.parse(samplePackText('a')));
    writeTree(root, { 'a.hasta': flat, 'b.hasta': samplePackText('b') });
    const { code, err } = run(['--check', root]);
    expect(code).toBe(1);
    expect(err).toContain(`${path.join(root, 'a.hasta')}: not in the standard layout`);
    expect(readFileSync(path.join(root, 'a.hasta'), 'utf8')).toBe(flat);
    writeTree(root, { 'a.hasta': samplePackText('a') });
    expect(run(['--check', root]).code).toBe(0);
  });

  it('does not touch invalid files and exits 1', () => {
    const root = tempDir();
    writeTree(root, { 'bad.hasta': '{ nope' });
    const { code, err } = run([root]);
    expect(code).toBe(1);
    expect(err).toMatch(/cannot be formatted/);
    expect(readFileSync(path.join(root, 'bad.hasta'), 'utf8')).toBe('{ nope');
  });
});
