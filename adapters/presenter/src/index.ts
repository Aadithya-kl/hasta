/**
 * presenter: control slides with gestures. Built on os-input's key helpers, which is
 * the pattern most app adapters follow: pick the app's keyboard shortcuts, wrap them in
 * friendly actions.
 */
import { AdapterError, defineAdapter, type DaemonCommand, type Params } from '@hasta/adapter-sdk';
import { keyCombo, keyPress } from '@hasta/adapter-os-input';

/** Shortcuts that start a slideshow from the beginning, per app. */
const START: Record<string, DaemonCommand> = {
  powerpoint: keyPress('f5'),
  'google-slides': keyCombo('ctrl', 'f5'),
  keynote: keyCombo('cmd', 'alt', 'p'),
  libreoffice: keyPress('f5'),
  'pdf-viewer': keyCombo('ctrl', 'l'),
};

const APP_PARAM = {
  name: 'app',
  label: 'Presentation app',
  type: 'choice' as const,
  default: 'powerpoint',
  options: [
    { value: 'powerpoint', label: 'PowerPoint' },
    { value: 'google-slides', label: 'Google Slides' },
    { value: 'keynote', label: 'Keynote' },
    { value: 'libreoffice', label: 'LibreOffice Impress' },
    { value: 'pdf-viewer', label: 'PDF viewer (Acrobat full screen)' },
  ],
};

export const presenter = defineAdapter({
  id: 'presenter',
  name: 'Presenter',
  description: 'Next and previous slide, start and stop a presentation.',
  version: '0.1.0',
  actions: [
    { id: 'next-slide', label: 'Next slide', description: 'Go to the next slide (→).', params: [] },
    {
      id: 'previous-slide',
      label: 'Previous slide',
      description: 'Go back one slide (←).',
      params: [],
    },
    {
      id: 'start-presentation',
      label: 'Start presentation',
      description: 'Start the slideshow from the beginning.',
      params: [APP_PARAM],
    },
    {
      id: 'stop-presentation',
      label: 'Stop presentation',
      description: 'Leave the slideshow (Esc).',
      params: [],
    },
    {
      id: 'blank-screen',
      label: 'Blank the screen',
      description: 'Show a black screen; repeat to come back (B).',
      params: [],
    },
  ],
  toCommands(actionId: string, params: Params): DaemonCommand[] {
    switch (actionId) {
      case 'next-slide':
        return [keyPress('right')];
      case 'previous-slide':
        return [keyPress('left')];
      case 'start-presentation':
        return [START[params.app as string] ?? keyPress('f5')];
      case 'stop-presentation':
        return [keyPress('esc')];
      case 'blank-screen':
        return [keyPress('b')];
      default:
        throw new AdapterError(`Presenter has no action "${actionId}".`);
    }
  },
});

export default presenter;
