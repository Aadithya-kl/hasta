# Phases 1–4 progress report

This report follows the [Phase 0 report](phase-0-report.md) and covers the work planned in
the [roadmap](roadmap.md). It says what was built, how it was checked, and what still
needs people, hardware or decisions.

_Last updated: December 2026._

## Summary

| Phase                 | What was built                                                                                                                                                                                                                                                                                    | Checked by                                                                                                                                                                                                                                                                                                  | Not yet checked                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Share and remember | Opt-in "remember on this device" (IndexedDB, the pack's `.hasta` text only). A git-based community pack registry (`packs/community/`, `packs/index.json`, `packs/CATALOGUE.md`, [RFC 0002](rfcs/0002-pack-registry.md)). The `hasta-pack` command-line tool (`validate`, `fmt`, `info`, `index`). | Unit and component tests. Playwright in the built app (opt in, reload, restore, forget, and nothing stored while opted out). CI runs `pnpm packs:check` and starts the real `hasta-pack` executable on Windows, macOS and Linux.                                                                            | Real browsers other than Chromium. RFC 0002 is still a Draft awaiting maintainer acceptance.                                                             |
| 2. The Commons        | [RFC 0003](rfcs/0003-commons-contributions.md) (consent, minimal fields, withdrawal). The `.hasta-contrib` bundle format with schema and validator. A "Contribute to the Commons" card in Studio that saves a file and never uploads. [docs/commons.md](commons.md).                              | Tests show bundles never contain gesture labels, pack or author names, notes or extra fields. Consent gates saving. Round trips are lossless. `hasta-pack` validates bundles.                                                                                                                               | The dataset repository does not exist yet, and no real contributions or datasheet exist.                                                                 |
| 3. Mobile             | Studio as an installable PWA (manifest, icons, offline cache), a phone and tablet layout, and a front/back camera switch that keeps the landmark convention. [RFC 0004](rfcs/0004-mobile.md) designs phone-as-remote and native control.                                                          | Playwright device emulation (Pixel 7, iPad Mini, 360 px, 400% zoom): no horizontal overflow, 44 px minimum targets, the manifest is served, the service worker registers, offline reload works, and both cameras start. A unit test projects one 3D pose through both cameras and gets identical landmarks. | Real phones (Android Chrome, iOS Safari), screen readers on mobile, and hosting over HTTPS (cameras need it). Steps 2 and 3 of RFC 0004 are design only. |
| 4. Embedded           | `embedded/hasta-lite`: the recogniser in C99 with no heap and no globals (normalisation, static matching, DTW, segmenter). A pack → C header exporter. Golden vectors generated from the TypeScript code. A desktop demo.                                                                         | 3,790 checks against TypeScript: decisions match exactly, and numbers differ by at most 1.3e-5. gcc and clang with warnings as errors, sanitizers and valgrind all pass. CI runs on Linux and macOS.                                                                                                        | A real microcontroller (the ~12 ms per movement on a Cortex-M4F is an estimate), and Windows/MSVC builds. hasta-lite has no landmark smoothing.          |

Automated tests at the end of this work: 242 TypeScript tests, 142 daemon tests and
3,790 C checks. CI covers Windows, macOS and Linux, plus the end-to-end daemon job and
the embedded job.

## Privacy review

Each phase was checked against the [rules](privacy.md#the-rules):

- **Remember on this device** is off by default and stores only what an export would
  write. It creates no database until you opt in, and "forget" deletes the database.
- **The registry** is files in git. Studio stays offline, and people download packs and
  import them.
- **Commons bundles** have no field for images, dates, devices, names of gestures or free
  text. Studio saves the file, and the person decides whether to submit it. RFC 0003 is
  explicit that hand proportions are potentially identifying.
- **The PWA** adds a manifest and icons from Studio's own origin. The CSP is unchanged.
- **hasta-lite** takes landmarks as input and has no I/O of its own.

## Fixes made along the way

- Offline reload behind `vite preview` failed because of `Vary: Origin`. The service
  worker now ignores `Vary`, and caches files as they load.
- An unhelpful "[object Event]" error when the tracker files could not load now reads as
  a plain sentence.
- The `examples:generate` and `embedded:golden` scripts now work in Windows shells.
- The `hasta-pack` executable test tolerates Node's type-stripping warning on older Node 22
  releases.

## What needs people or decisions

1. **Create the Commons dataset repository** (for example `hasta-commons`), with CI
   running `hasta-pack validate`, and announce it in the README and
   [docs/commons.md](commons.md).
2. **Accept RFC 0002** (registry) through the process in [GOVERNANCE.md](../GOVERNANCE.md).
3. **Run the manual checklists** on real devices: [testing-windows.md](testing-windows.md)
   and [testing-mobile.md](testing-mobile.md).
4. **Host Studio over HTTPS** (for example GitHub Pages) so phones can use it without a
   local server. This is a deployment decision, and it changes nothing in Studio's
   privacy model.
5. **Try hasta-lite on a microcontroller** and replace the estimate in
   [embedded/README.md](../embedded/README.md) with measurements.

## Next steps (proposed)

- **Protocol v2** for phone-as-remote over the local network (RFC 0004 §3): QR pairing
  and HMAC-authenticated messages, off by default.
- **A real-hand benchmark** from Commons contributions, to replace the synthetic
  false-trigger numbers (good first issue 19).
- **Precompile the pack validator**, to drop `'unsafe-eval'` from Studio's CSP (good first
  issue 15).
- **Two-hand gestures** (good first issue 16) and per-app adapters (issues 1–13).
