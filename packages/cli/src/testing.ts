/**
 * Small, valid fixtures for the CLI tests: a pack, a contribution bundle, and a temporary
 * folder laid out like the repository (packs/community/<author>/...).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  CONSENT_STATEMENTS,
  createContribution,
  createDynamicGesture,
  createPack,
  createStaticGesture,
  quantise,
  serializeContribution,
  serializePack,
  type ContributionBundle,
  type Pack,
} from '@hasta/pack';
import { onTestFinished } from 'vitest';

function landmarks(seed: number): number[] {
  return Array.from({ length: 63 }, (_, i) => (i < 3 ? 0 : quantise(Math.sin(seed * 7 + i))));
}

export function samplePack(id = 'test-pack', overrides: Partial<Pack> = {}): Pack {
  const pack = createPack({
    name: 'Test pack',
    authorName: 'Tester',
    description: 'A pack for tests.',
    now: new Date('2026-12-12T10:00:00Z'),
  });
  pack.id = id;
  pack.gestures = [
    createStaticGesture('fist', 'Fist', [{ landmarks: landmarks(1) }, { landmarks: landmarks(2) }]),
    createDynamicGesture('swipe-left', 'Swipe left', [
      {
        frames: Array.from({ length: 6 }, (_, k) => ({
          t: k * 33,
          wrist: [quantise(-0.3 * k), 0, 0] as [number, number, number],
          landmarks: landmarks(k),
        })),
      },
    ]),
  ];
  pack.bindings = [
    {
      gestureId: 'swipe-left',
      adapterId: 'presenter',
      action: 'next-slide',
      params: {},
      enabled: true,
    },
    {
      gestureId: 'fist',
      adapterId: 'os-input',
      action: 'key-press',
      params: { key: 'space' },
      enabled: false,
    },
  ];
  return { ...pack, ...overrides };
}

export function samplePackText(id?: string, overrides?: Partial<Pack>): string {
  return serializePack(samplePack(id, overrides));
}

export function sampleBundle(): ContributionBundle {
  return createContribution({
    pack: samplePack(),
    choices: [
      { gestureId: 'fist', concept: 'fist' },
      { gestureId: 'swipe-left', concept: 'swipe-left' },
    ],
    license: 'CC0-1.0',
    consent: CONSENT_STATEMENTS.map((s) => s.id),
    recorder: 'hasta-studio/0.2.0',
    newId: () => '0b6c2a52-0f43-4a8e-9a43-3d3c3f0f6c1e',
  });
}

export function sampleBundleText(): string {
  return serializeContribution(sampleBundle());
}

/** A new empty folder in the system temp folder, removed when the current test ends. */
export function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'hasta-cli-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Write files below `root` (paths use `/` and are turned into platform paths). */
export function writeTree(root: string, files: Record<string, string>): void {
  for (const [relative, text] of Object.entries(files)) {
    const file = path.join(root, ...relative.split('/'));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
}
