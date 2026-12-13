import { useEffect, useRef, useState } from 'react';
import { t, type MessageKey } from './i18n';
import { ActivityLog } from './components/ActivityLog';
import { CameraPanel } from './components/CameraPanel';
import { KillSwitch } from './components/KillSwitch';
import { StatusBar } from './components/StatusBar';
import { ActivationScreen } from './screens/ActivationScreen';
import { ConnectScreen, usePairingLink } from './screens/ConnectScreen';
import { GesturesScreen } from './screens/GesturesScreen';
import { MapScreen } from './screens/MapScreen';
import { PackScreen } from './screens/PackScreen';
import { TestScreen } from './screens/TestScreen';
import { useStudio } from './state/studio-context';

const SCREENS = {
  gestures: { label: 'nav.gestures', Component: GesturesScreen },
  test: { label: 'nav.test', Component: TestScreen },
  map: { label: 'nav.map', Component: MapScreen },
  activation: { label: 'nav.activation', Component: ActivationScreen },
  pack: { label: 'nav.pack', Component: PackScreen },
  connect: { label: 'nav.connect', Component: ConnectScreen },
} satisfies Record<string, { label: MessageKey; Component: () => React.JSX.Element }>;

type ScreenId = keyof typeof SCREENS;

export function App() {
  const { state, runtime, memory } = useStudio();
  const [screen, setScreen] = useState<ScreenId>('gestures');
  const mainRef = useRef<HTMLElement>(null);
  const { Component } = SCREENS[screen];

  usePairingLink((token) => {
    setScreen('connect');
    void runtime
      .connectDaemon(token)
      .catch((e: unknown) => runtime.log('error', String(e instanceof Error ? e.message : e)));
  });

  // Warn before leaving with gestures that were never exported, unless "remember on this
  // device" is keeping them (then a warning on every reload would only be noise). If the
  // pack cannot be kept right now (it does not validate), warn as before.
  const atRisk = state.dirty && (!memory.remembering || memory.notKept !== null);
  useEffect(() => {
    if (!atRisk) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = t('pack.unsavedWarning');
      return t('pack.unsavedWarning');
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [atRisk]);

  // Load the tracker in the background so the camera starts quickly.
  useEffect(() => {
    runtime.start();
    runtime.preloadTracker().catch(() => undefined);
    return () => runtime.dispose();
  }, [runtime]);

  const go = (id: ScreenId) => {
    setScreen(id);
    // Move focus to the new section for keyboard and screen-reader users.
    requestAnimationFrame(() => mainRef.current?.querySelector<HTMLElement>('h2')?.focus());
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t('app.skip')}
      </a>
      <header className="app-header">
        <div className="brand">
          <h1>{t('app.title')}</h1>
          <p className="tagline">{t('app.tagline')}</p>
        </div>
        <StatusBar />
        <KillSwitch />
      </header>
      {/* Always mounted: announces "restored from this device" (or why it was not). */}
      <p className={memory.startupNotice ? 'notice' : 'visually-hidden'} role="status">
        {memory.startupNotice}
      </p>
      {state.dirty && (
        <p className={atRisk ? 'unsaved-banner' : 'unsaved-banner is-kept'} role="status">
          {atRisk ? t('pack.unsavedWarning') : t('pack.keptWarning')}{' '}
          <button type="button" className="link-button" onClick={() => go('pack')}>
            {t('nav.pack')}
          </button>
        </p>
      )}
      <nav aria-label={t('nav.label')} className="app-nav">
        <ul>
          {(Object.keys(SCREENS) as ScreenId[]).map((id) => (
            <li key={id}>
              <button
                type="button"
                aria-current={screen === id ? 'page' : undefined}
                onClick={() => go(id)}
              >
                {t(SCREENS[id].label)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {/* DOM order is camera, screen, activity: the reading and focus order, and the
          one-column order on phones. On wide screens the grid puts the activity log
          under the camera, beside the screen (styles.css). */}
      <div className="layout">
        <CameraPanel />
        <main id="main" ref={mainRef} tabIndex={-1} className="content">
          <Component />
        </main>
        <ActivityLog />
      </div>
    </div>
  );
}
