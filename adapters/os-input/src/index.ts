/**
 * os-input: the basic reference adapter. Every other keyboard/mouse adapter can be built
 * from these four helpers (see adapters/presenter for an example).
 */
import { AdapterError, defineAdapter, type DaemonCommand, type Params } from '@hasta/adapter-sdk';

export const keyPress = (key: string): DaemonCommand => ({ kind: 'key_press', key });
export const keyCombo = (...keys: string[]): DaemonCommand => ({ kind: 'key_combo', keys });
export const click = (
  button: 'left' | 'right' | 'middle' = 'left',
  count: 1 | 2 = 1,
): DaemonCommand => ({
  kind: 'mouse_click',
  button,
  count,
});
export const scroll = (dx: number, dy: number): DaemonCommand => ({ kind: 'scroll', dx, dy });

const SCROLL: Record<string, [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

export const osInput = defineAdapter({
  id: 'os-input',
  name: 'Keyboard & mouse',
  description: 'Press a key or a shortcut, click, or scroll.',
  version: '0.1.0',
  actions: [
    {
      id: 'key-press',
      label: 'Press a key',
      description: 'Press and release one key.',
      params: [{ name: 'key', label: 'Key', type: 'key', default: 'space' }],
    },
    {
      id: 'key-combo',
      label: 'Press a shortcut',
      description: 'Hold modifier keys and press a key, like Ctrl+C.',
      params: [{ name: 'keys', label: 'Shortcut', type: 'keys', default: ['ctrl', 'c'] }],
    },
    {
      id: 'mouse-click',
      label: 'Click',
      description: 'Click where the pointer is. The pointer is not moved.',
      params: [
        {
          name: 'button',
          label: 'Button',
          type: 'choice',
          default: 'left',
          options: [
            { value: 'left', label: 'Left' },
            { value: 'right', label: 'Right' },
            { value: 'middle', label: 'Middle' },
          ],
        },
        { name: 'double', label: 'Double-click', type: 'boolean', default: false },
      ],
    },
    {
      id: 'scroll',
      label: 'Scroll',
      description: 'Scroll the window under the pointer.',
      params: [
        {
          name: 'direction',
          label: 'Direction',
          type: 'choice',
          default: 'down',
          options: [
            { value: 'up', label: 'Up' },
            { value: 'down', label: 'Down' },
            { value: 'left', label: 'Left' },
            { value: 'right', label: 'Right' },
          ],
        },
        { name: 'amount', label: 'Amount', type: 'integer', min: 1, max: 20, default: 3 },
      ],
    },
  ],
  toCommands(actionId: string, params: Params): DaemonCommand[] {
    switch (actionId) {
      case 'key-press':
        return [keyPress(params.key as string)];
      case 'key-combo':
        return [keyCombo(...(params.keys as string[]))];
      case 'mouse-click':
        return [click(params.button as 'left' | 'right' | 'middle', params.double ? 2 : 1)];
      case 'scroll': {
        const [x, y] = SCROLL[params.direction as string] ?? [0, 1];
        const n = params.amount as number;
        return [scroll(x * n, y * n)];
      }
      default:
        throw new AdapterError(`Keyboard & mouse has no action "${actionId}".`);
    }
  },
});

export default osInput;
