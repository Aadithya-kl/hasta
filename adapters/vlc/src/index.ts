/**
 * vlc: control VLC media player with gestures.
 *
 * VLC's default hotkeys differ between Windows/Linux and macOS, and adapters are not told
 * which system they run on, so each action that differs takes a "system" choice.
 * Shortcuts: https://wiki.videolan.org/Hotkeys/ (check them in VLC → Preferences → Hotkeys).
 */
import {
  AdapterError,
  defineAdapter,
  type DaemonCommand,
  type Params,
  type ParamSpec,
} from '@hasta/adapter-sdk';
import { keyCombo, keyPress } from '@hasta/adapter-os-input';

type System = 'windows-linux' | 'macos';

const SYSTEM_PARAM: ParamSpec = {
  name: 'system',
  label: 'Your computer',
  type: 'choice',
  default: 'windows-linux',
  options: [
    { value: 'windows-linux', label: 'Windows or Linux' },
    { value: 'macos', label: 'macOS' },
  ],
};

const STEPS_PARAM: ParamSpec = {
  name: 'steps',
  label: 'Volume steps',
  type: 'integer',
  min: 1,
  max: 5,
  default: 1,
  description: 'How many volume steps one gesture makes.',
};

/** VLC's default shortcut for each action, per system. */
const SHORTCUTS: Record<string, Record<System, DaemonCommand>> = {
  'play-pause': { 'windows-linux': keyPress('space'), macos: keyPress('space') },
  next: { 'windows-linux': keyPress('n'), macos: keyCombo('cmd', 'right') },
  previous: { 'windows-linux': keyPress('p'), macos: keyCombo('cmd', 'left') },
  'volume-up': { 'windows-linux': keyCombo('ctrl', 'up'), macos: keyCombo('cmd', 'up') },
  'volume-down': { 'windows-linux': keyCombo('ctrl', 'down'), macos: keyCombo('cmd', 'down') },
  fullscreen: { 'windows-linux': keyPress('f'), macos: keyCombo('cmd', 'f') },
};

export const vlc = defineAdapter({
  id: 'vlc',
  name: 'VLC media player',
  description: 'Play and pause, skip, change the volume and go full screen in VLC.',
  version: '0.1.0',
  actions: [
    {
      id: 'play-pause',
      label: 'Play or pause',
      description: 'Play or pause (Space).',
      params: [],
    },
    {
      id: 'next',
      label: 'Next item',
      description: 'Go to the next item in the playlist (N, or Cmd+→ on macOS).',
      params: [SYSTEM_PARAM],
    },
    {
      id: 'previous',
      label: 'Previous item',
      description: 'Go to the previous item in the playlist (P, or Cmd+← on macOS).',
      params: [SYSTEM_PARAM],
    },
    {
      id: 'volume-up',
      label: 'Volume up',
      description: 'Turn the volume up (Ctrl+↑, or Cmd+↑ on macOS).',
      params: [SYSTEM_PARAM, STEPS_PARAM],
    },
    {
      id: 'volume-down',
      label: 'Volume down',
      description: 'Turn the volume down (Ctrl+↓, or Cmd+↓ on macOS).',
      params: [SYSTEM_PARAM, STEPS_PARAM],
    },
    {
      id: 'fullscreen',
      label: 'Full screen',
      description: 'Go in or out of full screen (F, or Cmd+F on macOS).',
      params: [SYSTEM_PARAM],
    },
  ],
  toCommands(actionId: string, params: Params): DaemonCommand[] {
    const shortcut = SHORTCUTS[actionId];
    if (!shortcut) throw new AdapterError(`VLC has no action "${actionId}".`);
    // play-pause has no "system" parameter, so fall back to Windows/Linux.
    const command = shortcut[(params.system as System | undefined) ?? 'windows-linux'];
    if (actionId === 'volume-up' || actionId === 'volume-down') {
      return Array.from({ length: params.steps as number }, () => command);
    }
    return [command];
  },
});

export default vlc;
