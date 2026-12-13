# Contributing to Hasta

Welcome, and thank you for being here.

Hasta lets anyone record their own hand gestures with a webcam in under a minute and map
them to actions on their computer. It is community-owned, and it gets better with every
person who helps: by writing code, recording a gesture pack, translating, testing on a new
computer, or telling us what is hard to use.

You do not need to be an expert. If something in this guide is unclear, that is a bug in
the guide. Please open an issue or ask in your pull request.

## Contents

- [The privacy promise](#the-privacy-promise)
- [Your first contribution in one evening](#your-first-contribution-in-one-evening)
- [Set up your computer](#set-up-your-computer)
- [Repository map](#repository-map)
- [Contribution lanes](#contribution-lanes)
- [Development workflow](#development-workflow)
- [Testing rules](#testing-rules)
- [Accessibility checklist for UI changes](#accessibility-checklist-for-ui-changes)
- [Licensing of contributions](#licensing-of-contributions)
- [Community](#community)

## The privacy promise

Hasta runs entirely on your device. Camera frames are processed in memory and then thrown
away. They are never saved to disk and never sent over the network, not to us and not to
anyone else. Gesture packs hold only normalised hand-landmark numbers, never images. Every
contribution must keep this promise, including tests, fixtures, logs and bug reports. The
full list of safety principles is in [GOVERNANCE.md](GOVERNANCE.md#safety-principles-non-negotiable).

## Your first contribution in one evening

A realistic path for a first evening (about 2 to 3 hours):

1. **Read** this guide and skim [docs/rfcs/0001-pack-format.md](docs/rfcs/0001-pack-format.md)
   (sections 1 to 4) so you know what a pack is. (15 minutes)
2. **Set up** your computer using the steps below and run the tests. (30 minutes)
3. **Try Studio.** Run `pnpm dev`, record two gestures, test them, and export a pack.
   Write down anything that confused you. (20 minutes)
4. **Pick a small task** from [docs/good-first-issues.md](docs/good-first-issues.md) or the
   `good first issue` label on GitHub. Comment on the issue to say you are working on it.
   (10 minutes)
5. **Make the change**, run `pnpm lint`, `pnpm typecheck` and `pnpm test`, and open a pull
   request. Fill in the template. (1 to 2 hours)

Confusing moments from step 3 are valuable. Even if you write no code, an issue that says
"I got stuck here" is a real contribution.

## Set up your computer

You need:

- **Node.js 22 or newer** (an LTS release) and **pnpm** (install pnpm with `corepack enable`).
- **Python 3.11 or newer**, only if you work on the daemon.
- **Git**.
- A webcam, only if you want to record gestures. Tests do not need one.

### Windows

Use PowerShell.

```powershell
git clone https://github.com/Aadithya-kl/hasta.git
cd hasta
corepack enable
pnpm install
pnpm fetch-models   # downloads the MediaPipe hand model into apps/studio/public
pnpm dev            # starts Studio at http://localhost:5173
```

In a second terminal, check that everything passes:

```powershell
pnpm lint
pnpm typecheck
pnpm test
```

To work on the daemon:

```powershell
cd daemon
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"
pytest
ruff check .
```

If PowerShell refuses to run the `activate` script, run
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, then try again.

### macOS and Linux

```bash
git clone https://github.com/Aadithya-kl/hasta.git
cd hasta
corepack enable
pnpm install
pnpm fetch-models
pnpm dev
```

Checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

Daemon:

```bash
cd daemon
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest
ruff check .
```

Notes:

- You can use [uv](https://docs.astral.sh/uv/) instead of `pip` and `venv` if you like.
  It is optional.
- On **macOS**, the daemon needs Accessibility permission to send key presses (System
  Settings → Privacy & Security → Accessibility). Your browser needs Camera permission for
  Studio.
- On **Linux**, the daemon needs an X11 session for `pynput` to send input. Wayland support
  is limited.

### Editor

If you use VS Code, accept the recommended extensions (ESLint, Prettier, Ruff, Python).
They are listed in `.vscode/extensions.json`.

## Repository map

| Path                   | What it is                                                                         | Language   |
| ---------------------- | ---------------------------------------------------------------------------------- | ---------- |
| `packages/core`        | Landmark normalisation and the recogniser (static k-NN and DTW). Pure, no browser. | TypeScript |
| `packages/tracker`     | Wrapper around the MediaPipe HandLandmarker, running in a web worker.              | TypeScript |
| `packages/pack`        | The `.hasta` pack schema and validation.                                           | TypeScript |
| `packages/adapter-sdk` | The `Adapter` interface and the WebSocket `DaemonClient`.                          | TypeScript |
| `packages/cli`         | `hasta-pack`: validate, format, describe and index packs from the command line.    | TypeScript |
| `apps/studio`          | The Studio web app: record, test, tune, map and export packs (React and Vite).     | TypeScript |
| `daemon/`              | Local WebSocket server that turns allow-listed commands into input (pynput).       | Python     |
| `adapters/os-input`    | Adapter for general keyboard and mouse actions.                                    | TypeScript |
| `adapters/presenter`   | Adapter for slide presentations.                                                   | TypeScript |
| `packs/examples`       | Example gesture packs.                                                             | JSON       |
| `packs/community`      | The community pack registry: packs shared by pull request.                         | JSON       |
| `docs/`                | Protocol, RFCs, adapter guide, accessibility notes.                                | Markdown   |
| `scripts/`             | Repository scripts, such as `fetch-models`.                                        | JavaScript |

## Contribution lanes

Work is organised into **lanes**. Each lane has its own maintainers who review pull
requests in that lane. See [GOVERNANCE.md](GOVERNANCE.md#contribution-lanes) for the
current list of maintainers. Right now every lane is maintained by @Aadithya-kl, and we
are looking for co-maintainers.

### Adapters

- **What to do:** Write an adapter that maps gestures to actions in an app or context,
  such as a media player, a drawing tool or a game. Improve the adapter SDK.
- **Where:** `adapters/`, `packages/adapter-sdk`. Start with [docs/adapters.md](docs/adapters.md).
- **Reviewed by:** Adapters lane maintainers.
- **Note:** Adapters can only use the daemon's four command kinds. If you need something
  else, open an issue first. Some things (typing text, launching programs) will not be
  added.

### Gesture packs

- **What to do:** Record and share a useful gesture pack in the community registry,
  improve the example packs, or improve pack validation and the `hasta-pack` tool.
- **Where:** `packs/community`, `packs/examples`, `packages/pack`, `packages/cli`. Read
  [docs/rfcs/0001-pack-format.md](docs/rfcs/0001-pack-format.md) (the format) and
  [docs/rfcs/0002-pack-registry.md](docs/rfcs/0002-pack-registry.md) (the registry).
- **How to share a pack:** export it from Studio, save it as
  `packs/community/<your-github-username>/<pack-id>.hasta`, then run:

  ```bash
  pnpm hasta-pack fmt packs/community/<you>/<pack-id>.hasta
  pnpm hasta-pack validate --registry packs/community
  pnpm hasta-pack index packs/community
  ```

  Commit the pack with the updated `packs/index.json` and `packs/CATALOGUE.md`, and open
  a pull request titled `pack: <pack name>`. The full steps are in
  [packs/community/README.md](packs/community/README.md).

- **Reviewed by:** Gesture packs lane maintainers.
- **Note:** Registry packs must use CC-BY-4.0 (the default), CC-BY-SA-4.0, CC0-1.0 or
  Apache-2.0. A pack holds hand-shape numbers only, but only share one if you are happy
  for those numbers to be public, and only record your own hands.

### Models and recogniser

- **What to do:** Improve normalisation, matching accuracy, speed, or robustness. Add
  tests and benchmarks.
- **Where:** `packages/core`.
- **Reviewed by:** Models and recogniser lane maintainers.
- **Note:** Changes to how landmarks are normalised affect saved packs. Those need an RFC.

### Platforms

- **What to do:** Improve the daemon and OS input on Windows, macOS and Linux. Improve
  hand tracking in the browser. Later: mobile and TinyML ports.
- **Where:** `daemon/`, `packages/tracker`. The daemon protocol is in [docs/protocol.md](docs/protocol.md).
- **Reviewed by:** Platforms lane maintainers. Anything touching the allow-list, token or
  kill switch also needs a steering maintainer and waits 1 week.

### Localisation

- **What to do:** Translate Studio and the docs into your language. Check that
  translations fit in the layout and read naturally.
- **Where:** `apps/studio`. Strings will live in `apps/studio/src/i18n/`.
- **Reviewed by:** Localisation lane maintainers, plus a second speaker of the language
  when we can find one.

### Design and accessibility research

- **What to do:** Improve Studio's usability, run small user studies, and write up what
  you learn. We especially welcome disabled contributors and people who rely on
  alternative input.
- **Where:** `apps/studio`, [docs/accessibility.md](docs/accessibility.md).
- **Reviewed by:** Design and accessibility research lane maintainers.
- **Note:** Never collect or publish anything that infers or labels a person's health or
  ability from their movement. Get informed consent for any study, and do not record video.

### Dataset (coming in Phase 1)

- **What to do:** Not open yet. The opt-in "Commons" for sharing gesture data will start
  with a Phase 1 RFC. You can help by discussing that RFC when it is posted.
- **Where:** A future RFC in `docs/rfcs/`.
- **Reviewed by:** Dataset lane maintainers and the steering group.

## Development workflow

1. **Check first.** For anything bigger than a small fix, open or find an issue and say
   what you plan to do. Some changes need an RFC (see [GOVERNANCE.md](GOVERNANCE.md#rfcs)).
2. **Fork and branch.** Create a branch from `main` with a short name, for example
   `fix/daemon-scroll-limit` or `feat/presenter-blank-screen`.
3. **Commit with [Conventional Commits](https://www.conventionalcommits.org/).** Use the
   form `type(scope): summary`. Examples:
   - `feat(core): add DTW early abandoning`
   - `fix(daemon): release modifiers when a combo fails`
   - `docs: explain pairing on macOS`
   - `test(pack): cover oversized files`

   Common types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `ci`. The scope
   is usually the package or folder name.

4. **Run the checks** before you push:

   ```bash
   pnpm lint
   pnpm typecheck
   pnpm test
   # and, if you changed the daemon:
   cd daemon && pytest && ruff check .
   ```

   Run `pnpm format` to fix formatting automatically.

5. **Open a pull request** and fill in the template. Give it a Conventional Commit title.
   Keep pull requests small and focused. Several small ones are easier to review than one
   big one.
6. **CI** runs lint, typecheck, tests, the community pack checks (`hasta-pack`) and a
   Studio build on **Windows, macOS and Linux**,
   and the daemon tests on Python 3.11 and 3.13. All checks must pass before merging.
7. **Review.** A lane maintainer reviews your pull request. Normal changes wait at least 72
   hours for objections. Changes that touch privacy or safety wait 1 week. Reviewers
   should reply within a week. If nobody has, a polite ping is welcome.

## Testing rules

These rules keep tests fast, reliable, and safe to run on your own computer.

- **Never press real keys or move the real mouse in tests.** Use the `FakeSink` in the
  daemon, which records commands instead of sending them to the operating system. In
  TypeScript tests, use a fake `DaemonClient` or sink in the same way.
- **Do not sleep in tests.** Drive state machines (debounce, hold, cooldown, idle timeout,
  kill switch) by passing explicit timestamps. Tests should not depend on the real clock.
- **Never write camera frames to disk**, even in tests or fixtures. Use synthetic or
  recorded landmark numbers instead. Do not commit images or videos of people.
- **Tests must not need a webcam, network access, or the MediaPipe model** unless they are
  clearly marked as manual or integration tests and skipped by default.
- **Add a test with every bug fix** that fails before the fix and passes after it.

## Accessibility checklist for UI changes

Hasta exists to make computers easier to use. Every pull request that changes Studio's
user interface must pass this checklist:

- [ ] Everything works with the **keyboard only** (Tab, Shift+Tab, Enter, Space, Esc, arrow
      keys where expected).
- [ ] **Focus is always visible**, with enough contrast.
- [ ] Click and touch **targets are at least 44 by 44 pixels**.
- [ ] Every control has a **screen-reader label**, and status changes are announced (for
      example with an `aria-live` region).
- [ ] There are **no time limits**, or the user can turn them off or extend them.
- [ ] Animations respect **`prefers-reduced-motion`**.
- [ ] Information is not shown by colour alone.

ESLint runs `eslint-plugin-jsx-a11y`, but it cannot catch everything. Please test with the
keyboard, and with a screen reader if you can.

## Licensing of contributions

- Hasta's **code** is licensed under the [Apache License 2.0](LICENSE).
- Contributions use **inbound = outbound**: by submitting a contribution, you agree that it
  is licensed under the same licence as the files it changes (Apache-2.0 for code), as
  described in section 5 of the Apache License.
- There is **no CLA** (contributor licence agreement) to sign.
- **DCO sign-off is optional.** If you want, add a `Signed-off-by:` line with
  `git commit -s` to certify the [Developer Certificate of Origin](https://developercertificate.org/).
- **Gesture packs** are licensed **CC BY 4.0** by default. An author can choose another
  licence by setting the pack's `license` field to an SPDX identifier.
- Only contribute work you have the right to share. If you copy code from elsewhere, make
  sure its licence is compatible and say where it came from.

## Community

- [Code of Conduct](CODE_OF_CONDUCT.md): how we treat each other.
- [Governance](GOVERNANCE.md): roles, lanes, decisions and RFCs.
- [Security policy](SECURITY.md): how to report a vulnerability privately.
- [Good first issues](docs/good-first-issues.md): small tasks to get started.

Thank you for helping build Hasta.
