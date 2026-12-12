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
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(new URL('sw.js', document.baseURI))
      .then(async (registration) => {
        await navigator.serviceWorker.ready;
        const urls = performance
          .getEntriesByType('resource')
          .map((e) => e.name)
          .filter((u) => u.startsWith(location.origin));
        registration.active?.postMessage({
          type: 'cache',
          urls: [location.href.split('#')[0], ...urls],
        });
      })
      .catch((e: unknown) => console.warn('Offline support unavailable:', e));
  });
}
