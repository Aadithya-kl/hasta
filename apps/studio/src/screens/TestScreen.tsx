import { useEffect, useId, useState } from 'react';
import { t } from '../i18n';
import { Meter } from '../components/Meter';
import { useSnapshot, useStudio } from '../state/studio-context';

interface Counters {
  fired: number;
  correct: number;
  falseTriggers: number;
}

const NONE = '__none__';

/**
 * Practise and tune. Counts triggers and false triggers. Actions are not sent unless the
 * user ticks "also run the actions", so testing is always safe.
 */
export function TestScreen() {
  const { state, runtime } = useStudio();
  const snap = useSnapshot();
  const [target, setTarget] = useState<string>(NONE);
  const [counters, setCounters] = useState<Counters>({ fired: 0, correct: 0, falseTriggers: 0 });
  const [lastCounted, setLastCounted] = useState<{ at: number; correct: boolean } | null>(null);
  const [sendActions, setSendActions] = useState(false);
  // WCAG 2.1.4: single-key shortcuts can be turned off (speech input can trigger them).
  const [shortcut, setShortcut] = useState(true);
  const shortcutId = useId();
  const targetId = useId();

  useEffect(() => {
    runtime.setDispatchEnabled(sendActions);
    return () => runtime.setDispatchEnabled(true);
  }, [runtime, sendActions]);

  // Count every recognised gesture (including blocked ones: they are still triggers).
  useEffect(
    () =>
      runtime.onEvent((event) => {
        if (event.type !== 'fired' || event.blockedBy === 'control') return;
        const correct = event.gestureId === target;
        setCounters((c) => ({
          fired: c.fired + 1,
          correct: c.correct + (correct ? 1 : 0),
          falseTriggers: c.falseTriggers + (correct ? 0 : 1),
        }));
        setLastCounted({ at: event.at, correct });
      }),
    [runtime, target],
  );

  const markFalse = () => {
    if (!lastCounted?.correct) return;
    setCounters((c) => ({ ...c, correct: c.correct - 1, falseTriggers: c.falseTriggers + 1 }));
    setLastCounted({ ...lastCounted, correct: false });
  };

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
      if (e.key === 'f' || e.key === 'F') markFalse();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const last = snap.lastFired;
  const scores = snap.staticScores;
  const gestureById = new Map(state.pack.gestures.map((g) => [g.id, g]));

  return (
    <section aria-labelledby="test-heading">
      <h2 id="test-heading" tabIndex={-1}>
        {t('test.heading')}
      </h2>
      <p>{t('test.help')}</p>
      <div className="field">
        <label htmlFor={targetId}>{t('test.target')}</label>
        <select id={targetId} value={target} onChange={(e) => setTarget(e.currentTarget.value)}>
          <option value={NONE}>{t('test.target.none')}</option>
          {state.pack.gestures.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </div>

      {/* Not a live region: the activity log already announces each trigger. */}
      <div className="last-gesture card">
        <h3>{t('test.last')}</h3>
        {last ? (
          <p className="big">
            {last.label}{' '}
            <span className="confidence">
              {t('common.percent', { value: Math.round(last.confidence * 100) })}
            </span>
            {last.blockedBy && (
              <span className="meta">
                {' '}
                · {t(`test.blocked.${last.blockedBy}` as 'test.blocked.killed')}
              </span>
            )}
          </p>
        ) : (
          <p>{t('test.none')}</p>
        )}
      </div>

      <dl className="counters">
        <div>
          <dt>{t('test.fired')}</dt>
          <dd>{counters.fired}</dd>
        </div>
        <div>
          <dt>{t('test.correct')}</dt>
          <dd>{counters.correct}</dd>
        </div>
        <div>
          <dt>{t('test.false')}</dt>
          <dd>{counters.falseTriggers}</dd>
        </div>
      </dl>
      <div className="button-row">
        <button
          type="button"
          className="btn"
          onClick={markFalse}
          disabled={!lastCounted?.correct}
          aria-keyshortcuts={shortcut ? 'F' : undefined}
        >
          {t('test.markFalse')} {shortcut && <kbd>{t('test.markFalseHint')}</kbd>}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setCounters({ fired: 0, correct: 0, falseTriggers: 0 });
            setLastCounted(null);
          }}
        >
          {t('test.reset')}
        </button>
      </div>
      <label className="check" htmlFor={shortcutId}>
        <input
          id={shortcutId}
          type="checkbox"
          checked={shortcut}
          onChange={(e) => setShortcut(e.currentTarget.checked)}
        />
        {t('test.shortcutToggle')}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={sendActions}
          onChange={(e) => setSendActions(e.currentTarget.checked)}
        />
        {t('test.sendActions')}
      </label>

      <h3>{t('test.live')}</h3>
      <div className="meters">
        {scores.map((s) => {
          const g = gestureById.get(s.id);
          return g ? (
            <Meter key={s.id} label={g.label} value={s.confidence} threshold={g.threshold} />
          ) : null;
        })}
        {snap.lastDynamic?.scores.slice(0, 3).map((s) => {
          const g = gestureById.get(s.id);
          return g ? (
            <Meter
              key={`d-${s.id}`}
              label={t('test.lastMovement', { label: g.label })}
              value={s.confidence}
              threshold={g.threshold}
            />
          ) : null;
        })}
      </div>
    </section>
  );
}
