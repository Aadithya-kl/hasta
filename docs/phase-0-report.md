# Phase 0 report

Phase 0 ("Foundation") set out to prove that anyone can record their own hand gestures
with a webcam, map them to computer actions, and use them safely, with everything on the
device. This report covers what was built, how it was checked, what is still weak, and the
biggest risks for Phase 1.

_Last updated: December 2026._

## Summary

The whole chain works: camera → hand tracking in a Web Worker → recognition → mapping →
adapter → local daemon → key press. It is covered by automated tests up to and including
the real daemon (in dry-run mode) on Windows, macOS and Linux CI. What has **not** been
checked by a person yet is the experience with a real webcam and real key presses on each
OS. [testing-windows.md](testing-windows.md) is the checklist for that, and it should be run
before the first public release.

## Definition of done

| #   | Item                                                                             | Status                                    | Where / how it was checked                                                                                                                                                                                    |
| --- | -------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Studio webcam with landmark overlay, FPS and confidence                          | Done                                      | `CameraPanel`. Smoke-tested in headless Chromium with a fake camera (tracking in the worker, about 6 FPS on software rendering). Hand detection checked on still images in both worker and main-thread modes. |
| 2   | Record static (3–5 samples) or dynamic (3 recordings) gestures, usable instantly | Done                                      | `GesturesScreen`, `runtime/recorder.ts`. Templates go into the engine as soon as they are saved.                                                                                                              |
| 3   | Test mode: fired gesture, confidence, false-trigger counter                      | Done                                      | `TestScreen`. Press **F** to mark a false fire.                                                                                                                                                               |
| 4   | Map gestures to adapter actions, per-gesture threshold and cooldown              | Done                                      | `MapScreen` (also hold time and repeat). Invalid key combos are flagged inline.                                                                                                                               |
| 5   | Arm gesture, auto-disarm after N seconds idle                                    | Done                                      | Engine tests (`activation and kill switch`), `ActivationScreen`.                                                                                                                                              |
| 6   | Export/import `.hasta` with clear validation errors                              | Done                                      | 35 pack tests (round trip, broken files, readable messages). Studio validates before export.                                                                                                                  |
| 7   | Daemon: 127.0.0.1 only, pairing token, rejects bad tokens, allow-list only       | Done                                      | 142 pytest tests with a fake input sink. The e2e test pairs Studio's real client with the real daemon.                                                                                                        |
| 8   | os-input and presenter adapters end to end                                       | Done (automated)                          | `scripts/e2e-daemon.test.ts`: synthetic swipes → presenter → daemon logs `key_press right/left`. Real key presses: manual checklist.                                                                          |
| 9   | Accessibility basics                                                             | Done, not yet audited with screen readers | See [accessibility.md](accessibility.md) for the audit and known gaps.                                                                                                                                        |

Safety rules:

| Rule                                 | How it is enforced                                                                                                                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frames never stored or sent          | Frames exist only inside `packages/tracker`. No frame-encoding calls anywhere in the code. CSP limits connections to Studio's own origin and the local daemon. MediaPipe telemetry is blocked. See [privacy.md](privacy.md). |
| Packs hold normalised landmarks only | The JSON Schema has no field that could hold an image. Numbers are rounded to 4 decimals.                                                                                                                                    |
| Global kill switch                   | Esc / button in Studio. Ctrl+Shift+F12 in the daemon. Pressing either again never resumes. A dropped connection counts as a kill, and the daemon starts killed. Tested in the engine, the daemon and e2e.                    |
| Daemon refuses dangerous actions     | Only 4 command kinds (no text, programs or shell). Deny-list for system combos. Rate limit of 20/s. Checked in both the SDK and the daemon.                                                                                  |
| No health/ability inference          | Nothing in the code measures or labels the user. Ability notes are a free-text pack field.                                                                                                                                   |

## Tests

| Suite                             | Count | Highlights                                                                                               |
| --------------------------------- | ----- | -------------------------------------------------------------------------------------------------------- |
| `packages/core`                   | 51    | Translation/scale invariance, DTW across speeds, unknown rejection, engine timing and activation         |
| `packages/pack`                   | 35    | Valid examples pass, broken files fail with readable errors, lossless round trip, migrations             |
| `packages/tracker`                | 24    | Coordinate conversion and handedness, network guard, worker messages                                     |
| `packages/adapter-sdk` + adapters | 23    | Command allow-list, parameter checks, daemon client with a fake socket                                   |
| `apps/studio`                     | 8     | Pack reducer, import errors in the Pack screen (jsdom)                                                   |
| `scripts/`                        | 10    | Example packs up to date, e2e with the real daemon, false-trigger benchmark                              |
| `daemon/` (pytest)                | 142   | Token, lockout, Origin/Host, allow-list, kill switch, rate limit, protocol errors (fake input sink only) |

CI runs lint, typecheck, all tests and the Studio build on Ubuntu, Windows and macOS, plus
the daemon on Python 3.11 and 3.13, and the e2e job on all three systems.

## Recognition and false-trigger numbers

All numbers come from **synthetic hands** generated by
[`synthetic-hand.ts`](../packages/core/src/testing/synthetic-hand.ts): a hand model with
per-sample pose variation, position, scale and rotation changes, and tracker-like noise.
Synthetic hands have no motion blur, lighting changes or tracking dropouts, so read these
numbers as **best case**. Real-hand numbers are good first issue 19.

**Hand shapes** (`static-recogniser.test.ts`, threshold 0.7):

- Each of the recorded poses is recognised in at least 95% of 200 noisy samples, and never
  as the wrong gesture.
- 1,000 random point clouds: 100% rejected as unknown.
- 2,000 random hand-like poses: under 5% accepted.

**Movements** (`dynamic.test.ts`, threshold 0.6):

- The same swipe performed in 250 ms to 1,500 ms matches with confidence above 0.85
  (0.94–0.99 observed).
- The opposite swipe scores under 0.05. All six movements (four swipes, two circles) are
  told apart at different speeds and sizes.
- Random fidgeting with 5 segments: under 5% accepted. Wiggles with only 2–3 segments look
  much more like real swipes, and about 7% are accepted. See the known limits below.

**Everyday activity** (`scripts/false-triggers.test.ts`): 20 minutes of synthetic
non-gesture activity (random hand shapes held 0.8–4 s, random movements, the hand leaving
the frame) run through the example packs:

| Pack               | Always on                                                     | With arm gesture | Deliberate gestures recognised    |
| ------------------ | ------------------------------------------------------------- | ---------------- | --------------------------------- |
| One-hand presenter | 9 false triggers (0.45/min): 3 thumb-up, 2 fist, 2 each swipe | 0                | 200/200, none with a wrong action |
| Media controls     | 5 false triggers (0.25/min): 1 fist, 2 each swipe             | 0                | 200/200, none with a wrong action |

The arm gesture is what makes Hasta usable all day. "Always on" is the right comparison for
the time _while armed_ (the idle timeout limits that window). CI fails if the always-on rate
reaches 3 per minute, if deliberate recognition drops below 90%, or if more than 5% of
deliberate gestures fire a wrong action.

## Known limits

- **Not yet tried by a person with a real webcam on each OS.** Automated tests stop at the
  daemon's dry-run sink. Run [testing-windows.md](testing-windows.md) (and equivalents for
  macOS and Linux).
- **One hand at a time.** The engine follows the most confident hand only (issue 16).
- **No rotation invariance.** This is intentional: thumbs-up and thumbs-down must differ.
  But a shape recorded upright may not match when the hand is tilted a lot. Recording
  samples at a few angles helps.
- **Short swipe-like fidgets** (2–3 strokes) can fire swipes. Arming, a higher threshold
  and the gesture-size setting reduce this.
- **Similar circles:** clockwise and counter-clockwise circles reach up to about 0.27
  cross-confidence. That is below the default threshold, but the margin is smaller than
  for swipes.
- **Memory only.** Gestures are lost on reload unless exported. Studio warns about this.
  Opt-in local storage is issue 14.
- **The CSP still allows `'unsafe-eval'`** because Ajv compiles the schema at run time
  (issue 15).
- **Linux Wayland:** pynput needs X11 or uinput. Global hotkeys and input injection may not
  work on Wayland sessions.
- **macOS:** the terminal needs the Accessibility permission. The deny-list blocks Cmd+R
  and Cmd+X on every OS, which rules out some app shortcuts.
- **Adapters cannot see the operating system.** Actions whose shortcuts differ by OS take
  a choice parameter instead.
- **Tracking speed:** about 6 FPS on software rendering in CI. Real GPUs are expected to
  reach 20–30 FPS, but this has not been measured across low-end laptops.

## Top 5 risks for Phase 1

1. **Real-world false triggers are higher than synthetic ones.** Lighting, motion blur,
   partial hands and tracker dropouts are missing from the synthetic data. If people get
   surprise key presses, they will stop trusting Hasta. _Mitigation:_ a consented,
   landmarks-only real-hand benchmark (issue 19) before tuning defaults. Keep armed mode as
   the default in examples. Show false-trigger counts in Test.
2. **Input injection breaks across operating systems.** Wayland, macOS permission changes,
   Windows UIPI (elevated apps ignore injected keys) and keyboard layouts can each make
   actions silently fail. _Mitigation:_ a per-OS manual test matrix each release, clear
   daemon diagnostics, and an RFC on platform backends before adding more command types.
3. **Pressure to widen the daemon's powers.** The pack registry and community adapters
   will bring requests for typing text, launching apps or per-app focus. Each one widens the
   attack surface for a malicious pack. _Mitigation:_ every new command kind needs an RFC,
   a security review and an allow-list. Packs are never allowed to add commands. Consider
   signing for registry packs.
4. **Privacy regressions through dependencies or new features.** One dependency update
   (MediaPipe already sends telemetry) or a well-meant feature (cloud sync, crash reporting,
   dataset upload for the Commons) could break the core promise. _Mitigation:_ keep the CSP
   strict and tested in CI (add an automated "only local hosts contacted" browser check).
   Make dataset contribution explicit, opt-in, landmarks-only and reviewable before upload.
5. **Community and maintenance load.** Per-app adapters break when apps change their
   shortcuts, and a small maintainer team can be overwhelmed by drive-by adapters.
   _Mitigation:_ keep adapters tiny and declarative with required tests, have owners per
   adapter (GOVERNANCE.md), mark unmaintained adapters, and keep the 30-minute guide
   accurate.

## Extension points left for later phases

These are documented in [architecture.md](architecture.md) and the RFC, and were not
built in Phase 0:

- **Pack registry:** packs have ids, versions, licences and `schemaVersion` with
  migrations, ready for a registry. Studio's Pack screen is where browsing would go.
- **Dataset / Commons:** templates are normalised and licence-tagged. An upload flow would
  sit in Studio behind explicit consent, landmarks only.
- **Mobile / TinyML:** `@hasta/core` is plain TypeScript with no DOM dependency, and the
  tracker sits behind a small interface (`createTracker`), so another landmark source can
  feed the same engine.
