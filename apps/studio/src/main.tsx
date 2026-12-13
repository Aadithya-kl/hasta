import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { setLanguage } from './i18n';
import { StudioProvider } from './state/studio-context';
import './styles.css';

setLanguage(navigator.language);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <StudioProvider>
      <App />
    </StudioProvider>
  </StrictMode>,
);

// Offline support: cache Studio, the hand model and the wasm runtime after the first load.
// The manifest and icons are cached by the service worker itself (see public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(new URL('sw.js', document.baseURI))
      .then(async (registration) => {
        await navigator.serviceWorker.ready;
        const send = (urls: string[]) => {
          const own = urls.filter((u) => u.startsWith(location.origin));
          if (own.length) registration.active?.postMessage({ type: 'cache', urls: own });
        };
        send([location.href.split('#')[0] ?? location.href]);
        // Everything loaded so far, and anything loaded later (the tracker's worker, the
        // wasm runtime and the model can still be on their way, before this worker controls
        // the page). The worker only fetches files it has not cached yet.
        new PerformanceObserver((list) => send(list.getEntries().map((e) => e.name))).observe({
          type: 'resource',
          buffered: true,
        });
      })
      .catch((e: unknown) => console.warn('Offline support unavailable:', e));
  });
}
