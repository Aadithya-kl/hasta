import { describe, expect, it } from 'vitest';
import { AdapterRegistry, checkCommand } from '@hasta/adapter-sdk';
import { presenter } from './index';

const registry = new AdapterRegistry([presenter]);
const run = (action: string, params: Record<string, unknown> = {}) =>
  registry.commandsFor({ adapterId: 'presenter', action, params });

describe('presenter adapter', () => {
  it('moves between slides with the arrow keys', () => {
    expect(run('next-slide')).toEqual([{ kind: 'key_press', key: 'right' }]);
    expect(run('previous-slide')).toEqual([{ kind: 'key_press', key: 'left' }]);
  });

  it('starts the slideshow with each app’s shortcut', () => {
    expect(run('start-presentation')).toEqual([{ kind: 'key_press', key: 'f5' }]);
    expect(run('start-presentation', { app: 'google-slides' })).toEqual([
      { kind: 'key_combo', keys: ['ctrl', 'f5'] },
    ]);
    expect(run('start-presentation', { app: 'keynote' })).toEqual([
      { kind: 'key_combo', keys: ['cmd', 'alt', 'p'] },
    ]);
  });

  it('stops with Esc', () => {
    expect(run('stop-presentation')).toEqual([{ kind: 'key_press', key: 'esc' }]);
  });

  it('only produces allow-listed commands', () => {
    for (const action of presenter.actions) {
      const params = action.params.length ? undefined : {};
      const variants =
        action.id === 'start-presentation'
          ? ['powerpoint', 'google-slides', 'keynote', 'libreoffice', 'pdf-viewer'].map((app) => ({
              app,
            }))
          : [params ?? {}];
      for (const p of variants)
        for (const c of run(action.id, p)) expect(checkCommand(c)).toBeNull();
    }
  });
});
