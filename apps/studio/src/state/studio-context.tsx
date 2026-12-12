import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
} from 'react';
import { createPack, type Pack } from '@hasta/pack';
import { t } from '../i18n';
import { Runtime, type Snapshot } from '../runtime/runtime';
import { packReducer, type PackAction, type PackState } from './pack-reducer';

interface StudioContextValue {
  state: PackState;
  dispatch: Dispatch<PackAction>;
  runtime: Runtime;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function defaultPack(): Pack {
  return createPack({ name: t('pack.defaultName'), authorName: t('pack.defaultAuthor') });
}

export function StudioProvider({
  children,
  runtime: given,
}: {
  children: ReactNode;
  runtime?: Runtime;
}) {
  const [state, dispatch] = useReducer(packReducer, undefined, () => ({
    pack: given?.getPack() ?? defaultPack(),
    dirty: false,
  }));
  // Created once; a lazy useState initialiser is the idiomatic "instance per mount".
  const [runtime] = useState(() => given ?? new Runtime(state.pack));

  // Keep the engine in step with the pack.
  useEffect(() => {
    runtime.setPack(state.pack);
  }, [runtime, state.pack]);

  return (
    <StudioContext.Provider value={{ state, dispatch, runtime }}>{children}</StudioContext.Provider>
  );
}

export function useStudio(): StudioContextValue {
  const value = useContext(StudioContext);
  if (!value) throw new Error('useStudio must be used inside <StudioProvider>');
  return value;
}

/** The live runtime snapshot (refreshed ~10 times a second). */
export function useSnapshot(): Snapshot {
  const { runtime } = useStudio();
  return useSyncExternalStore(runtime.subscribe, runtime.getSnapshot);
}
