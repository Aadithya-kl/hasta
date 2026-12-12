import { describe, expect, it } from 'vitest';
import { AdapterRegistry, checkCommand } from '@hasta/adapter-sdk';
import { osInput } from './index';

const registry = new AdapterRegistry([osInput]);
const run = (action: string, params: Record<string, unknown> = {}) =>
  registry.commandsFor({ adapterId: 'os-input', action, params });

describe('os-input adapter', () => {
  it('presses keys and shortcuts', () => {
    expect(run('key-press', { key: 'media_play_pause' })).toEqual([
      { kind: 'key_press', key: 'media_play_pause' },
    ]);
    expect(run('key-combo', { keys: ['ctrl', 'shift', 't'] })).toEqual([
      { kind: 'key_combo', keys: ['ctrl', 'shift', 't'] },
    ]);
  });

  it('clicks and double-clicks without moving the pointer', () => {
    expect(run('mouse-click')).toEqual([{ kind: 'mouse_click', button: 'left', count: 1 }]);
    expect(run('mouse-click', { button: 'right', double: true })).toEqual([
      { kind: 'mouse_click', button: 'right', count: 2 },
    ]);
  });

  it('scrolls in each direction', () => {
    expect(run('scroll', { direction: 'up', amount: 5 })).toEqual([
      { kind: 'scroll', dx: 0, dy: -5 },
    ]);
    expect(run('scroll', { direction: 'right', amount: 2 })).toEqual([
      { kind: 'scroll', dx: 2, dy: 0 },
    ]);
  });

  it('every action with default params produces allow-listed commands', () => {
    for (const action of osInput.actions) {
      for (const c of run(action.id)) expect(checkCommand(c)).toBeNull();
    }
  });

  it('refuses unsafe shortcuts', () => {
    expect(() => run('key-combo', { keys: ['cmd', 'r'] })).toThrow(/blocked/);
    expect(() => run('scroll', { amount: 50 })).toThrow(/1 to 20/);
  });
});
