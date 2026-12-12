#!/usr/bin/env node
// Fetches everything Hasta Studio needs to track hands fully offline:
//
//   1. The MediaPipe Hand Landmarker model (hand_landmarker.task), downloaded once from
//      Google's model bucket and checked against a pinned SHA-256.
//   2. The MediaPipe Tasks Vision wasm runtime, copied from node_modules (no download).
//
// Both land in apps/studio/public/, which is gitignored: we do not redistribute the model.
//
// Usage (from the repo root):  pnpm fetch-models
//
// Behind an HTTPS proxy: Node's built-in fetch ignores HTTPS_PROXY unless
// NODE_USE_ENV_PROXY=1 is set (Node >= 22.21 / 24). When HTTPS_PROXY is set, this script
// re-runs itself with NODE_USE_ENV_PROXY=1 for you. If your proxy re-signs TLS, also point
// NODE_EXTRA_CA_CERTS at its CA certificate, e.g.
//   HTTPS_PROXY=http://proxy:3128 NODE_EXTRA_CA_CERTS=/path/ca.pem pnpm fetch-models
// On older Node versions, download MODEL_URL by hand into apps/studio/public/models/ and
// run the script again: it will verify the file and only copy the wasm runtime.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

/** Pinned (versioned) path of the float16 model; ".../float16/latest/..." serves the same file. */
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const MODEL_SHA256 = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const MODEL_SIZE = 7819105;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'apps', 'studio', 'public');
const modelPath = join(publicDir, 'models', 'hand_landmarker.task');
const wasmOutDir = join(publicDir, 'wasm');

// Node's fetch only honours HTTPS_PROXY with NODE_USE_ENV_PROXY=1; re-run ourselves with it.
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
if (proxy && !process.env.NODE_USE_ENV_PROXY) {
  const child = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: 'inherit',
    env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
  });
  process.exit(child.status ?? 1);
}

/** SHA-256 of a file on disk, or null if it does not exist. */
async function fileSha256(path) {
  if (!existsSync(path)) return null;
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

function formatMb(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function fetchModel() {
  if ((await fileSha256(modelPath)) === MODEL_SHA256) {
    console.log(`model  already installed (${modelPath}), checksum OK`);
    return;
  }

  await mkdir(dirname(modelPath), { recursive: true });
  const tmpPath = `${modelPath}.download`;
  console.log(`model  downloading ${MODEL_URL} (${formatMb(MODEL_SIZE)})…`);

  const hash = createHash('sha256');
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const hashing = new Transform({
      transform(chunk, _encoding, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body), hashing, createWriteStream(tmpPath));
  } catch (err) {
    await rm(tmpPath, { force: true });
    console.error(`\nCould not download the hand model: ${err.cause?.message ?? err.message}`);
    if (proxy) console.error('You are behind a proxy; see the comment at the top of this script.');
    process.exit(1);
  }

  const actual = hash.digest('hex');
  if (actual !== MODEL_SHA256) {
    await rm(tmpPath, { force: true });
    console.error(
      '\nThe downloaded model does not match the expected checksum.\n' +
        `  expected sha256 ${MODEL_SHA256}\n` +
        `  got      sha256 ${actual}\n` +
        'It may have changed upstream or the download was corrupted. Nothing was installed.',
    );
    process.exit(1);
  }
  await rename(tmpPath, modelPath);
  console.log(`model  installed ${modelPath}, checksum OK`);
}

async function copyWasm() {
  // Resolve @mediapipe/tasks-vision the same way the tracker package does.
  const require = createRequire(join(root, 'packages', 'tracker', 'package.json'));
  const pkgDir = dirname(require.resolve('@mediapipe/tasks-vision'));
  const srcDir = join(pkgDir, 'wasm');
  const files = (await readdir(srcDir)).filter((f) => f.endsWith('.js') || f.endsWith('.wasm'));
  if (files.length === 0) throw new Error(`No wasm runtime files found in ${srcDir}`);

  await mkdir(wasmOutDir, { recursive: true });
  let copied = 0;
  let total = 0;
  for (const file of files) {
    const from = join(srcDir, file);
    const to = join(wasmOutDir, file);
    total += (await stat(from)).size;
    if ((await fileSha256(to)) === (await fileSha256(from))) continue;
    await copyFile(from, to);
    copied++;
  }
  console.log(
    `wasm   ${files.length} runtime files (${formatMb(total)}) in ${wasmOutDir}` +
      (copied ? `, ${copied} updated` : ', already up to date'),
  );
}

await fetchModel();
await copyWasm();
console.log('Done. Studio can now track hands offline.');
