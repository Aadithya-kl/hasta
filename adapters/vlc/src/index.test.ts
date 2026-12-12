import { describe, expect, it } from 'vitest';
import { AdapterRegistry, checkCommand } from '@hasta/adapter-sdk';
import { vlc } from './index';

// These tests only look at the command objects. Nothing here talks to a daemon or
// presses a real key (CONTRIBUTING.md → Testing rules).
const registry = new AdapterRegistry([vlc]);
const run = (action: string, params: Record<string, unknown> = {}) =>
  registry.commandsFor({ adapterId: 'vlc', action, params });

describe('vlc adapter', () => {
  it('plays and pauses with Space', () => {
    expect(run('play-pause')).toEqual([{ kind: 'key_press', key: 'space' }]);
  });

  it('uses the Windows and Linux shortcuts by default', () => {
    expect(run('next')).toEqual([{ kind: 'key_press', key: 'n' }]);
    expect(run('previous')).toEqual([{ kind: 'key_press', key: 'p' }]);
    expect(run('volume-up')).toEqual([{ kind: 'key_combo', keys: ['ctrl', 'up'] }]);
    expect(run('volume-down')).toEqual([{ kind: 'key_combo', keys: ['ctrl', 'down'] }]);
    expect(run('fullscreen')).toEqual([{ kind: 'key_press', key: 'f' }]);
  });

  it('uses the macOS shortcuts when asked', () => {
    const mac = { system: 'macos' };
    expect(run('next', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'right'] }]);
    expect(run('previous', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'left'] }]);
    expect(run('volume-up', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'up'] }]);
    expect(run('fullscreen', mac)).toEqual([{ kind: 'key_combo', keys: ['cmd', 'f'] }]);
  });

  it('repeats the volume shortcut once per step', () => {
    expect(run('volume-down', { steps: 3 })).toEqual([
      { kind: 'key_combo', keys: ['ctrl', 'down'] },
      { kind: 'key_combo', keys: ['ctrl', 'down'] },
      { kind: 'key_combo', keys: ['ctrl', 'down'] },
    ]);
  });

  it('refuses bad parameters with a readable message', () => {
    expect(() => run('volume-up', { steps: 9 })).toThrow(/1 to 5/);
    expect(() => run('next', { system: 'amiga' })).toThrow(/not one of the choices/);
    expect(() => run('rewind')).toThrow(/no action "rewind"/);
  });

  it('only produces allow-listed commands', () => {
    for (const action of vlc.actions) {
      for (const system of ['windows-linux', 'macos']) {
        for (const c of run(action.id, { system, steps: 5 })) expect(checkCommand(c)).toBeNull();
      }
    }
  });
});
