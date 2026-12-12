import { useId } from 'react';
import {
  KEY_NAMES,
  checkCommand,
  MODIFIERS,
  isModifier,
  keyLabel,
  type ParamSpec,
  type Params,
} from '@hasta/adapter-sdk';
import type { Gesture } from '@hasta/pack';
import { t } from '../i18n';
import { Slider } from '../components/Slider';
import { useStudio } from '../state/studio-context';

const ORDINARY_KEYS = KEY_NAMES.filter((k) => !isModifier(k));

export function MapScreen() {
  const { state } = useStudio();
  return (
    <section aria-labelledby="map-heading">
      <h2 id="map-heading" tabIndex={-1}>
        {t('map.heading')}
      </h2>
      <p>{t('map.help')}</p>
      {state.pack.gestures.length === 0 ? (
        <p>{t('gestures.empty')}</p>
      ) : (
        <ul className="gesture-list">
          {state.pack.gestures.map((g) => (
            <li key={g.id} className="card">
              <GestureMapping gesture={g} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function GestureMapping({ gesture }: { gesture: Gesture }) {
  const { state, dispatch, runtime } = useStudio();
  const id = useId();
  const { activation } = state.pack;
  const isControl =
    gesture.id === activation.armGestureId || gesture.id === activation.disarmGestureId;
  const binding = state.pack.bindings.find((b) => b.gestureId === gesture.id);
  const adapters = runtime.registry.list();
  const adapter = binding ? runtime.registry.get(binding.adapterId) : undefined;
  const action =
    binding && adapter ? adapter.actions.find((a) => a.id === binding.action) : undefined;

  const setBinding = (
    adapterId: string,
    actionId: string,
    params: Params,
    enabled = binding?.enabled ?? true,
  ) =>
    dispatch({
      type: 'setBinding',
      gestureId: gesture.id,
      binding: { adapterId, action: actionId, params, enabled },
    });

  const update = (
    changes: Partial<Pick<Gesture, 'threshold' | 'cooldownMs' | 'holdMs' | 'repeat'>>,
  ) => dispatch({ type: 'updateGesture', id: gesture.id, changes });

  return (
    <div className="mapping">
      <h3>{gesture.label}</h3>
      {isControl ? (
        <p className="meta">{t('map.controlGesture')}</p>
      ) : (
        <div className="mapping-action">
          <div className="field">
            <label htmlFor={`${id}-adapter`}>{t('map.adapter')}</label>
            <select
              id={`${id}-adapter`}
              value={binding?.adapterId ?? ''}
              onChange={(e) => {
                const next = runtime.registry.get(e.currentTarget.value);
                const first = next?.actions[0];
                if (!next || !first)
                  dispatch({ type: 'setBinding', gestureId: gesture.id, binding: null });
                else setBinding(next.id, first.id, defaults(first.params));
              }}
            >
              <option value="">{t('map.adapter.none')}</option>
              {adapters.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              {binding && !adapter && (
                <option value={binding.adapterId}>{binding.adapterId}</option>
              )}
            </select>
          </div>
          {binding && !adapter && (
            <p className="warning">{t('map.notInstalled', { id: binding.adapterId })}</p>
          )}
          {adapter && binding && (
            <div className="field">
              <label htmlFor={`${id}-action`}>{t('map.action')}</label>
              <select
                id={`${id}-action`}
                value={binding.action}
                onChange={(e) => {
                  const next = adapter.actions.find((a) => a.id === e.currentTarget.value);
                  if (next) setBinding(adapter.id, next.id, defaults(next.params));
                }}
              >
                {adapter.actions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              {action && <p className="hint">{action.description}</p>}
            </div>
          )}
          {adapter &&
            binding &&
            action?.params.map((spec) => (
              <ParamEditor
                key={spec.name}
                spec={spec}
                value={binding.params[spec.name] ?? spec.default}
                onChange={(value) =>
                  setBinding(adapter.id, action.id, { ...binding.params, [spec.name]: value })
                }
              />
            ))}
          {binding && (
            <label className="check">
              <input
                type="checkbox"
                checked={binding.enabled}
                onChange={(e) =>
                  setBinding(
                    binding.adapterId,
                    binding.action,
                    binding.params,
                    e.currentTarget.checked,
                  )
                }
              />
              {t('map.enabled')}
            </label>
          )}
        </div>
      )}

      <div className="tuning">
        <Slider
          label={t('map.threshold')}
          value={gesture.threshold}
          min={0.3}
          max={0.98}
          step={0.01}
          format={(v) => t('common.percent', { value: Math.round(v * 100) })}
          onChange={(threshold) => update({ threshold })}
        />
        <Slider
          label={t('map.cooldown')}
          value={gesture.cooldownMs}
          min={0}
          max={60000}
          step={gesture.cooldownMs >= 5000 ? 1000 : 100}
          format={(v) => t('map.seconds', { value: (v / 1000).toFixed(1) })}
          onChange={(cooldownMs) => update({ cooldownMs })}
        />
        {gesture.kind === 'static' && (
          <>
            <Slider
              label={t('map.hold')}
              value={gesture.holdMs}
              min={0}
              max={5000}
              step={50}
              format={(v) => t('map.seconds', { value: (v / 1000).toFixed(2) })}
              onChange={(holdMs) => update({ holdMs })}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={gesture.repeat}
                onChange={(e) => update({ repeat: e.currentTarget.checked })}
              />
              {t('map.repeat')}
            </label>
          </>
        )}
      </div>
    </div>
  );
}

function defaults(params: readonly ParamSpec[]): Params {
  return Object.fromEntries(params.map((p) => [p.name, p.default]));
}

function ParamEditor({
  spec,
  value,
  onChange,
}: {
  spec: ParamSpec;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const id = useId();
  switch (spec.type) {
    case 'key':
      return (
        <div className="field">
          <label htmlFor={id}>{spec.label}</label>
          <KeySelect id={id} keys={KEY_NAMES} value={String(value)} onChange={onChange} />
        </div>
      );
    case 'keys': {
      const keys = Array.isArray(value) ? (value as string[]) : spec.default;
      const mods = keys.filter(isModifier);
      const key = keys.find((k) => !isModifier(k)) ?? 'c';
      const set = (nextMods: string[], nextKey: string) =>
        onChange([...MODIFIERS.filter((m) => nextMods.includes(m)), nextKey]);
      // Show combo problems (no modifier, or a combo Hasta never sends) right here,
      // instead of only when the gesture fires.
      const problem = checkCommand({ kind: 'key_combo', keys });
      return (
        <fieldset className="field combo">
          <legend>{spec.label}</legend>
          <span>{t('map.combo.modifiers')}</span>
          {MODIFIERS.map((m) => (
            <label key={m} className="check">
              <input
                type="checkbox"
                checked={mods.includes(m)}
                onChange={(e) =>
                  set(e.currentTarget.checked ? [...mods, m] : mods.filter((x) => x !== m), key)
                }
              />
              {keyLabel(m)}
            </label>
          ))}
          <label htmlFor={id}>{t('map.combo.key')}</label>
          <KeySelect id={id} keys={ORDINARY_KEYS} value={key} onChange={(k) => set(mods, k)} />
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
        </fieldset>
      );
    }
    case 'choice':
      return (
        <div className="field">
          <label htmlFor={id}>{spec.label}</label>
          <select id={id} value={String(value)} onChange={(e) => onChange(e.currentTarget.value)}>
            {spec.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      );
    case 'integer':
      return (
        <Slider
          label={spec.label}
          value={typeof value === 'number' ? value : spec.default}
          min={spec.min}
          max={spec.max}
          step={1}
          onChange={onChange}
        />
      );
    case 'boolean':
      return (
        <label className="check">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.currentTarget.checked)}
          />
          {spec.label}
        </label>
      );
  }
}

function KeySelect({
  id,
  keys,
  value,
  onChange,
}: {
  id: string;
  keys: readonly string[];
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
      {keys.map((k) => (
        <option key={k} value={k}>
          {keyLabel(k)}
        </option>
      ))}
    </select>
  );
}
