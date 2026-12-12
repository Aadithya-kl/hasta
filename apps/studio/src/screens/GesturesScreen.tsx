import { useEffect, useId, useRef, useState } from 'react';
import {
  suggestDynamicThreshold,
  suggestStaticThreshold,
  type ThresholdSuggestion,
} from '@hasta/core';
import {
  createDynamicGesture,
  createStaticGesture,
  uniqueId,
  type DynamicTemplate,
  type Gesture,
  type Handedness,
  type StaticTemplate,
} from '@hasta/pack';
import { t } from '../i18n';
import { captureDynamic, captureStatic } from '../runtime/recorder';
import { useSnapshot, useStudio } from '../state/studio-context';

const STATIC_MIN = 3;
const STATIC_MAX = 5;
const DYNAMIC_MIN = 3;
/** Most templates a gesture may hold (pack schema limits). */
const STATIC_LIMIT = 20;
const DYNAMIC_LIMIT = 10;

type Kind = Gesture['kind'];

interface RecordingTarget {
  /** Existing gesture to add to / replace, or null for a new one. */
  gestureId: string | null;
  label: string;
  kind: Kind;
  handedness: Handedness;
  /** Keep the existing templates and add more. */
  append: boolean;
}

export function GesturesScreen() {
  const { state, dispatch } = useStudio();
  const [target, setTarget] = useState<RecordingTarget | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // After the recorder closes or a gesture is deleted, put focus back on the heading
  // so keyboard and screen-reader users are not dropped at the top of the page.
  const [focusRequest, setFocusRequest] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusRequest > 0 && !target) headingRef.current?.focus();
  }, [focusRequest, target]);

  if (target) {
    return (
      <Recorder
        target={target}
        onDone={(text) => {
          setTarget(null);
          setMessage(text);
          setFocusRequest((n) => n + 1);
        }}
      />
    );
  }

  return (
    <section aria-labelledby="gestures-heading">
      <h2 id="gestures-heading" tabIndex={-1} ref={headingRef}>
        {t('gestures.heading')}
      </h2>
      {/* Always mounted, so screen readers announce the message when it changes. */}
      <p className={message ? 'notice' : 'visually-hidden'} role="status">
        {message}
      </p>
      <NewGestureForm onStart={setTarget} />
      {state.pack.gestures.length === 0 ? (
        <p>{t('gestures.empty')}</p>
      ) : (
        <ul className="gesture-list">
          {state.pack.gestures.map((g) => (
            <li key={g.id} className="card">
              <GestureRow
                gesture={g}
                onRecord={(append) =>
                  setTarget({
                    gestureId: g.id,
                    label: g.label,
                    kind: g.kind,
                    handedness: g.handedness,
                    append,
                  })
                }
                onDelete={() => {
                  if (window.confirm(t('gestures.deleteConfirm', { label: g.label }))) {
                    dispatch({ type: 'removeGesture', id: g.id });
                    setMessage(t('gestures.deleted', { label: g.label }));
                    setFocusRequest((n) => n + 1);
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function GestureRow({
  gesture,
  onRecord,
  onDelete,
}: {
  gesture: Gesture;
  onRecord: (append: boolean) => void;
  onDelete: () => void;
}) {
  const { dispatch } = useStudio();
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(gesture.label);
  const inputId = useId();
  const max = gesture.kind === 'static' ? STATIC_LIMIT : DYNAMIC_LIMIT;

  return (
    <div className="gesture-row">
      <div className="gesture-info">
        {editing ? (
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (label.trim())
                dispatch({
                  type: 'updateGesture',
                  id: gesture.id,
                  changes: { label: label.trim().slice(0, 60) },
                });
              setEditing(false);
            }}
          >
            <label htmlFor={inputId} className="visually-hidden">
              {t('gestures.name')}
            </label>
            <input
              id={inputId}
              value={label}
              maxLength={60}
              onChange={(e) => setLabel(e.currentTarget.value)}
              ref={(el) => el?.focus()}
            />
            <button type="submit" className="btn">
              {t('common.ok')}
            </button>
          </form>
        ) : (
          <h3>{gesture.label}</h3>
        )}
        <p className="meta">
          {t(gesture.kind === 'static' ? 'gestures.kind.static' : 'gestures.kind.dynamic')} ·{' '}
          {t('gestures.samples', { count: gesture.templates.length })} ·{' '}
          {t('gestures.threshold', { value: Math.round(gesture.threshold * 100) })}
        </p>
      </div>
      <div className="button-row">
        <button
          type="button"
          className="btn"
          onClick={() => onRecord(true)}
          disabled={gesture.templates.length >= max}
        >
          {t('gestures.addSample')}
        </button>
        <button type="button" className="btn" onClick={() => onRecord(false)}>
          {t('gestures.rerecord')}
        </button>
        <button type="button" className="btn" onClick={() => setEditing(true)}>
          {t('gestures.rename')}
        </button>
        <button type="button" className="btn btn-danger" onClick={onDelete}>
          {t('gestures.delete')}
        </button>
      </div>
    </div>
  );
}

function NewGestureForm({ onStart }: { onStart: (target: RecordingTarget) => void }) {
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<Kind>('static');
  const [hand, setHand] = useState<Handedness>('any');
  const id = useId();

  return (
    <form
      className="card new-gesture"
      onSubmit={(e) => {
        e.preventDefault();
        const name = label.trim();
        if (name)
          onStart({
            gestureId: null,
            label: name.slice(0, 60),
            kind,
            handedness: hand,
            append: false,
          });
      }}
    >
      <h3>{t('gestures.new')}</h3>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t('gestures.name')}</label>
        <input
          id={`${id}-name`}
          value={label}
          maxLength={60}
          required
          placeholder={t('gestures.namePlaceholder')}
          onChange={(e) => setLabel(e.currentTarget.value)}
        />
      </div>
      <fieldset className="field">
        <legend>{t('gestures.kind')}</legend>
        {(['static', 'dynamic'] as const).map((k) => (
          <label key={k} className="radio">
            <input
              type="radio"
              name={`${id}-kind`}
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
            />
            {t(k === 'static' ? 'gestures.kind.static' : 'gestures.kind.dynamic')}
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor={`${id}-hand`}>{t('gestures.hand')}</label>
        <select
          id={`${id}-hand`}
          value={hand}
          onChange={(e) => setHand(e.currentTarget.value as Handedness)}
        >
          <option value="any">{t('gestures.hand.any')}</option>
          <option value="left">{t('gestures.hand.left')}</option>
          <option value="right">{t('gestures.hand.right')}</option>
        </select>
      </div>
      <button type="submit" className="btn btn-primary">
        {t('gestures.new')}
      </button>
    </form>
  );
}

function Recorder({
  target,
  onDone,
}: {
  target: RecordingTarget;
  onDone: (message: string | null) => void;
}) {
  const { state, dispatch, runtime } = useStudio();
  const snap = useSnapshot();
  const existing = target.gestureId
    ? state.pack.gestures.find((g) => g.id === target.gestureId)
    : undefined;
  const [templates, setTemplates] = useState<Array<StaticTemplate | DynamicTemplate>>(
    target.append && existing ? [...existing.templates] : [],
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [withCountdown, setWithCountdown] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const isStatic = target.kind === 'static';
  const min = isStatic ? STATIC_MIN : DYNAMIC_MIN;
  // Each session records up to a few new samples on top of any kept ones.
  const [startCount] = useState(templates.length);
  const max = Math.min(
    isStatic ? STATIC_LIMIT : DYNAMIC_LIMIT,
    startCount + (isStatic ? STATIC_MAX : DYNAMIC_MIN + 2),
  );
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Never send actions while recording.
  useEffect(() => {
    runtime.setDispatchEnabled(false);
    headingRef.current?.focus();
    return () => {
      runtime.setDispatchEnabled(true);
      abortRef.current?.abort();
    };
  }, [runtime]);

  const others = state.pack.gestures.filter(
    (g) => g.id !== target.gestureId && g.kind === target.kind,
  );
  let suggestion: ThresholdSuggestion | null = null;
  if (templates.length >= 2) {
    suggestion = isStatic
      ? suggestStaticThreshold(
          (templates as StaticTemplate[]).map((x) => x.landmarks),
          others.map((g) => ({
            id: g.label,
            templates: (g.templates as StaticTemplate[]).map((x) => x.landmarks),
          })),
        )
      : suggestDynamicThreshold(
          (templates as DynamicTemplate[]).map((x) => x.frames),
          others.map((g) => ({
            id: g.label,
            templates: (g.templates as DynamicTemplate[]).map((x) => x.frames),
          })),
        );
  }

  const capture = async () => {
    setProblem(null);
    if (snap.camera !== 'on') {
      setProblem(t('record.cameraOff'));
      return;
    }
    setBusy(true);
    if (isStatic && withCountdown) {
      for (let n = 3; n > 0; n--) {
        setCountdown(n);
        await new Promise((r) => setTimeout(r, 1000));
      }
      setCountdown(null);
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const subscribe = (l: Parameters<typeof runtime.onFrame>[0]) => runtime.onFrame(l);
    const mirror = state.pack.normalisation.mirror;
    const result = isStatic
      ? await captureStatic(subscribe, mirror, controller.signal)
      : await captureDynamic(subscribe, mirror, state.pack.settings.gestureSize, controller.signal);
    setBusy(false);
    if (result.ok) setTemplates((list) => [...list, result.template]);
    else if (result.reason === 'no-hand') setProblem(t('record.noHand'));
    else if (result.reason === 'too-small') setProblem(t('record.tooSmall'));
  };

  const save = () => {
    const threshold = suggestion?.threshold;
    if (existing) {
      dispatch({
        type: 'setTemplates',
        id: existing.id,
        templates: templates as Gesture['templates'],
      });
      if (threshold !== undefined && !target.append) {
        dispatch({ type: 'updateGesture', id: existing.id, changes: { threshold } });
      }
    } else {
      const id = uniqueId(
        target.label,
        state.pack.gestures.map((g) => g.id),
      );
      const gesture = isStatic
        ? createStaticGesture(id, target.label, templates as StaticTemplate[])
        : createDynamicGesture(id, target.label, templates as DynamicTemplate[]);
      gesture.handedness = target.handedness;
      if (threshold !== undefined) gesture.threshold = threshold;
      dispatch({ type: 'addGesture', gesture });
    }
    onDone(t('record.saved', { label: target.label }));
  };

  return (
    <section aria-labelledby="record-heading" className="recorder">
      <h2 id="record-heading" ref={headingRef} tabIndex={-1}>
        {t('record.heading', { label: target.label })}
      </h2>
      <p>
        {isStatic
          ? t('record.static.help', { min: STATIC_MIN, max: STATIC_MAX })
          : t('record.dynamic.help', { min: DYNAMIC_MIN })}
      </p>
      <p className="progress" role="status" aria-live="polite">
        {isStatic
          ? t('record.progress', { count: templates.length, min: STATIC_MIN, max })
          : t('record.progressDynamic', { count: templates.length, min: DYNAMIC_MIN })}
        {busy && !isStatic && <> · {t('record.waiting')}</>}
        {countdown !== null && <> · {t('record.countdownLeft', { n: countdown })}</>}
      </p>
      <ol className="sample-dots" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <li key={i} className={i < templates.length ? 'done' : i < min ? 'needed' : ''} />
        ))}
      </ol>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {isStatic && (
        <label className="check">
          <input
            type="checkbox"
            checked={withCountdown}
            onChange={(e) => setWithCountdown(e.currentTarget.checked)}
          />
          {t('record.countdown')}
        </label>
      )}
      <div className="button-row">
        <button
          type="button"
          className="btn btn-primary btn-large"
          onClick={() => void capture()}
          disabled={busy || templates.length >= max}
        >
          {isStatic ? t('record.capture') : t('record.start')}
        </button>
        {busy && !isStatic && (
          <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
            {t('record.cancel')}
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => setTemplates((list) => list.slice(0, -1))}
          disabled={busy || templates.length === 0}
        >
          {t('record.undo')}
        </button>
      </div>
      {suggestion && (
        <div className="notice" role="status">
          <p>{t('record.suggested', { value: Math.round(suggestion.threshold * 100) })}</p>
          {suggestion.conflict && (
            <p className="warning">
              {t('record.conflict', {
                other: suggestion.conflict.id,
                value: Math.round(suggestion.conflict.confidence * 100),
              })}
            </p>
          )}
        </div>
      )}
      <div className="button-row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={save}
          disabled={busy || templates.length < min}
        >
          {t('record.save')}
        </button>
        <button type="button" className="btn" onClick={() => onDone(null)}>
          {t('record.cancel')}
        </button>
      </div>
    </section>
  );
}
