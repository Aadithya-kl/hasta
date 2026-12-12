import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Studio is served from 127.0.0.1 only. Everything it needs (code, the MediaPipe
// wasm runtime and the hand model) is served from this origin, so it keeps working
// offline once loaded. See docs/privacy.md.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true },
});
