/**
 * Every change to the pack goes through this reducer, so edits are easy to follow and
 * test. "dirty" always means the pack has changes that have not been exported, even
 * when the opt-in device memory (device-memory.ts) also keeps a copy on this device.
 */
import type { Activation, Binding, Gesture, Pack } from '@hasta/pack';

export interface PackState {
  pack: Pack;
  dirty: boolean;
}

export type PackAction =
  | { type: 'replace'; pack: Pack }
  /** A pack restored from this device; `exported` says whether it was exported before. */
  | { type: 'restore'; pack: Pack; exported: boolean }
  | { type: 'markSaved' }
  | {
      type: 'meta';
      changes: Partial<Pick<Pack, 'name' | 'id' | 'description' | 'license' | 'notes'>> & {
        authorName?: string;
      };
    }
  | { type: 'addGesture'; gesture: Gesture }
  | {
      type: 'updateGesture';
      id: string;
      changes: Partial<Omit<Gesture, 'id' | 'kind' | 'templates'>>;
    }
  | { type: 'setTemplates'; id: string; templates: Gesture['templates'] }
  | { type: 'removeGesture'; id: string }
  | { type: 'setBinding'; gestureId: string; binding: Omit<Binding, 'gestureId'> | null }
  | { type: 'activation'; changes: Partial<Activation> }
  | { type: 'settings'; gestureSize?: number; mirror?: boolean };

export function packReducer(state: PackState, action: PackAction): PackState {
  const pack = state.pack;
  const changed = (next: Pack): PackState => ({ pack: next, dirty: true });

  switch (action.type) {
    case 'replace':
      return { pack: action.pack, dirty: false };
    case 'restore':
      return { pack: action.pack, dirty: !action.exported };
    case 'markSaved':
      return { ...state, dirty: false };
    case 'meta': {
      const { authorName, ...rest } = action.changes;
      return changed({
        ...pack,
        ...rest,
        author: authorName === undefined ? pack.author : { ...pack.author, name: authorName },
      });
    }
    case 'addGesture':
      return changed({ ...pack, gestures: [...pack.gestures, action.gesture] });
    case 'updateGesture':
      return changed({
        ...pack,
        gestures: pack.gestures.map((g) =>
          g.id === action.id ? ({ ...g, ...action.changes } as Gesture) : g,
        ),
      });
    case 'setTemplates':
      return changed({
        ...pack,
        gestures: pack.gestures.map((g) =>
          g.id === action.id ? ({ ...g, templates: action.templates } as Gesture) : g,
        ),
      });
    case 'removeGesture': {
      const a = pack.activation;
      const armGestureId = a.armGestureId === action.id ? null : a.armGestureId;
      return changed({
        ...pack,
        gestures: pack.gestures.filter((g) => g.id !== action.id),
        bindings: pack.bindings.filter((b) => b.gestureId !== action.id),
        activation: {
          ...a,
          armGestureId,
          disarmGestureId: a.disarmGestureId === action.id ? null : a.disarmGestureId,
          // Armed mode needs an arm gesture (the pack would not validate otherwise), so
          // deleting it switches to "always". The Activation screen shows the mode.
          mode: armGestureId === null ? 'always' : a.mode,
        },
      });
    }
    case 'setBinding': {
      const others = pack.bindings.filter((b) => b.gestureId !== action.gestureId);
      const bindings = action.binding
        ? [...others, { gestureId: action.gestureId, ...action.binding }]
        : others;
      // Keep bindings in gesture order so exported files are tidy.
      const order = new Map(pack.gestures.map((g, i) => [g.id, i]));
      bindings.sort((x, y) => (order.get(x.gestureId) ?? 0) - (order.get(y.gestureId) ?? 0));
      return changed({ ...pack, bindings });
    }
    case 'activation': {
      const activation = { ...pack.activation, ...action.changes };
      // Control gestures (arm/disarm) cannot have bindings.
      const control = new Set(
        [activation.armGestureId, activation.disarmGestureId].filter(Boolean),
      );
      return changed({
        ...pack,
        activation,
        bindings: pack.bindings.filter((b) => !control.has(b.gestureId)),
      });
    }
    case 'settings':
      return changed({
        ...pack,
        settings:
          action.gestureSize === undefined ? pack.settings : { gestureSize: action.gestureSize },
        normalisation:
          action.mirror === undefined
            ? pack.normalisation
            : { ...pack.normalisation, mirror: action.mirror },
      });
    default:
      return state;
  }
}
