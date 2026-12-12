import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Content Security Policy for production builds. It is a second privacy guarantee on
 * top of the tracker's own network guard: the page may only talk to its own origin and
 * to the local Hasta daemon, so nothing (not even a misbehaving dependency) can send
 * data off this computer.
 *
 * - 'wasm-unsafe-eval' is needed by MediaPipe's WebAssembly runtime.
 * - 'unsafe-eval' is needed by Ajv, which compiles the pack schema at run time.
 *   (Good first issue: precompile the validator and drop it.)
 * - 'unsafe-inline' styles are needed for React style attributes (meter widths).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self' ws://127.0.0.1:* ws://localhost:*",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: mediastream:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'hasta-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

// Studio is served from 127.0.0.1 only. Everything it needs (code, the MediaPipe
// wasm runtime and the hand model) comes from this origin, so it keeps working
// offline once loaded. See docs/privacy.md.
export default defineConfig({
  base: './',
  plugins: [react(), contentSecurityPolicy()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  worker: { format: 'es' },
  // The main chunk holds MediaPipe's JS glue and the example packs (~270 kB gzip).
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 1200 },
});
