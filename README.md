# Hasta

Hasta lets you control your computer with your own hand gestures, using nothing but a
webcam. You record a gesture in a few seconds (a hand shape like a thumbs-up, or a movement
like a swipe), choose what it should do (next slide, play/pause, a keyboard shortcut) and use
it straight away. There is no account, no cloud and no training on a server: recognition
runs on your device, and gestures you record belong to you. Hasta is open source and
community owned, and is built for anyone who wants to use a computer without touching it:
presenters, cooks with messy hands, people for whom keyboards and mice are tiring or painful,
and tinkerers.

> **Status:** Phases 0–4 of the [roadmap](docs/roadmap.md) are built: Studio, the
> recogniser, packs and the daemon (Phase 0); opt-in on-device memory, a community pack
> registry and the `hasta-pack` tool (1); Commons contributions (2); an installable app for
> phones and tablets (3); and `hasta-lite`, the recogniser in C for microcontrollers (4).
> Nothing has been tested on real hardware by the maintainers yet; see
> [the progress report](docs/phase-1-4-report.md) for what is verified and what is not.

![Hasta Studio: camera with hand points on the left, gesture list on the right](docs/images/studio.png)

<!-- Screenshot placeholder: replace docs/images/studio.png with a real capture. -->

## Quickstart (about 60 seconds)

You need [Node.js 22+](https://nodejs.org) with pnpm (`corepack enable`), Python 3.11+ and a
webcam.

```bash
git clone https://github.com/Aadithya-kl/hasta && cd hasta
pnpm install
pnpm fetch-models          # downloads the hand-tracking model once (checked by SHA-256)
pnpm dev                   # opens Studio at http://127.0.0.1:5173
```

Studio already works on its own: start the camera, record a gesture and try it in **Test**.
To let gestures press real keys, start the daemon in a second terminal:

```bash
cd daemon
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\Activate.ps1
pip install -e .
hasta-daemon --dry-run               # logs key presses; drop --dry-run when you are ready
```

It prints a pairing link. Open it (or paste the token into Studio's **Connect** screen)
and you are done. Prefer [uv](https://docs.astral.sh/uv/)? `uv venv && uv pip install -e .`
works too.

**Stop everything at once:** press **Esc** in Studio, or **Ctrl+Shift+F12** anywhere while
the daemon runs. Actions stay stopped until you press Resume in Studio.

## On a phone or tablet

Studio is an installable web app. Open it in Chrome on Android or Safari on iOS/iPadOS and
choose **Install app** or **Add to Home Screen** from the browser menu. It then opens like
an app and works offline after the first visit. Cameras only work on a secure page, so
serve Studio over HTTPS (it is a static site: `pnpm --filter @hasta/studio build` puts it
in `apps/studio/dist`) or, on Android, forward the computer's `127.0.0.1:5173` to the phone
with Chrome's USB port forwarding.

On a phone you can **record, test and share packs**, with the front or the back camera
(packs work with both). Pressing keys still needs the daemon on a computer: a browser
cannot press keys in other apps. If frames per second drop below 15, close other apps.
Manual checks: [docs/testing-mobile.md](docs/testing-mobile.md).

<img src="docs/images/studio-phone.png" width="300" alt="Hasta Studio on a phone: one column with the Stop all actions button at the top, the section buttons, the camera with Front camera and Back camera choices, then the gesture list">

## The privacy promise

- **Your camera picture never leaves the page.** Frames go straight to the hand tracker in
  your browser and are thrown away. They are never saved to disk and never sent anywhere,
  not even to the Hasta daemon on your own computer.
- **Only numbers exist outside the tracker:** 21 points per hand. They stay in memory and
  are forgotten when you close Studio, unless you export a pack.
- **Remembering is opt-in.** If you turn on "Remember on this device" (off by default),
  Studio keeps your current pack, exactly what an export would contain, in this browser's
  storage on this device only. "Forget everything on this device" deletes it.
- **Packs contain no pictures.** A `.hasta` file holds gesture templates as normalised
  hand-point numbers, the actions you chose, and whatever name and notes you typed.
- **Nothing phones home.** Studio only talks to its own address and to the daemon on
  `127.0.0.1`. It blocks the tracking library's usage reporting and enforces this with a
  Content Security Policy.
- **Hasta never judges your body.** It does not infer or label health or ability from how
  you move. If a pack has notes about ability, you wrote them.

Details, including where the hand model comes from: [docs/privacy.md](docs/privacy.md).

## What is in this repository

| Path                                           | What it is                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`apps/studio`](apps/studio)                   | Hasta Studio: record, test, map and share gestures (React + Vite, works offline).            |
| [`packages/core`](packages/core)               | The recogniser: normalisation, hand-shape matching, movement matching (DTW), the engine.     |
| [`packages/tracker`](packages/tracker)         | Camera and MediaPipe hand tracking in a Web Worker. The only code that sees frames.          |
| [`packages/pack`](packages/pack)               | The `.hasta` pack format: JSON Schema, validation with readable errors, migrations.          |
| [`packages/adapter-sdk`](packages/adapter-sdk) | Write adapters (gesture actions) and talk to the daemon.                                     |
| [`packages/cli`](packages/cli)                 | `hasta-pack`: validate, format, describe and index packs (`pnpm hasta-pack --help`).         |
| [`adapters/`](adapters)                        | Built-in adapters: `os-input` (keys, clicks, scrolling) and `presenter` (slides).            |
| [`daemon/`](daemon)                            | `hasta-daemon` (Python): turns allow-listed actions into key presses, on this computer only. |
| [`embedded/`](embedded)                        | `hasta-lite`: the recogniser in C99 for microcontrollers, and a pack-to-C-header exporter.   |
| [`packs/examples`](packs/examples)             | Example packs: a one-hand presenter and media controls.                                      |
| [`packs/community`](packs/community)           | Community packs, added by pull request. Browse them in [the catalogue](packs/CATALOGUE.md).  |
| [`docs/`](docs)                                | Architecture, protocol, pack format RFC, privacy, accessibility, contributor guides.         |

## Contributing

Hasta grows through its community, and adding an adapter for your favourite app is the
best first step: [write your first adapter in 30 minutes](docs/adapters.md). See
[CONTRIBUTING.md](CONTRIBUTING.md) for the lanes (adapters, gesture packs, core, Studio,
daemon, docs, accessibility) and [docs/good-first-issues.md](docs/good-first-issues.md)
for ready-made tasks.

```bash
pnpm test         # TypeScript tests (Vitest)
pnpm lint         # ESLint + Prettier
pnpm typecheck
cd daemon && pip install -e ".[dev]" && pytest && ruff check .
```

Please read the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues: see
[SECURITY.md](SECURITY.md). How decisions are made: [GOVERNANCE.md](GOVERNANCE.md).

## Licence

Code is licensed under [Apache-2.0](LICENSE). Gesture packs default to
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); each pack states its own licence.
The MediaPipe hand landmarker model is Apache-2.0 and is downloaded, not redistributed:
see [NOTICE](NOTICE).
