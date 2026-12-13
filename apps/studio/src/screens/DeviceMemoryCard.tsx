import { useId, useState } from 'react';
import { t } from '../i18n';
import { useStudio } from '../state/studio-context';

/**
 * The opt-in "remember on this device" setting, on the Pack screen. A native checkbox,
 * plain-words explanation of exactly what is stored, and a "forget" button that works
 * whether or not the setting is on.
 */
export function DeviceMemoryCard() {
  const { memory } = useStudio();
  const [busy, setBusy] = useState(false);
  const id = useId();

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const onToggle = (on: boolean) => {
    // Turning it off deletes the stored pack, so ask first. Turning it on is harmless.
    if (!on && !window.confirm(t('memory.offConfirm'))) return;
    void act(() => memory.setRemembering(on));
  };

  const onForget = () => {
    if (window.confirm(t('memory.forgetConfirm'))) void act(memory.forget);
  };

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`}>{t('memory.heading')}</h3>
      <p id={`${id}-explain`}>{t('memory.explain')}</p>
      <p className="hint">{t('memory.sharedDevice')}</p>
      {memory.available ? (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={memory.remembering}
              disabled={!memory.ready || busy}
              aria-describedby={`${id}-explain`}
              onChange={(e) => onToggle(e.currentTarget.checked)}
            />
            {t('memory.toggle')}
          </label>
          {memory.notKept && (
            <p className="warning">{t('memory.notKept', { message: memory.notKept })}</p>
          )}
          {memory.problems && (
            <div className="error">
              <p>{t('memory.problems')}</p>
              <ul>
                {memory.problems.map((e, i) => (
                  <li key={i}>
                    {e.path && <code>{e.path}</code>} {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button
            type="button"
            className="btn btn-danger"
            disabled={!memory.ready || busy}
            onClick={onForget}
          >
            {t('memory.forget')}
          </button>
        </>
      ) : (
        <p className="warning">{t('memory.unavailable')}</p>
      )}
      {/* Always mounted, so screen readers announce the result of each action. */}
      <p className={memory.notice ? 'notice' : 'visually-hidden'} role="status">
        {memory.notice}
      </p>
    </section>
  );
}
