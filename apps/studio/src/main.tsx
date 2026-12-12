import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Hasta Studio</h1>
      <p>Scaffold. The real Studio arrives in milestone M3.</p>
    </main>
  </StrictMode>,
);
