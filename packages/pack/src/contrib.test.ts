import { describe, expect, it } from 'vitest';
import {
  CONSENT_STATEMENTS,
  contributionFileName,
  createContribution,
  parseContribution,
  serializeContribution,
  validateContribution,
  type ContributionBundle,
} from './contrib';
import { createDynamicGesture, createPack, createStaticGesture } from './create';

const ALL_CONSENT = CONSENT_STATEMENTS.map((s) => s.id);
const ID = '0f8e1c2a-3b4d-4e5f-9a6b-7c8d9e0f1a2b';

const shape = (k: number) => Array.from({ length: 63 }, (_, i) => ((i * k) % 17) / 10 - 0.8);
const frames = Array.from({ length: 8 }, (_, i) => ({
  t: i * 33,
  wrist: [-i * 0.3 || 0, 0, 0] as [number, number, number], // no -0: JSON cannot keep it
  landmarks: shape(i + 1),
}));

function examplePack() {
  const pack = createPack({ name: 'Sam’s private pack', authorName: 'Sam Example' });
  pack.gestures = [
    createStaticGesture('fist', 'Fist', [{ landmarks: shape(3) }, { landmarks: shape(4) }]),
    createDynamicGesture('swipe-left', 'Swipe left', [{ frames }, { frames }, { frames }]),
  ];
  return pack;
}

function bundle(overrides: Partial<Parameters<typeof createContribution>[0]> = {}) {
  return createContribution({
    pack: examplePack(),
    choices: [
      { gestureId: 'fist', concept: 'fist' },
      { gestureId: 'swipe-left', concept: 'swipe-left' },
    ],
    license: 'CC0-1.0',
    consent: ALL_CONSENT,
    recorder: 'hasta-studio/0.2.0',
    newId: () => ID,
    ...overrides,
  });
}

describe('contribution bundles', () => {
  it('copies only templates and handedness, never labels, names or notes', () => {
    const pack = { ...examplePack(), notes: 'my wrist hurts on Mondays' };
    const b = bundle({ pack });
    const text = serializeContribution(b);
    expect(b.samples.length).toBeGreaterThan(2);
    expect(b.samples.every((s) => s.concept === 'fist' || s.concept === 'swipe-left')).toBe(true);
    for (const leak of [pack.name, pack.author.name, 'wrist hurts', 'Fist', 'Swipe left']) {
      expect(text).not.toContain(leak);
    }
    expect(contributionFileName(b)).toBe(`${ID}.hasta-contrib`);
  });

  it('round-trips through text losslessly', () => {
    const b = bundle();
    const parsed = parseContribution(serializeContribution(b));
    expect(parsed.ok && parsed.bundle).toEqual(b);
    expect(parsed.ok && parsed.warnings).toEqual([]);
  });

  it('refuses a bundle without every consent statement', () => {
    expect(() => bundle({ consent: ALL_CONSENT.slice(1) })).toThrow(/own-hands/);
  });

  it('requires a name with CC BY, and no name with CC0', () => {
    expect(() => bundle({ license: 'CC-BY-4.0', attribution: '  ' })).toThrow(/name to credit/);
    expect(bundle({ license: 'CC-BY-4.0', attribution: 'Sam' }).attribution).toBe('Sam');
    expect(bundle({ license: 'CC0-1.0', attribution: 'Sam' }).attribution).toBeNull();
  });

  it('rejects extra fields, such as a smuggled image or date', () => {
    const b = { ...bundle(), recordedAt: '2026-12-13' } as unknown;
    const issues = validateContribution(b);
    expect(issues[0]!.path).toBe('recordedAt');
    expect(issues[0]!.message).toMatch(/RFC 0003/);
    const withImage = bundle() as ContributionBundle;
    (withImage.samples[0] as unknown as Record<string, unknown>).image = 'data:image/png;base64,';
    expect(validateContribution(withImage).length).toBeGreaterThan(0);
  });

  it('explains broken files', () => {
    expect(parseContribution('{').ok).toBe(false);
    const result = parseContribution(JSON.stringify({ format: 'hasta-contrib' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.map((e) => e.path)).toContain('contributionId');
  });

  it('warns about concepts from a newer vocabulary but accepts them', () => {
    const b = bundle();
    b.samples[0]!.concept = 'snap';
    const parsed = parseContribution(serializeContribution(b));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.warnings[0]).toMatch(/snap/);
  });
});
