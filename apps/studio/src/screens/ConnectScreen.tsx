import { useEffect, useId, useState } from 'react';
import { DEFAULT_DAEMON_URL, parsePairingHash } from '@hasta/adapter-sdk';
import { t } from '../i18n';
import { useSnapshot, useStudio } from '../state/studio-context';

export function ConnectScreen() {
  const { runtime } = useStudio();
  const snap = useSnapshot();
  const [token, setToken] = useState('');
  const [show, setShow] = useState(false);
  const [url, setUrl] = useState(DEFAULT_DAEMON_URL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  const connect = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      await runtime.connectDaemon(value, url === DEFAULT_DAEMON_URL ? undefined : url);
      setToken('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const connected = snap.daemonState === 'connected';

  return (
    <section aria-labelledby="connect-heading">
      <h2 id="connect-heading" tabIndex={-1}>
        {t('connect.heading')}
      </h2>
      <p>{t('connect.help')}</p>
      <p className="hint">{t('connect.optional')}</p>

      {connected && snap.welcome ? (
        <div className="card" role="status">
          <p>
            {t('connect.connected', {
              daemon: snap.welcome.daemon,
              platform: snap.welcome.platform,
            })}
          </p>
          {snap.pairedToken && <p>{t('connect.paired', { token: snap.pairedToken })}</p>}
          {snap.daemonStatus.killed && snap.daemonStatus.reason && (
            <p className="warning">{t(`kill.reason.${snap.daemonStatus.reason}`)}</p>
          )}
          <button type="button" className="btn" onClick={() => runtime.disconnectDaemon()}>
            {t('connect.disconnect')}
          </button>
        </div>
      ) : (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            void connect(token);
          }}
        >
          <div className="field">
            <label htmlFor={`${id}-token`}>{t('connect.token')}</label>
            <div className="input-with-button">
              <input
                id={`${id}-token`}
                type={show ? 'text' : 'password'}
                value={token}
                autoComplete="off"
                spellCheck={false}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                onChange={(e) => setToken(e.currentTarget.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={() => setShow((s) => !s)}
                aria-pressed={show}
              >
                {show ? t('connect.hide') : t('connect.show')}
              </button>
            </div>
          </div>
          <details>
            <summary>{t('connect.address')}</summary>
            <div className="field">
              <label htmlFor={`${id}-url`}>{t('connect.address')}</label>
              <input id={`${id}-url`} value={url} onChange={(e) => setUrl(e.currentTarget.value)} />
            </div>
          </details>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || token.trim().length < 8}
          >
            {busy ? t('connect.connecting') : t('connect.connect')}
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}

      <details className="card">
        <summary>{t('connect.howto')}</summary>
        <pre>
          <code>{`cd daemon
python -m venv .venv
.venv\\Scripts\\activate        # Windows
# source .venv/bin/activate     # macOS / Linux
pip install -e .
hasta-daemon`}</code>
        </pre>
      </details>
    </section>
  );
}

/** Pair automatically when Studio is opened with the daemon's #pair= link. */
export function usePairingLink(onToken: (token: string) => void) {
  useEffect(() => {
    const token = parsePairingHash(window.location.hash);
    if (!token) return;
    // Remove the token from the address bar and history straight away.
    history.replaceState(null, '', window.location.pathname + window.location.search);
    onToken(token);
    // Run once on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
