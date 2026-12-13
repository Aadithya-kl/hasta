import { describe, expect, it } from 'vitest';
import { createPack, createStaticGesture, slugify, validatePack, type Pack } from '@hasta/pack';
import { packReducer, type PackState } from './pack-reducer';

const shape = Array.from({ length: 63 }, (_, i) => (i % 7) / 10);

function packWith(...labels: string[]): Pack {
  let pack = createPack({ name: 'Test', authorName: 'Tester' });
  for (const label of labels) {
    const gesture = createStaticGesture(slugify(label, 'g'), label, [{ landmarks: shape }]);
    pack = { ...pack, gestures: [...pack.gestures, gesture] };
  }
  return pack;
}

const start = (pack: Pack): PackState => ({ pack, dirty: false });

describe('packReducer', () => {
  it('marks edits dirty, and replace / markSaved clean', () => {
    let s = packReducer(start(packWith()), { type: 'meta', changes: { name: 'Renamed' } });
    expect(s.dirty).toBe(true);
    expect(s.pack.name).toBe('Renamed');
    s = packReducer(s, { type: 'markSaved' });
    expect(s.dirty).toBe(false);
    s = packReducer(s, { type: 'replace', pack: packWith('A') });
    expect(s.dirty).toBe(false);
  });

  it('restore keeps "dirty" meaning "not exported"', () => {
    const pack = packWith('A');
    expect(packReducer(start(packWith()), { type: 'restore', pack, exported: false }).dirty).toBe(
      true,
    );
    expect(packReducer(start(packWith()), { type: 'restore', pack, exported: true }).dirty).toBe(
      false,
    );
  });

  it('removing a gesture removes its binding and activation references', () => {
    const pack = packWith('Open palm', 'Fist');
    const [open, fist] = pack.gestures.map((g) => g.id) as [string, string];
    let s = start(pack);
    s = packReducer(s, {
      type: 'setBinding',
      gestureId: fist,
      binding: { adapterId: 'presenter', action: 'next-slide', params: {}, enabled: true },
    });
    s = packReducer(s, { type: 'activation', changes: { mode: 'armed', armGestureId: open } });
    s = packReducer(s, { type: 'removeGesture', id: open });
    expect(s.pack.activation.armGestureId).toBeNull();
    expect(s.pack.activation.mode).toBe('always');
    s = packReducer(s, { type: 'removeGesture', id: fist });
    expect(s.pack.bindings).toEqual([]);
    expect(validatePack(s.pack)).toEqual([]);
  });

  it('choosing an arm gesture drops its binding (control gestures do not fire actions)', () => {
    const pack = packWith('Open palm');
    const id = pack.gestures[0]!.id;
    let s = packReducer(start(pack), {
      type: 'setBinding',
      gestureId: id,
      binding: {
        adapterId: 'os-input',
        action: 'key-press',
        params: { key: 'space' },
        enabled: true,
      },
    });
    expect(s.pack.bindings).toHaveLength(1);
    s = packReducer(s, { type: 'activation', changes: { armGestureId: id } });
    expect(s.pack.bindings).toHaveLength(0);
  });

  it('keeps bindings in gesture order and replaces an existing binding', () => {
    const pack = packWith('A', 'B');
    const [a, b] = pack.gestures.map((g) => g.id) as [string, string];
    const bind = (action: string) => ({
      adapterId: 'presenter',
      action,
      params: {},
      enabled: true,
    });
    let s = packReducer(start(pack), {
      type: 'setBinding',
      gestureId: b,
      binding: bind('next-slide'),
    });
    s = packReducer(s, { type: 'setBinding', gestureId: a, binding: bind('previous-slide') });
    s = packReducer(s, { type: 'setBinding', gestureId: b, binding: bind('blank-screen') });
    expect(s.pack.bindings.map((x) => [x.gestureId, x.action])).toEqual([
      [a, 'previous-slide'],
      [b, 'blank-screen'],
    ]);
    s = packReducer(s, { type: 'setBinding', gestureId: a, binding: null });
    expect(s.pack.bindings).toHaveLength(1);
  });

  it('updates settings without touching other fields', () => {
    const s = packReducer(start(packWith()), { type: 'settings', gestureSize: 1.5 });
    expect(s.pack.settings.gestureSize).toBe(1.5);
    expect(s.pack.normalisation.mirror).toBe(true);
  });
});
