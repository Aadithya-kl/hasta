# Privacy in Hasta

Hasta watches your hands through a camera, so privacy is not a feature we add later: it
shapes how the code is split up. This page explains, in plain words, what data exists, where
it goes, and how the code enforces the promises in the [README](../README.md#the-privacy-promise).

If you find a way to get data out that this page says is impossible, please treat it as a
security issue and follow [SECURITY.md](../SECURITY.md).

## The rules

These are non-negotiable for every contribution:

1. **Camera frames and images are never written to disk or sent over the network.** Only
   landmark numbers exist outside the tracker, and only in memory unless the user exports a
   pack or turns on "remember on this device".
2. **Packs store gesture templates as normalised landmarks only. No images.**
3. **A global kill switch.** One key in Studio (Esc) and one hotkey in the daemon
   (Ctrl+Shift+F12) stop all actions immediately.
4. **The daemon refuses dangerous actions** (shell commands, launching programs, typing
   arbitrary text) in Phase 0.
5. **Hasta never infers or labels a user's health or ability from their movement.**
   Ability notes, if any, are free text the user types.

## What data exists, and where

| Data                                 | Where it lives                                                                   | Leaves the device?                                |
| ------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------- |
| Camera frames                        | Inside `packages/tracker` only: video element → `ImageBitmap` → hand landmarker. | **Never.** Each bitmap is closed right after use. |
| Hand landmarks (21 points × x, y, z) | In memory in Studio: smoothing, recognition, the overlay.                        | Never, unless you export a pack.                  |
| Gesture templates                    | In memory in Studio, normalised (wrist at 0, scaled by palm size, 4 decimals).   | Only inside a `.hasta` file you export and share. |
| Your pack (names, actions, notes)    | In memory in Studio. If you opt in, also in this browser's IndexedDB.            | Only if you export it.                            |
| Actions ("press Right arrow")        | Sent from Studio to the daemon on `127.0.0.1`.                                   | No: the daemon only listens on this computer.     |
| Pairing token                        | Daemon memory and Studio memory (masked on screen).                              | No. Never written to disk or logs.                |

Studio uses no cookies, no `localStorage` and no analytics. By default it uses no
IndexedDB either: when you close or reload the page, everything you recorded is gone, which
is why Studio warns you about unsaved gestures.

**Opt-in: remember on this device.** On the Pack screen there is a switch, off by default,
labelled "Remember on this device (hand-point numbers only)". When you turn it on, Studio
keeps the current pack in this browser's IndexedDB (database `hasta-studio`), on this
device only, and loads it again next time:

- What is stored is exactly the `.hasta` text an export would write (pack name,
  description, author name, licence, settings, normalised landmark templates, actions and
  notes), plus one yes/no flag saying whether it has been exported. Nothing else: no
  pictures or video, no camera names or ids, no pairing token, nothing else from the
  tracker.
- It is written about half a second after each change, and only while the switch is on.
  Starting Studio with the switch off writes nothing, not even an empty database.
- On start-up the stored text goes through the same validation and migration as an
  imported file. If it is not valid, Studio shows why and starts with a new pack.
- Turning the switch off, or pressing "Forget everything on this device", deletes
  everything Studio stored (both ask first). The pack on screen stays until you close
  Studio, so you can still export it.
- Anyone who uses the same browser profile on this device can open Studio and see the
  pack. Your browser's "clear site data" also deletes it.

IndexedDB is local storage, not network: the Content Security Policy and the service worker
are unchanged. The code is in
[`apps/studio/src/state/device-store.ts`](../apps/studio/src/state/device-store.ts) and
[`device-memory.ts`](../apps/studio/src/state/device-memory.ts).

## How the code enforces it

**Frames stay in the tracker.** `packages/tracker` is the only package that touches the
camera. Its public API returns landmark numbers only
(see [`packages/tracker/src/index.ts`](../packages/tracker/src/index.ts)). Frames go to a Web
Worker as transferable `ImageBitmap`s, are processed, and are closed in a `finally` block.
Nothing in the repository encodes a frame to an image, a `Blob` or a data URL. Reviewers
should reject any change that does.

**The daemon never sees images.** The [protocol](protocol.md) has four commands (key
press, key combo, click, scroll) and a 4 KB message limit. There is nowhere to put a picture.

**No network, by construction.**

- Studio's production build carries a Content Security Policy
  ([`apps/studio/vite.config.ts`](../apps/studio/vite.config.ts)) that allows connections
  only to Studio's own address and to `ws://127.0.0.1` / `ws://localhost` (the daemon).
  Even a misbehaving dependency cannot reach the internet from the page.
- MediaPipe Tasks Vision (checked in version 1.4.0) sends usage and performance metrics
  (no images or landmarks) to `odml.pa.googleapis.com` once a minute. Hasta blocks these
  requests in the tracker's fetch guard
  ([`packages/tracker/src/network-guard.ts`](../packages/tracker/src/network-guard.ts)), in
  both the worker and the page. The CSP blocks them a second time.
- The hand model and the WebAssembly runtime are served from Studio's own address (put
  there by `pnpm fetch-models`), not from a CDN. After the first visit, a small service worker
  ([`apps/studio/public/sw.js`](../apps/studio/public/sw.js)) caches Studio so it works
  offline. It only caches Studio's own files (including the web app manifest and icons
  that let you install Studio on a phone or tablet; installing changes nothing about
  what Studio can reach).
- We tested this in headless Chromium: with the camera running and the daemon connected,
  the only host the page contacted was Studio's own.

**The daemon is local and locked down.** It binds to `127.0.0.1` only, checks the `Host`
and `Origin` headers, requires a random pairing token (compared in constant time, with a
lockout after repeated failures), and only performs allow-listed actions. It starts with
the kill switch on. A dropped connection also counts as a kill. See
[protocol.md](protocol.md) and [`daemon/README.md`](../daemon/README.md).

## The hand-tracking model

|               |                                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model         | MediaPipe Hand Landmarker (`hand_landmarker.task`, float16, version 1)                                                                                                                 |
| Source        | `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`                                                                       |
| SHA-256       | `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` (7,819,105 bytes)                                                                                                   |
| Licence       | Apache-2.0, as stated in the model card                                                                                                                                                |
| Documentation | <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker>                                                                                                                |
| Model card    | [Hand Tracking (Lite/Full) with Fairness, Oct 2021](<https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20(Lite_Full)%20with%20Fairness%20Oct%202021.pdf>) |

`pnpm fetch-models` downloads the model once, refuses it if the SHA-256 does not match,
and stores it in `apps/studio/public/models/` (gitignored: we do not redistribute it).
This download, and the npm install, are the only network requests Hasta needs. Both happen
when you set Hasta up, never while it runs. The model card describes how the model was
evaluated across skin tones and regions. Hasta does not retrain or fine-tune it.

## Sharing packs

When you export a pack, the file contains:

- the pack name, description, licence (CC BY 4.0 by default) and author name, all as you
  typed them;
- per gesture: its name, whether it is a shape or a movement, and the normalised landmark
  templates (for movements, also the timing of each frame in milliseconds);
- the actions you chose, thresholds and cooldowns;
- your optional free-text notes.

It contains no images, no device or camera information, no dates of birth, no location and
no measurements of you beyond the hand-point numbers. Hand-point numbers still describe
how _your_ hand moves, so share packs as you would share any personal creation: with people
you are happy to share it with.

## Health and ability

Hasta compares your movements only with the templates _you_ recorded, to decide which
gesture you meant. It does not score how well you move, compare you with other people or
draw conclusions about your health, and it never will. Settings such as "gesture size",
hold time and thresholds exist so that everyone can tune Hasta to their own body, and
they carry no label. If you want to describe your needs in a pack, the notes field is
yours to write in.
