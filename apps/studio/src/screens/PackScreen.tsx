import { useId, useState, type DragEvent } from 'react';
import {
  DEFAULT_PACK_LICENSE,
  packFileName,
  parsePack,
  serializePack,
  slugify,
  validatePack,
  type Pack,
  type PackIssue,
} from '@hasta/pack';
import presenterText from '../../../../packs/examples/one-hand-presenter.hasta?raw';
import mediaText from '../../../../packs/examples/media-controls.hasta?raw';
import { t } from '../i18n';
import { defaultPack, useStudio } from '../state/studio-context';
import { ContributeCard } from './ContributeCard';
import { DeviceMemoryCard } from './DeviceMemoryCard';

// Parsed once: they ship with Studio, so they are known to be valid.
const EXAMPLES = [presenterText, mediaText].flatMap((text) => {
  const parsed = parsePack(text);
  return parsed.ok ? [{ text, id: parsed.pack.id, name: parsed.pack.name }] : [];
});
const LICENSES = [DEFAULT_PACK_LICENSE, 'CC-BY-SA-4.0', 'CC0-1.0', 'Apache-2.0'];

export function PackScreen() {
  const { state, dispatch } = useStudio();
  const [errors, setErrors] = useState<{ title: string; issues: PackIssue[] } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const id = useId();
  const pack = state.pack;

  const load = (text: string) => {
    const result = parsePack(text);
    if (!result.ok) {
      setErrors({ title: t('pack.importErrors'), issues: result.errors });
      setMessage(null);
      return;
    }
    if (state.dirty && !window.confirm(t('pack.replaceConfirm'))) return;
    dispatch({ type: 'replace', pack: result.pack });
    setErrors(null);
    setMessage(t('pack.imported', { name: result.pack.name }));
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrors({
        title: t('pack.importErrors'),
        issues: [{ path: '', message: t('pack.tooBig') }],
      });
      return;
    }
    load(await file.text());
  };

  const exportPack = () => {
    const next: Pack = { ...pack, updated: new Date().toISOString() };
    // Never write a file that Studio itself could not import again.
    const issues = validatePack(next);
    if (issues.length > 0) {
      setErrors({ title: t('pack.exportErrors'), issues });
      setMessage(null);
      return;
    }
    const blob = new Blob([serializePack(next)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = packFileName(next);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    dispatch({ type: 'replace', pack: next });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void readFile(e.dataTransfer.files[0]);
  };

  return (
    <section aria-labelledby="pack-heading">
      <h2 id="pack-heading" tabIndex={-1}>
        {t('pack.heading')}
      </h2>
      <p>{t('pack.help')}</p>

      <div className="card">
        <div className="field">
          <label htmlFor={`${id}-name`}>{t('pack.name')}</label>
          <input
            id={`${id}-name`}
            value={pack.name}
            maxLength={80}
            onChange={(e) => {
              const name = e.currentTarget.value;
              dispatch({ type: 'meta', changes: { name, id: slugify(name, 'my-pack') } });
            }}
          />
          <p className="hint">
            {t('pack.id')}: <code>{packFileName(pack)}</code>
          </p>
        </div>
        <div className="field">
          <label htmlFor={`${id}-desc`}>{t('pack.description')}</label>
          <textarea
            id={`${id}-desc`}
            value={pack.description}
            maxLength={500}
            rows={2}
            onChange={(e) =>
              dispatch({ type: 'meta', changes: { description: e.currentTarget.value } })
            }
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-author`}>{t('pack.author')}</label>
          <input
            id={`${id}-author`}
            value={pack.author.name}
            maxLength={80}
            onChange={(e) =>
              dispatch({ type: 'meta', changes: { authorName: e.currentTarget.value } })
            }
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-license`}>{t('pack.license')}</label>
          <select
            id={`${id}-license`}
            value={pack.license}
            onChange={(e) =>
              dispatch({ type: 'meta', changes: { license: e.currentTarget.value } })
            }
          >
            {[...new Set([...LICENSES, pack.license])].map((l) => (
              <option key={l} value={l}>
                {l === DEFAULT_PACK_LICENSE ? t('pack.license.default') : l}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-notes`}>{t('pack.notes')}</label>
          <textarea
            id={`${id}-notes`}
            value={pack.notes ?? ''}
            maxLength={2000}
            rows={3}
            onChange={(e) => dispatch({ type: 'meta', changes: { notes: e.currentTarget.value } })}
          />
        </div>
        <p className="hint">{t('pack.exportPrivacy')}</p>
        <button
          type="button"
          className="btn btn-primary btn-large"
          onClick={exportPack}
          disabled={!pack.author.name.trim() || !pack.name.trim()}
        >
          {t('pack.export')}
        </button>
      </div>

      {/* Drag and drop is only a shortcut: the file button inside does the same with a keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        className={`card dropzone${dragging ? ' is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <label htmlFor={`${id}-file`} className="btn">
          {t('pack.import')}
        </label>
        <input
          id={`${id}-file`}
          className="visually-hidden"
          type="file"
          accept=".hasta,application/json"
          onChange={(e) => {
            void readFile(e.currentTarget.files?.[0]);
            e.currentTarget.value = '';
          }}
        />
        <span className="hint">{t('pack.importDrop')}</span>
      </div>

      <DeviceMemoryCard />
      <ContributeCard />

      {/* Always mounted, so screen readers announce the message when it appears. */}
      <p className={message ? 'notice' : 'visually-hidden'} role="status">
        {message}
      </p>
      {errors && (
        <div className="error" role="alert">
          <p>{errors.title}</p>
          <ul>
            {errors.issues.map((e, i) => (
              <li key={i}>
                {e.path && <code>{e.path}</code>} {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <h3>{t('pack.examples')}</h3>
      <div className="button-row">
        {EXAMPLES.map((example) => (
          <button key={example.id} type="button" className="btn" onClick={() => load(example.text)}>
            {t('pack.loadExample', { name: example.name })}
          </button>
        ))}
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (!state.dirty || window.confirm(t('pack.replaceConfirm')))
              dispatch({ type: 'replace', pack: defaultPack() });
          }}
        >
          {t('pack.new')}
        </button>
      </div>
    </section>
  );
}
