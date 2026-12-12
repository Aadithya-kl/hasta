import { useId } from 'react';
import { t } from '../i18n';
import { Slider } from '../components/Slider';
import { useSnapshot, useStudio } from '../state/studio-context';

export function ActivationScreen() {
  const { state, dispatch, runtime } = useStudio();
  const snap = useSnapshot();
  const id = useId();
  const { activation, settings, normalisation, gestures } = state.pack;
  const choices = gestures;

  return (
    <section aria-labelledby="activation-heading">
      <h2 id="activation-heading" tabIndex={-1}>
        {t('activation.heading')}
      </h2>
      <p>{t('activation.help')}</p>

      <fieldset className="field card">
        <legend>{t('activation.mode')}</legend>
        {(['armed', 'always'] as const).map((mode) => (
          <label key={mode} className="radio">
            <input
              type="radio"
              name={`${id}-mode`}
              checked={activation.mode === mode}
              onChange={() => dispatch({ type: 'activation', changes: { mode } })}
            />
            {t(mode === 'armed' ? 'activation.mode.armed' : 'activation.mode.always')}
          </label>
        ))}
      </fieldset>

      {activation.mode === 'armed' && (
        <div className="card">
          <div className="field">
            <label htmlFor={`${id}-arm`}>{t('activation.arm')}</label>
            <select
              id={`${id}-arm`}
              value={activation.armGestureId ?? ''}
              onChange={(e) =>
                dispatch({
                  type: 'activation',
                  changes: { armGestureId: e.currentTarget.value || null },
                })
              }
            >
              <option value="">{t('activation.choose')}</option>
              {choices.map((g) => (
                <option key={g.id} value={g.id} disabled={g.id === activation.disarmGestureId}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-disarm`}>{t('activation.disarm')}</label>
            <select
              id={`${id}-disarm`}
              value={activation.disarmGestureId ?? ''}
              onChange={(e) =>
                dispatch({
                  type: 'activation',
                  changes: { disarmGestureId: e.currentTarget.value || null },
                })
              }
            >
              <option value="">{t('activation.disarm.none')}</option>
              {choices.map((g) => (
                <option key={g.id} value={g.id} disabled={g.id === activation.armGestureId}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          <Slider
            label={t('activation.idle')}
            value={activation.idleTimeoutMs / 1000}
            min={2}
            max={600}
            step={1}
            format={(v) => t('map.seconds', { value: v })}
            onChange={(v) =>
              dispatch({ type: 'activation', changes: { idleTimeoutMs: Math.round(v * 1000) } })
            }
          />
          <p role="status">
            <strong>{snap.armed ? t('status.armed') : t('status.disarmed')}</strong>
          </p>
          <div className="button-row">
            <button
              type="button"
              className="btn"
              onClick={() => runtime.setArmed(true)}
              disabled={snap.armed || snap.killed}
            >
              {t('activation.armNow')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => runtime.setArmed(false)}
              disabled={!snap.armed}
            >
              {t('activation.disarmNow')}
            </button>
          </div>
        </div>
      )}

      <div className="card">
        <Slider
          label={t('activation.size')}
          value={settings.gestureSize}
          min={0.25}
          max={3}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          hint={t('activation.size.help')}
          minLabel={t('activation.size.small')}
          maxLabel={t('activation.size.large')}
          onChange={(gestureSize) => dispatch({ type: 'settings', gestureSize })}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={normalisation.mirror}
            onChange={(e) => dispatch({ type: 'settings', mirror: e.currentTarget.checked })}
          />
          {t('activation.mirror')}
        </label>
      </div>
    </section>
  );
}
