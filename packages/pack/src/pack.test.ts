import { describe, expect, it } from 'vitest';
import {
  createDynamicGesture,
  createPack,
  createStaticGesture,
  formatIssues,
  migrate,
  parsePack,
  quantise,
  serializePack,
  slugify,
  uniqueId,
  validatePack,
  type Pack,
} from './index';

/** A simple, deterministic 63-number landmark array. */
function landmarks(seed: number): number[] {
  return Array.from({ length: 63 }, (_, i) => (i < 3 ? 0 : quantise(Math.sin(seed * 7 + i) * 1.3)));
}

function samplePack(): Pack {
  const pack = createPack({
    name: 'Test pack',
    authorName: 'Tester',
    now: new Date('2026-12-12T10:00:00Z'),
  });
  pack.gestures.push(
    createStaticGesture('open-palm', 'Open palm', [{ landmarks: landmarks(1) }]),
    createStaticGesture('fist', 'Fist', [{ landmarks: landmarks(2) }, { landmarks: landmarks(3) }]),
    createDynamicGesture('swipe-left', 'Swipe left', [
      {
        frames: Array.from({ length: 8 }, (_, k) => ({
          t: k * 33,
          wrist: [quantise(-0.3 * k), 0, 0] as [number, number, number],
          landmarks: landmarks(k),
        })),
      },
    ]),
  );
  pack.bindings.push(
    {
      gestureId: 'fist',
      adapterId: 'os-input',
      action: 'key-press',
      params: { key: 'space' },
      enabled: true,
    },
    {
      gestureId: 'swipe-left',
      adapterId: 'presenter',
      action: 'next-slide',
      params: {},
      enabled: true,
    },
  );
  pack.activation = {
    mode: 'armed',
    armGestureId: 'open-palm',
    disarmGestureId: null,
    idleTimeoutMs: 8000,
  };
  return pack;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function errorsFor(mutate: (p: Record<string, any>) => void): string {
  const pack = clone(samplePack()) as Record<string, any>;
  mutate(pack);
  const result = parsePack(JSON.stringify(pack));
  expect(result.ok).toBe(false);
  return result.ok ? '' : formatIssues(result.errors);
}

describe('valid packs', () => {
  it('accepts an empty new pack', () => {
    expect(validatePack(createPack({ name: 'Empty', authorName: 'Me' }))).toEqual([]);
  });

  it('accepts a full pack with static and dynamic gestures', () => {
    expect(validatePack(samplePack())).toEqual([]);
  });

  it('parses its own output', () => {
    const result = parsePack(serializePack(samplePack()));
    expect(result.ok).toBe(true);
  });

  it('tolerates a UTF-8 byte-order mark', () => {
    expect(parsePack('\uFEFF' + serializePack(samplePack())).ok).toBe(true);
  });

  it('keeps unknown extensions', () => {
    const pack = samplePack();
    pack.extensions = { 'org.example.tempo': { bpm: 120 } };
    const result = parsePack(serializePack(pack));
    expect(result.ok && result.pack.extensions).toEqual({ 'org.example.tempo': { bpm: 120 } });
  });
});

describe('broken packs fail with readable errors', () => {
  it('reports invalid JSON with a line number', () => {
    const result = parsePack('{\n  "schemaVersion": 1,\n  "id": "x"\n  "name": "y"\n}');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.message).toMatch(/not valid JSON.*line 4/);
  });

  it('rejects a non-object top level', () => {
    const result = parsePack('[1, 2, 3]');
    expect(!result.ok && result.errors[0]?.message).toMatch(/JSON object/);
  });

  it('rejects a file with no schemaVersion', () => {
    expect(errorsFor((p) => delete p.schemaVersion)).toMatch(/probably not a Hasta pack/);
  });

  it('asks the user to update Hasta for a newer format', () => {
    expect(errorsFor((p) => (p.schemaVersion = 7))).toMatch(/newer version of Hasta \(format 7/);
  });

  it('names the gesture label and the limit for an out-of-range threshold', () => {
    expect(errorsFor((p) => (p.gestures[1].threshold = 1.4))).toContain(
      'gestures[1] ("Fist") → threshold: must be at most 1 (found 1.4)',
    );
  });

  it('reports missing fields', () => {
    expect(errorsFor((p) => delete p.gestures[0].label)).toContain(
      'gestures[0] → label: is missing',
    );
  });

  it('reports misspelled fields', () => {
    expect(errorsFor((p) => (p.gesturs = []))).toMatch(/gesturs: is not a known field/);
  });

  it('explains the id format', () => {
    expect(errorsFor((p) => (p.id = 'My Pack'))).toMatch(
      /id: must use lowercase letters.*"My Pack"/,
    );
  });

  it('explains the id format for activation ids too', () => {
    expect(errorsFor((p) => (p.activation.armGestureId = 'Open Palm'))).toMatch(
      /armGestureId: must use lowercase letters/,
    );
  });

  it('rejects a static template with the wrong number of values', () => {
    expect(errorsFor((p) => p.gestures[0].templates[0].landmarks.pop())).toMatch(
      /templates\[0\] → landmarks: needs at least 63 items \(found a list of 62\)/,
    );
  });

  it('rejects images or other data smuggled into a template', () => {
    expect(
      errorsFor((p) => (p.gestures[0].templates[0].image = 'data:image/png;base64,AAAA')),
    ).toMatch(/image: is not a known field/);
  });

  it('rejects a dynamic gesture with static templates', () => {
    expect(errorsFor((p) => (p.gestures[2].templates = [{ landmarks: landmarks(1) }]))).toMatch(
      /frames: is missing/,
    );
  });

  it('rejects a bad date', () => {
    expect(errorsFor((p) => (p.created = 'yesterday'))).toMatch(
      /created: must be a date and time like/,
    );
  });

  it('rejects wrong types with friendly names', () => {
    expect(errorsFor((p) => (p.gestures[0].cooldownMs = '1000'))).toMatch(
      /cooldownMs: must be a whole number \(found "1000"\)/,
    );
  });

  it('lists several problems at once', () => {
    const text = errorsFor((p) => {
      p.gestures[0].threshold = -1;
      p.gestures[1].cooldownMs = 999999;
      p.name = '';
    });
    expect(text.split('\n').length).toBeGreaterThanOrEqual(3);
  });

  it('rejects duplicate gesture ids', () => {
    expect(errorsFor((p) => (p.gestures[1].id = 'open-palm'))).toMatch(/"open-palm" is used twice/);
  });

  it('rejects bindings to missing gestures', () => {
    expect(errorsFor((p) => (p.bindings[0].gestureId = 'wave'))).toMatch(
      /bindings\[0\] → gestureId: there is no gesture with the id "wave"/,
    );
  });

  it('rejects two bindings for one gesture', () => {
    expect(errorsFor((p) => (p.bindings[1].gestureId = 'fist'))).toMatch(/already has a binding/);
  });

  it('requires an arm gesture in armed mode', () => {
    expect(errorsFor((p) => (p.activation.armGestureId = null))).toMatch(/choose an arm gesture/);
  });

  it('refuses a binding on the arm gesture', () => {
    expect(
      errorsFor((p) =>
        p.bindings.push({
          gestureId: 'open-palm',
          adapterId: 'os-input',
          action: 'key-press',
          params: {},
          enabled: true,
        }),
      ),
    ).toMatch(/controls arming, so it cannot also have a binding/);
  });

  it('requires dynamic frame times to start at 0 and increase', () => {
    expect(errorsFor((p) => (p.gestures[2].templates[0].frames[0].t = 5))).toMatch(/t = 0/);
    expect(errorsFor((p) => (p.gestures[2].templates[0].frames[3].t = 10))).toMatch(
      /frame times must increase/,
    );
  });

  it('refuses files over 5 MB before parsing', () => {
    const result = parsePack(' '.repeat(5 * 1024 * 1024 + 1));
    expect(!result.ok && result.errors[0]?.message).toMatch(/larger than 5 MB/);
  });
});

describe('round trip', () => {
  it('is lossless: parse(serialize(p)) equals p', () => {
    const pack = samplePack();
    const result = parsePack(serializePack(pack));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.pack).toEqual(pack);
  });

  it('is stable: serialize(parse(serialize(p))) is byte-identical', () => {
    const first = serializePack(samplePack());
    const result = parsePack(first);
    expect(result.ok).toBe(true);
    if (result.ok) expect(serializePack(result.pack)).toBe(first);
  });

  it('writes fields in RFC order whatever order they were created in', () => {
    const pack = samplePack();
    const shuffled = Object.fromEntries(Object.entries(pack).reverse()) as unknown as Pack;
    expect(serializePack(shuffled)).toBe(serializePack(pack));
    expect(serializePack(pack).indexOf('"schemaVersion"')).toBeLessThan(
      serializePack(pack).indexOf('"gestures"'),
    );
  });

  it('keeps number lists on one line', () => {
    const text = serializePack(samplePack());
    expect(text).toMatch(/"landmarks": \[0, 0, 0, [-\d.]+, /);
  });
});

describe('helpers', () => {
  it('slugify', () => {
    expect(slugify('Swipe Left!')).toBe('swipe-left');
    expect(slugify('Café  — Ünïcode')).toBe('cafe-unicode');
    expect(slugify('***')).toBe('gesture');
  });

  it('uniqueId', () => {
    expect(uniqueId('Swipe', ['swipe', 'swipe-2'])).toBe('swipe-3');
    expect(uniqueId('Wave', [])).toBe('wave');
  });

  it('quantise rounds to 4 places and removes negative zero', () => {
    expect(quantise(0.123456)).toBe(0.1235);
    expect(Object.is(quantise(-0.00001), 0)).toBe(true);
  });

  it('migrate passes current-version packs through', () => {
    const pack = samplePack() as unknown as Record<string, unknown>;
    expect(migrate(pack)).toEqual({ pack, from: 1 });
  });
});
