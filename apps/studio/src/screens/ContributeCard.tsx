import { useId, useState } from 'react';
import {
  CONSENT_STATEMENTS,
  CONTRIB_CONCEPTS,
  contributionFileName,
  createContribution,
  serializeContribution,
  type ContribConcept,
  type ContribLicense,
  type Gesture,
} from '@hasta/pack';
import { t } from '../i18n';
import { useStudio } from '../state/studio-context';

/**
 * "Contribute to the Commons" (RFC 0003, docs/commons.md). Builds a `.hasta-contrib`
 * file from gestures the person picks and saves it to their computer. Nothing is sent
 * anywhere: submitting the file is a separate, deliberate step outside Studio.
 *
 * Nothing is pre-selected or pre-ticked, the gesture names are never included (only a
 * concept from a fixed list), and the preview lists what is and is not in the file.
 */
const RECORDER = 'hasta-studio/0.1.0';
const MOVEMENT_CONCEPTS = new Set<ContribConcept>([
  'swipe-left',
  'swipe-right',
  'swipe-up',
  'swipe-down',
  'circle-clockwise',
  'circle-counter-clockwise',
  'push',
  'wave',
  'other-dynamic',
]);

function conceptsFor(kind: Gesture['kind']): ContribConcept[] {
  return CONTRIB_CONCEPTS.filter((c) => MOVEMENT_CONCEPTS.has(c) === (kind === 'dynamic'));
}

/** A starting guess from the gesture's id (for example "thumb-up"); the person can change it. */
function guessConcept(gesture: Gesture): ContribConcept {
  const options = conceptsFor(gesture.kind);
  return (
    options.find((c) => c === gesture.id) ??
    (gesture.kind === 'dynamic' ? 'other-dynamic' : 'other-static')
  );
}

function download(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ContributeCard() {
  const { state } = useStudio();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [concepts, setConcepts] = useState<Record<string, ContribConcept>>({});
  const [license, setLicense] = useState<ContribLicense>('CC0-1.0');
  const [attribution, setAttribution] = useState('');
  const [consent, setConsent] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const gestures = state.pack.gestures.filter((g) => g.templates.length > 0);
  const chosen = gestures.filter((g) => included[g.id]);
  const conceptOf = (g: Gesture) => concepts[g.id] ?? guessConcept(g);
  const allConsent = CONSENT_STATEMENTS.every((s) => consent[s.id]);
  const needsName = license === 'CC-BY-4.0' && !attribution.trim();
  const ready = chosen.length > 0 && allConsent && !needsName;

  const summary = chosen.map((g) => ({
    id: g.id,
    concept: conceptOf(g),
    kind: g.kind,
    count: g.templates.length,
  }));

  const save = () => {
    setError(null);
    try {
      const bundle = createContribution({
        pack: state.pack,
        choices: chosen.map((g) => ({ gestureId: g.id, concept: conceptOf(g) })),
        license,
        attribution: license === 'CC-BY-4.0' ? attribution : null,
        consent: CONSENT_STATEMENTS.filter((s) => consent[s.id]).map((s) => s.id),
        recorder: RECORDER,
      });
      download(serializeContribution(bundle), contributionFileName(bundle));
      setNotice(t('contrib.saved', { id: bundle.contributionId }));
      // Consent is per bundle: ask again for the next one.
      setConsent({});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="card" aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`}>{t('contrib.heading')}</h3>
      <p>{t('contrib.intro')}</p>
      {!open ? (
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          {t('contrib.open')}
        </button>
      ) : gestures.length === 0 ? (
        <p className="hint">{t('contrib.noGestures')}</p>
      ) : (
        <>
          <fieldset className="field">
            <legend>{t('contrib.pick')}</legend>
            <ul className="contrib-list">
              {gestures.map((g) => (
                <li key={g.id}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!included[g.id]}
                      onChange={(e) => {
                        const on = e.currentTarget.checked;
                        setIncluded((m) => ({ ...m, [g.id]: on }));
                      }}
                    />
                    {t('contrib.gesture', {
                      label: g.label,
                      count: g.templates.length,
                      kind: t(g.kind === 'static' ? 'contrib.kind.static' : 'contrib.kind.dynamic'),
                    })}
                  </label>
                  <label htmlFor={`${id}-${g.id}-concept`}>{t('contrib.concept')}</label>
                  <select
                    id={`${id}-${g.id}-concept`}
                    value={conceptOf(g)}
                    disabled={!included[g.id]}
                    onChange={(e) => {
                      const value = e.currentTarget.value as ContribConcept;
                      setConcepts((m) => ({ ...m, [g.id]: value }));
                    }}
                  >
                    {conceptsFor(g.kind).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
          </fieldset>

          <fieldset className="field">
            <legend>{t('contrib.license')}</legend>
            <label className="check">
              <input
                type="radio"
                name={`${id}-license`}
                checked={license === 'CC0-1.0'}
                onChange={() => setLicense('CC0-1.0')}
              />
              {t('contrib.license.cc0')}
            </label>
            <label className="check">
              <input
                type="radio"
                name={`${id}-license`}
                checked={license === 'CC-BY-4.0'}
                onChange={() => setLicense('CC-BY-4.0')}
              />
              {t('contrib.license.ccby')}
            </label>
            {license === 'CC-BY-4.0' && (
              <>
                <label htmlFor={`${id}-attribution`}>{t('contrib.attribution')}</label>
                <input
                  id={`${id}-attribution`}
                  value={attribution}
                  maxLength={80}
                  onChange={(e) => setAttribution(e.currentTarget.value)}
                />
              </>
            )}
          </fieldset>

          <fieldset className="field">
            <legend>{t('contrib.consent')}</legend>
            {CONSENT_STATEMENTS.map((s) => (
              <label key={s.id} className="check consent">
                <input
                  type="checkbox"
                  checked={!!consent[s.id]}
                  onChange={(e) => {
                    const on = e.currentTarget.checked;
                    setConsent((m) => ({ ...m, [s.id]: on }));
                  }}
                />
                {s.text}
              </label>
            ))}
          </fieldset>

          <div className="contrib-preview" aria-labelledby={`${id}-preview`}>
            <h4 id={`${id}-preview`}>{t('contrib.preview')}</h4>
            {summary.length === 0 ? (
              <p className="hint">{t('contrib.previewEmpty')}</p>
            ) : (
              <ul>
                {summary.map((s) => (
                  <li key={s.id}>
                    {t('contrib.previewLine', {
                      count: s.count,
                      concept: s.concept,
                      kind: t(s.kind === 'static' ? 'contrib.kind.static' : 'contrib.kind.dynamic'),
                    })}
                  </li>
                ))}
                <li>
                  {license === 'CC0-1.0'
                    ? t('contrib.previewCc0')
                    : t('contrib.previewCcby', { name: attribution.trim() || '…' })}
                </li>
              </ul>
            )}
            <p className="hint">{t('contrib.previewNever')}</p>
          </div>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="btn btn-primary" disabled={!ready} onClick={save}>
            {t('contrib.save')}
          </button>
          {!ready && <p className="hint">{t('contrib.notReady')}</p>}
        </>
      )}
      {/* Always mounted, so the contribution id is announced when the file is saved. */}
      <p className={notice ? 'notice' : 'visually-hidden'} role="status">
        {notice}
      </p>
    </section>
  );
}
