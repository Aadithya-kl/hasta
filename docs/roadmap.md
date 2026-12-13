# Hasta roadmap

Phase 0 (foundation) is done: see [phase-0-report.md](phase-0-report.md). This page fixes
the scope of the later phases so contributors can work in parallel. Each phase keeps the
[privacy rules](privacy.md#the-rules), and each new kind of data or network access starts
with an RFC in [docs/rfcs](rfcs).

Design rule for every phase: **prefer choices that are easy to undo.** No servers, no
accounts, no telemetry and no new network access from Studio. Anything shared goes through
files a person can read, and through public pull requests a person can review.

## Phase 1: share and remember (done)

- **Opt-in "remember on this device"** (landmarks only). Off by default. One switch turns it
  on, one button forgets everything. It stores the current pack in IndexedDB on this
  device only. Never images.
- **Community pack registry, git based.** Packs live in this repository under
  `packs/community/<author>/<pack-id>.hasta` and are added by pull request. CI validates
  every pack, checks that templates carry no extra fields, and generates
  `packs/index.json` (id, author, licence, gestures, adapters, SHA-256) and a readable
  catalogue `packs/CATALOGUE.md`. Studio stays offline: people download a pack file and
  import it. A future, explicit, user-initiated "browse" button is a separate RFC.
- **`hasta-pack` command-line tool** (`packages/cli`): `validate`, `info`, `index`,
  `fmt`. CI uses it, and pack authors can run it before opening a pull request.
- [RFC 0002](rfcs/0002-pack-registry.md): registry, namespaced ids (`author/pack-id`) and checksums.

## Phase 2: the Commons (opt-in gesture data) (done in Studio; dataset repository pending)

- RFC 0003: consent, what is collected, licences (CC0 or CC BY 4.0, chosen by the
  contributor), withdrawal, and what is never collected (images, video, health or ability
  labels, device ids, precise timestamps).
- **Contribution bundles.** Studio exports a `.hasta-contrib` file: normalised landmark
  samples of chosen gestures, what each is meant to be (from a fixed list, never the person's own gesture names), the licence, and a consent record the
  person ticked themselves. Studio shows exactly what is inside before saving. Nothing is
  uploaded by Studio. People submit the file by pull request to a dataset repository or
  folder.
- A schema, a validator (`hasta-pack validate` understands bundles), CI checks, and a
  datasheet describing the dataset honestly.

## Phase 3: mobile (step 1 done)

- **Studio as an installable Progressive Web App:** a manifest, icons, offline cache,
  layouts that work on phones and tablets, front and back camera switching, and touch
  targets. This lets people record, test and share packs on a phone.
  **Status: built (step 1 of [RFC 0004](rfcs/0004-mobile.md)).** Checked with emulated
  phones and tablets in Chromium (Pixel 7, iPad Mini, 360 px wide); not yet checked on
  real devices: see [testing-mobile.md](testing-mobile.md).
- RFC 0004: native mobile control (for example an Android accessibility service, or a
  phone acting as a camera for the desktop daemon), including the security model for
  anything beyond `127.0.0.1`. Design only in this phase.

## Phase 4: embedded (TinyML) (done; not yet run on a microcontroller)

Status: the library, exporter and golden vectors below are built; see
[embedded/README.md](../embedded/README.md). A landmark model on a microcontroller is
still future work.

- **`hasta-lite`**, a dependency-free C99 library (`embedded/`) implementing the same
  normalisation, static nearest-template matching and DTW movement matching as
  `@hasta/core`, with fixed memory and no heap allocation.
- **Pack → C header exporter**, so a pack's templates can be compiled into firmware.
- **Golden test vectors** generated from the TypeScript implementation, checked against the
  C library in CI with gcc and clang (and under sanitizers), so both implementations agree.
- Landmarks must come from somewhere: the library takes landmarks as input. Running a
  landmark model on a microcontroller is future work.

## Not planned

Cloud recognition, accounts, analytics, selling data, and anything that scores or labels a
person's body, health or ability.
