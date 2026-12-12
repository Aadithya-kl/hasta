import { useEffect } from 'react';
import { t } from '../i18n';
import { useSnapshot, useStudio } from '../state/studio-context';

/**
 * The global kill switch: a big button that is always visible, and the Esc key anywhere
 * in Studio. Resuming always needs a deliberate click (never a key held by accident).
 */
export function KillSwitch() {
  const { runtime } = useStudio();
  const snap = useSnapshot();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') runtime.kill();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [runtime]);

  const daemonStopped = snap.daemonState === 'connected' && snap.daemonStatus.killed;
  const stopped = snap.killed || daemonStopped;
  const reason = snap.killed ? 'client' : snap.daemonStatus.reason;

  return (
    <div className={`killswitch${stopped ? ' is-stopped' : ''}`}>
      {/* Always mounted, so "All actions are stopped" is announced the moment it happens. */}
      <p role="status" className={stopped ? undefined : 'visually-hidden'}>
        {stopped && (
          <>
            <strong>{t('kill.stopped')}</strong> {reason ? t(`kill.reason.${reason}`) : null}
          </>
        )}
      </p>
      {stopped ? (
        <>
          <button type="button" className="btn btn-resume" onClick={() => void runtime.resume()}>
            {t('kill.resume')}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="btn btn-kill"
          onClick={() => runtime.kill()}
          aria-keyshortcuts="Escape"
        >
          <span aria-hidden="true">■</span> {t('kill.stop')} <kbd>{t('kill.stopHint')}</kbd>
        </button>
      )}
    </div>
  );
}
