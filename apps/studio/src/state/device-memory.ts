/**
 * The opt-in "remember on this device" behaviour, as one React hook used by
 * StudioProvider. Storage itself is in device-store.ts; this file decides when to read
 * and write:
 *
 * - On start-up, read what is stored. A valid pack is restored through `parsePack`
 *   (validated and migrated exactly like an imported file); an invalid one is reported
 *   and left alone, so a pack from a newer Studio is not overwritten by accident.
 * - While remembering is on, keep the pack ~500 ms after the last change, and at once
 *   when the page is hidden or closed.
 * - Nothing is written while remembering is off.
 */
import { useCallback, useEffect, useRef, useState, type Dispatch } from 'react';
import { parsePack, validatePack, type PackIssue } from '@hasta/pack';
import { t } from '../i18n';
import type { DeviceStore } from './device-store';
import type { PackAction, PackState } from './pack-reducer';

/** Wait this long after the last edit before writing, so typing a name is one write. */
export const SAVE_DELAY_MS = 500;

export interface DeviceMemory {
  /** False when the browser offers no storage (the setting is then not shown). */
  available: boolean;
  /** True once anything stored has been read; the switch waits for this. */
  ready: boolean;
  remembering: boolean;
  /** Start-up result ("restored", "could not be loaded"), shown at the top of Studio. */
  startupNotice: string | null;
  /** Result of the last switch or forget action, shown next to the setting. */
  notice: string | null;
  /** Why the stored pack could not be restored. */
  problems: PackIssue[] | null;
  /** Why the latest changes are not being kept (the pack does not validate right now). */
  notKept: string | null;
  setRemembering(on: boolean): Promise<void>;
  forget(): Promise<void>;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstIssue(issues: PackIssue[]): string | null {
  const issue = issues[0];
  if (!issue) return null;
  return issue.path ? `${issue.path}: ${issue.message}` : issue.message;
}

export function useDeviceMemory(
  store: DeviceStore | null,
  state: PackState,
  dispatch: Dispatch<PackAction>,
): DeviceMemory {
  const [ready, setReady] = useState(store === null);
  const [remembering, setRememberingState] = useState(false);
  const [startupNotice, setStartupNotice] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problems, setProblems] = useState<PackIssue[] | null>(null);
  const [notKept, setNotKept] = useState<string | null>(null);

  // Async callbacks read these refs, so they always see the latest values.
  const latest = useRef(state);
  const rememberingRef = useRef(false);
  // The pack and dirty flag that are already stored (or deliberately left unwritten).
  const kept = useRef<PackState | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Store calls run one after another, so a slow save can never land after "forget".
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    latest.current = state;
  });

  const run = useCallback(<T>(op: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(op);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  // Start-up: restore what is stored, if anything.
  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    run(() => store.load())
      .then((stored) => {
        if (cancelled) return;
        if (stored) {
          rememberingRef.current = true;
          setRememberingState(true);
          if (stored.packText !== null) {
            const result = parsePack(stored.packText);
            if (result.ok) {
              dispatch({ type: 'restore', pack: result.pack, exported: stored.exported });
              kept.current = { pack: result.pack, dirty: !stored.exported };
              setStartupNotice(t('memory.restored', { name: result.pack.name }));
              return;
            }
            setProblems(result.errors);
            setStartupNotice(t('memory.restoreFailed'));
          }
        }
        // Nothing to write until the person changes something.
        kept.current = latest.current;
      })
      .catch((error: unknown) => {
        if (!cancelled) setStartupNotice(t('memory.error', { message: describe(error) }));
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [store, dispatch, run]);

  /** Write the latest pack now, if remembering is on and it changed. */
  const persist = useCallback((): void => {
    const current = latest.current;
    if (!store || !rememberingRef.current) return;
    if (kept.current?.pack === current.pack && kept.current.dirty === current.dirty) return;
    // Only keep packs that would load again; otherwise keep the last good copy.
    const issue = firstIssue(validatePack(current.pack));
    setNotKept(issue);
    if (issue) return;
    kept.current = current;
    run(async () => {
      if (rememberingRef.current) await store.save(current.pack, !current.dirty);
    })
      .then(() => {
        // The old (restored or broken) copy has now been replaced.
        setProblems(null);
        setStartupNotice(null);
      })
      .catch((error: unknown) => {
        kept.current = null; // try again on the next change
        setNotice(t('memory.error', { message: describe(error) }));
      });
  }, [store, run]);

  // Debounced save after every pack change.
  useEffect(() => {
    if (!ready || !remembering) return;
    const timer = setTimeout(() => {
      pending.current = null;
      persist();
    }, SAVE_DELAY_MS);
    pending.current = timer;
    return () => {
      clearTimeout(timer);
      pending.current = null;
    };
  }, [ready, remembering, state.pack, state.dirty, persist]);

  // Do not lose the last half second of edits when the tab is hidden or closed.
  useEffect(() => {
    const flush = () => {
      if (pending.current === null) return;
      clearTimeout(pending.current);
      pending.current = null;
      persist();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [persist]);

  /** Delete everything stored and stop remembering. */
  const wipe = useCallback(
    async (message: string) => {
      if (!store) return;
      // Stop first, so no new save is queued behind the delete.
      rememberingRef.current = false;
      setRememberingState(false);
      try {
        await run(() => store.clear());
        kept.current = null;
        setProblems(null);
        setNotKept(null);
        setStartupNotice(null);
        setNotice(message);
      } catch (error) {
        setNotice(t('memory.error', { message: describe(error) }));
      }
    },
    [store, run],
  );

  const setRemembering = useCallback(
    async (on: boolean) => {
      if (!store) return;
      if (!on) return wipe(t('memory.off'));
      const current = latest.current;
      const issue = firstIssue(validatePack(current.pack));
      try {
        // Storing the flag is the opt-in, so write at once rather than after a delay.
        await run(() => store.save(issue ? null : current.pack, !current.dirty));
        kept.current = issue ? null : current;
        rememberingRef.current = true;
        setRememberingState(true);
        setNotKept(issue);
        setNotice(t('memory.on'));
      } catch (error) {
        setNotice(t('memory.error', { message: describe(error) }));
      }
    },
    [store, run, wipe],
  );

  const forget = useCallback(() => wipe(t('memory.forgotten')), [wipe]);

  return {
    available: store !== null,
    ready,
    remembering,
    startupNotice,
    notice,
    problems,
    notKept,
    setRemembering,
    forget,
  };
}
