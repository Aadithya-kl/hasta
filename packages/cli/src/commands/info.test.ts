import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArgs } from '../args';
import { memoryIo } from '../io';
import {
  sampleBundle,
  samplePack,
  sampleBundleText,
  samplePackText,
  tempDir,
  writeTree,
} from '../testing';
import { describeContribution, describePack, runInfo } from './info';

const FACTS = { bytes: 2048, sha256: 'cd'.repeat(32) };

describe('describePack', () => {
  it('summarises a pack in plain English', () => {
    const text = describePack(samplePack(), FACTS);
    expect(text).toContain('Test pack (test-pack)');
    expect(text).toContain('Licence:      CC-BY-4.0');
    expect(text).toMatch(
      /fist\s+"Fist": static, 2 templates, threshold 0.7, either hand, hold 250 ms/,
    );
    expect(text).toMatch(/swipe-left\s+"Swipe left": dynamic, 1 template/);
    expect(text).toContain('swipe-left → presenter: next-slide');
    expect(text).toContain('fist → os-input: key-press {"key":"space"} (disabled)');
    expect(text).toContain('always on');
    expect(text).toContain(`2048 bytes, SHA-256 ${'cd'.repeat(32)}`);
  });

  it('describes armed activation', () => {
    const pack = samplePack();
    pack.activation = {
      mode: 'armed',
      armGestureId: 'fist',
      disarmGestureId: null,
      idleTimeoutMs: 15000,
    };
    pack.bindings = pack.bindings.filter((b) => b.gestureId !== 'fist');
    expect(describePack(pack, FACTS)).toContain(
      'armed by "fist"; no disarm gesture; disarms after 15 seconds without a gesture',
    );
  });
});

describe('describeContribution', () => {
  it('counts samples per concept and kind without printing numbers', () => {
    const text = describeContribution(sampleBundle(), FACTS);
    expect(text).toContain('Commons contribution 0b6c2a52-0f43-4a8e-9a43-3d3c3f0f6c1e');
    expect(text).toContain('Licence:      CC0-1.0');
    expect(text).toContain('5 of 5 statements agreed');
    expect(text).toMatch(/fist\s+static: 2 samples/);
    expect(text).toMatch(/swipe-left\s+dynamic: 1 sample, 6 frames in all/);
    expect(text).not.toMatch(/-?\d+\.\d{2,}/);
  });
});

describe('hasta-pack info', () => {
  it('describes packs and bundles from disk, and fails on invalid files', () => {
    const root = tempDir();
    writeTree(root, {
      'p.hasta': samplePackText(),
      'c.hasta-contrib': sampleBundleText(),
      'bad.hasta': '[]',
    });
    const io = memoryIo();
    const files = ['p.hasta', 'c.hasta-contrib', 'bad.hasta'].map((f) => path.join(root, f));
    const code = runInfo(parseArgs(['info', ...files]), io);
    expect(code).toBe(1);
    const out = io.stdout.join('\n');
    expect(out).toContain('Test pack (test-pack)');
    expect(out).toContain('Commons contribution');
    expect(io.stderr.join('\n')).toMatch(/bad.hasta is not valid/);
  });
});
