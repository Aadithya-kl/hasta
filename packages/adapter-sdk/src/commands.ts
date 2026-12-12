/**
 * The four command kinds the Hasta daemon accepts (docs/protocol.md, section 5).
 *
 * This file mirrors daemon/hasta_daemon/allowlist.py so Studio can catch mistakes early
 * and show friendly errors. The daemon stays the authority: it checks every command again.
 */

export const MODIFIERS = ['ctrl', 'shift', 'alt', 'cmd'] as const;

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const DIGITS = '0123456789'.split('');
const FUNCTION_KEYS = Array.from({ length: 24 }, (_, i) => `f${i + 1}`);

export const NAVIGATION_KEYS = [
  'up',
  'down',
  'left',
  'right',
  'home',
  'end',
  'page_up',
  'page_down',
  'enter',
  'esc',
  'tab',
  'space',
  'backspace',
  'delete',
  'insert',
  'print_screen',
] as const;

export const MEDIA_KEYS = [
  'media_play_pause',
  'media_next',
  'media_previous',
  'media_volume_up',
  'media_volume_down',
  'media_volume_mute',
] as const;

export const PUNCTUATION_KEYS = [
  'minus',
  'equals',
  'comma',
  'period',
  'slash',
  'backslash',
  'semicolon',
  'quote',
  'bracket_left',
  'bracket_right',
  'grave',
] as const;

/** Every key name the daemon accepts. */
export const KEY_NAMES: readonly string[] = [
  ...LETTERS,
  ...DIGITS,
  ...FUNCTION_KEYS,
  ...MODIFIERS,
  ...NAVIGATION_KEYS,
  ...MEDIA_KEYS,
  ...PUNCTUATION_KEYS,
];

const KEY_SET = new Set(KEY_NAMES);
const MODIFIER_SET = new Set<string>(MODIFIERS);

/** Combos the daemon always refuses. */
export const DENIED_COMBOS: readonly string[] = [
  'cmd+r',
  'cmd+x',
  'ctrl+alt+delete',
  'ctrl+shift+f12',
];

export type MouseButton = 'left' | 'right' | 'middle';

export type DaemonCommand =
  | { kind: 'key_press'; key: string }
  | { kind: 'key_combo'; keys: string[] }
  | { kind: 'mouse_click'; button: MouseButton; count: 1 | 2 }
  | { kind: 'scroll'; dx: number; dy: number };

export function isKeyName(value: unknown): value is string {
  return typeof value === 'string' && KEY_SET.has(value);
}

export function isModifier(key: string): boolean {
  return MODIFIER_SET.has(key);
}

function comboId(keys: readonly string[]): string {
  return [...keys].sort().join('+');
}

const DENIED_IDS = new Set(DENIED_COMBOS.map((c) => comboId(c.split('+'))));

/** Human-friendly label for a key name: "page_up" → "Page Up", "cmd" → "Win/Cmd". */
export function keyLabel(key: string): string {
  const special: Record<string, string> = {
    cmd: 'Win/Cmd',
    ctrl: 'Ctrl',
    alt: 'Alt',
    shift: 'Shift',
    esc: 'Esc',
    media_play_pause: 'Play/Pause',
    media_next: 'Next track',
    media_previous: 'Previous track',
    media_volume_up: 'Volume up',
    media_volume_down: 'Volume down',
    media_volume_mute: 'Mute',
    up: '↑ Up',
    down: '↓ Down',
    left: '← Left',
    right: '→ Right',
  };
  if (special[key]) return special[key];
  if (/^f\d+$/.test(key)) return key.toUpperCase();
  if (key.length === 1) return key.toUpperCase();
  return key
    .split('_')
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Check a command the same way the daemon will. Returns null when it is allowed,
 * or a sentence explaining why not.
 */
export function checkCommand(command: DaemonCommand): string | null {
  switch (command.kind) {
    case 'key_press':
      return isKeyName(command.key) ? null : `"${command.key}" is not a key Hasta can press.`;
    case 'key_combo': {
      const keys = command.keys;
      if (keys.length < 2 || keys.length > 4) return 'A key combination needs 2 to 4 keys.';
      if (new Set(keys).size !== keys.length) return 'A key combination cannot repeat a key.';
      for (const k of keys) if (!isKeyName(k)) return `"${k}" is not a key Hasta can press.`;
      const last = keys[keys.length - 1]!;
      if (keys.slice(0, -1).some((k) => !isModifier(k)) || isModifier(last)) {
        return 'Put modifier keys (Ctrl, Shift, Alt, Win/Cmd) first and one ordinary key last.';
      }
      if (DENIED_IDS.has(comboId(keys))) return `${keys.join('+')} is blocked for safety.`;
      return null;
    }
    case 'mouse_click':
      if (!['left', 'right', 'middle'].includes(command.button)) return 'Unknown mouse button.';
      return command.count === 1 || command.count === 2 ? null : 'Clicks can be single or double.';
    case 'scroll': {
      const ok = (v: number) => Number.isInteger(v) && v >= -20 && v <= 20;
      if (!ok(command.dx) || !ok(command.dy))
        return 'Scroll amounts must be whole numbers from -20 to 20.';
      return command.dx === 0 && command.dy === 0 ? 'Scroll needs a direction.' : null;
    }
    default:
      return 'Unknown command.';
  }
}
