# Good first issues

This page holds ready-to-open issues for new contributors. Each one is small enough for a
first or second pull request, says what "done" means, and points at the files to start
from.

**Maintainers:** to open one, use its heading (without the number) as the issue title, copy
everything below the heading up to the next `---` line into the issue body, add the listed
labels, and then link the new
issue next to its heading here (or delete the section) so it is not opened twice.

**Contributors:** if an issue is already open on GitHub, comment there to say you are
working on it. If it is not open yet, you can open it yourself with the text below.

## Labels

| Label              | Meaning                                                                |
| ------------------ | ---------------------------------------------------------------------- |
| `good first issue` | Suitable for a first contribution. Every issue on this page has it.    |
| `help wanted`      | Maintainers would welcome a pull request.                              |
| `adapter`          | A new or improved adapter (`adapters/`). Matches the New adapter form. |
| `rfc`              | Needs an RFC before code (see GOVERNANCE.md). Matches the RFC form.    |
| `studio`           | Hasta Studio (`apps/studio`).                                          |
| `core`             | Recogniser and engine (`packages/core`).                               |
| `pack`             | Pack format and validation (`packages/pack`).                          |
| `daemon`           | The Python daemon (`daemon/`).                                         |
| `privacy`          | Touches what is stored or what leaves the device. Waits 1 week.        |
| `accessibility`    | Keyboard, screen reader, motion, contrast.                             |
| `localisation`     | Translations and the `t()` helper.                                     |
| `dataset`          | Recording or benchmarking landmark data.                               |
| `phase-1`          | Planned for Phase 1 (after the first release).                         |

`adapter` and `rfc` already exist because the issue forms use them. Create the others once,
in the repository's label settings, before opening these issues.

## Notes for every adapter issue

Every adapter issue below shares these rules, so they are not repeated each time:

- Follow [docs/adapters.md](adapters.md). The VLC example there shows every file.
- Shortcuts listed in an issue are a starting point, written from memory of each app's
  defaults. **Check every shortcut against the app's official shortcut documentation**, on
  each system you support, and link that documentation in a comment in `src/index.ts`.
- Only the four daemon commands and the allowed key names exist
  ([docs/protocol.md, section 5](protocol.md#5-commands-the-allow-list)). There is no
  numeric keypad and no way to hold a key down. `cmd+r`, `cmd+x`, `ctrl+alt+delete` and
  `ctrl+shift+f12` are refused on every system, including macOS.
- Adapters are not told the operating system. Where shortcuts differ, use a `choice`
  parameter (as the VLC example does).
- Nothing destructive by default (leave meeting, close tab, delete). If such an action is
  included, it must not be the first action in the list.
- Tests check command objects only and never press real keys.

---

## 1. Ship the VLC media player adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

[docs/adapters.md](adapters.md) walks through a VLC adapter as its worked example. Turn it
into a real, shipped adapter: make sure `adapters/vlc` matches the guide (create it if it
is not there yet), register it in Studio, check every shortcut against VLC itself, and
consider adding a few more useful actions (mute, stop, short jump forward and back). If the
guide's shortcuts turn out to be wrong for current VLC releases, fix the guide in the same
pull request.

**Acceptance criteria**

- [ ] `adapters/vlc` exists with `package.json`, `tsconfig.json`, `src/index.ts` and
      `src/index.test.ts`, as in the guide.
- [ ] Shortcuts verified against the VideoLAN hotkeys documentation and VLC's Hotkeys
      preferences on Windows or Linux, and on macOS if you have a Mac (say which in the pull
      request).
- [ ] Every action and every `system` choice is covered by a test, including a
      `checkCommand` test.
- [ ] Registered in `apps/studio/src/runtime/runtime.ts` and listed in
      `apps/studio/package.json`.
- [ ] Tried in Studio with `hasta-daemon --dry-run`.
- [ ] `docs/adapters.md` still matches the shipped code.

**Pointers**

- `docs/adapters.md`
- `adapters/presenter/src/index.ts`, `adapters/presenter/src/index.test.ts`
- `apps/studio/src/runtime/runtime.ts` (the `AdapterRegistry` in `Runtime`)

---

## 2. Spotify desktop adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

An adapter for the Spotify desktop app: play or pause, next and previous track, volume up
and down. Spotify's defaults are believed to be: Space (play or pause); Ctrl+→ and Ctrl+←
on Windows, Cmd+→ and Cmd+← on macOS (next and previous); Ctrl+↑ and Ctrl+↓ on Windows,
Cmd+↑ and Cmd+↓ on macOS (volume). Shuffle and repeat are optional extras, but note that
Spotify's macOS repeat shortcut (Cmd+R) is on the daemon's deny-list, so repeat cannot be
offered on macOS.

**Acceptance criteria**

- [ ] `adapters/spotify` with actions `play-pause`, `next`, `previous`, `volume-up`,
      `volume-down`, and a `system` choice where shortcuts differ.
- [ ] Shortcuts verified against Spotify's official keyboard shortcuts page.
- [ ] Any action that is unavailable on one system says so in its description, and the
      adapter never produces a denied combo (tested).
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `packages/adapter-sdk/src/commands.ts` (`DENIED_COMBOS`)
- `adapters/presenter/src/index.ts`

---

## 3. OBS Studio adapter (user-defined hotkeys)

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

OBS Studio ships with almost no default hotkeys: people set them in Settings → Hotkeys. So
this adapter is mainly about good labels and parameters. Offer actions such as "Start or
stop recording", "Start or stop streaming", "Switch to scene 1…4" and "Mute or unmute
microphone", each with a `keys` parameter whose default is a combo unlikely to clash with
other apps (for example `ctrl` + `alt` + a digit). Descriptions must tell people to set the
same combo in OBS. Starting a stream is high-stakes, so do not make it the first action.

**Acceptance criteria**

- [ ] `adapters/obs` with at least recording, scene switching and microphone actions.
- [ ] Every action uses a `keys` parameter with a sensible, non-denied default, and its
      description explains where to set the same hotkey in OBS.
- [ ] Defaults verified to be free in a fresh OBS install (check the OBS Studio Hotkeys
      documentation and the Settings → Hotkeys page).
- [ ] Tests for every action, including custom combos and a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `adapters/os-input/src/index.ts` (the `key-combo` action uses a `keys` parameter)
- `apps/studio/src/screens/MapScreen.tsx` (how a `keys` parameter is edited)

---

## 4. Zoom meetings adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Mute and unmute, start and stop video, raise or lower hand, and start or stop screen
sharing in the Zoom desktop app. Zoom's defaults are believed to be Alt+A, Alt+V, Alt+Y and
Alt+S on Windows, and Cmd+Shift+A, Cmd+Shift+V, Alt(Option)+Y and Cmd+Shift+S on macOS.
Leaving or ending a meeting is deliberately out of scope for this issue.

**Acceptance criteria**

- [ ] `adapters/zoom` with `toggle-mute`, `toggle-video`, `raise-hand` and `toggle-share`,
      with a `system` choice.
- [ ] Shortcuts verified against Zoom's official "Hot keys and keyboard shortcuts" support
      article, on each system you claim.
- [ ] No action leaves or ends a meeting.
- [ ] Descriptions mention that Zoom's global shortcuts may need enabling in Zoom's
      settings if the window is not focused.
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `adapters/presenter/src/index.ts` (per-app choice table)

---

## 5. Google Meet adapter (browser)

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Turn the microphone and camera on and off in Google Meet. The defaults are believed to be
Ctrl+D (microphone) and Ctrl+E (camera) on Windows, Linux and ChromeOS, and Cmd+D and
Cmd+E on macOS. Raise hand is a possible extra (believed to be Ctrl+Alt+H on Windows and
Ctrl+Cmd+H on macOS). Meet runs in a browser, so the Meet tab must be focused.

**Acceptance criteria**

- [ ] `adapters/google-meet` with `toggle-mic` and `toggle-camera`, and a `system` choice.
- [ ] Shortcuts verified against Google Meet's official keyboard shortcuts help page.
- [ ] Descriptions say the Meet tab must be the focused window.
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `adapters/presenter/src/index.ts`

---

## 6. Microsoft Teams adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Mute and unmute, camera on and off, and raise or lower hand in Microsoft Teams meetings.
Defaults are believed to be Ctrl+Shift+M, Ctrl+Shift+O and Ctrl+Shift+K on Windows, and
Cmd+Shift+M, Cmd+Shift+O and Cmd+Shift+K on macOS. Do not include "leave meeting".

**Acceptance criteria**

- [ ] `adapters/teams` with `toggle-mute`, `toggle-camera` and `raise-hand`, and a `system`
      choice.
- [ ] Shortcuts verified against Microsoft's official "Keyboard shortcuts for Microsoft
      Teams" support article (new Teams).
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `adapters/presenter/src/index.ts`

---

## 7. YouTube adapter (browser)

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Control YouTube videos in the browser with its single-key shortcuts, which are the same on
every system: K (play or pause), J and L (back and forward 10 seconds), M (mute), F (full
screen), C (captions), Shift+N and Shift+P (next and previous video in a playlist).
Optionally, speed up and slow down (Shift+period and Shift+comma).

**Acceptance criteria**

- [ ] `adapters/youtube` with at least `play-pause`, `back-10s`, `forward-10s`, `mute`,
      `fullscreen`, `captions` and `next-video`.
- [ ] Shortcuts verified against YouTube's official keyboard shortcuts help page (or the
      `?` overlay on youtube.com).
- [ ] Descriptions say the YouTube tab must be focused and the pointer should not be in a
      text box.
- [ ] Tests for every action, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `packages/adapter-sdk/src/commands.ts` (`PUNCTUATION_KEYS` for `comma` and `period`)

---

## 8. Netflix and browser video adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

A general "video in a browser" adapter, tested with Netflix: play or pause (Space), full
screen (F), leave full screen (Esc), back and forward (← and →), volume (↑ and ↓) and mute
(M). Many other players in the browser use the same keys, which is why this is a separate
adapter from YouTube. "Skip intro" (S on Netflix) is a nice extra if you can confirm it.

**Acceptance criteria**

- [ ] `adapters/browser-video` (name it however reviewers agree) with the actions above.
- [ ] Shortcuts verified against Netflix's official help article on keyboard shortcuts.
- [ ] The description lists which other sites you tried it with.
- [ ] Tests for every action, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `adapters/os-input/src/index.ts`

---

## 9. Figma adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Hands-free helpers while designing in Figma: undo and redo (Ctrl+Z and Ctrl+Shift+Z, Cmd on
macOS), zoom to fit (Shift+1), zoom to 100% (Shift+0), zoom in and out, and pick the move
(V) or hand tool. Zooming with "+" needs `shift` + `equals`, because there is no `+` key
name. Holding Space for the hand tool is not possible (commands cannot hold keys); say so in
the pull request if you looked into it.

**Acceptance criteria**

- [ ] `adapters/figma` with undo, redo, zoom to fit, zoom to 100%, zoom in and zoom out.
- [ ] Shortcuts verified against Figma's official keyboard shortcuts documentation (or the
      in-app shortcut panel), on each system you claim.
- [ ] A `system` choice for the Ctrl and Cmd difference.
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `packages/adapter-sdk/src/commands.ts` (key names)

---

## 10. Blender adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Useful Blender actions that do not need the numeric keypad (which the daemon does not
support): undo and redo (Ctrl+Z and Ctrl+Shift+Z), play or pause the animation (Space in
the default keymap since 2.80), step one frame back and forward (← and →), and jump to the
previous and next keyframe (↓ and ↑). Optionally, document how people can enable
"Emulate Numpad" in Blender's preferences so that view actions on the top-row digits work.

**Acceptance criteria**

- [ ] `adapters/blender` with undo, redo, play-pause and frame and keyframe stepping.
- [ ] Shortcuts verified against the Blender Manual's keymap pages for the current LTS
      release, and the release noted in a comment.
- [ ] A `system` choice for the Ctrl and Cmd difference on macOS.
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `docs/protocol.md` (section 5.1, key names)

---

## 11. GIMP adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Painting helpers for GIMP, so you can keep a pen in one hand: undo (Ctrl+Z), redo
(Ctrl+Y), swap foreground and background colours (X), reset default colours (D), zoom to
100% (1), zoom in and out (`shift` + `equals`, and `minus`), and make the brush bigger or
smaller (] and [). Photoshop shares several of these (X, D, [ and ]); you may add a
`choice` for Photoshop if you can verify its shortcuts too.

**Acceptance criteria**

- [ ] `adapters/gimp` with the actions above.
- [ ] Shortcuts verified against the GIMP User Manual for the current stable release (and
      Adobe's official Photoshop shortcuts page, if you add Photoshop).
- [ ] A `system` choice for the Ctrl and Cmd difference on macOS.
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `packages/adapter-sdk/src/commands.ts` (`bracket_left`, `bracket_right`, `equals`, `minus`)

---

## 12. Kodi adapter

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Kodi is often used from the sofa, which makes it a natural fit for gestures. Offer menu
navigation (arrow keys, Enter to select, Backspace or Esc to go back), play or pause
(Space), stop (X), next and previous item (period and comma), volume (`equals` and
`minus`), and the context menu (C). Kodi's keyboard map is the same on every system.

**Acceptance criteria**

- [ ] `adapters/kodi` with navigation, select, back, play-pause, stop, next, previous,
      volume and context-menu actions.
- [ ] Shortcuts verified against the official Kodi wiki's "Keyboard controls" page.
- [ ] Tests for every action, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `adapters/presenter/src/index.ts`

---

## 13. Web browser adapter (tabs, back and forward, zoom)

**Labels:** `good first issue`, `help wanted`, `adapter`

**Scope**

Everyday browser actions: next and previous tab (Ctrl+Tab and Ctrl+Shift+Tab), back and
forward (Alt+← and Alt+→ on Windows and Linux, Cmd+[ and Cmd+] on macOS), zoom in, zoom out
and reset zoom (Ctrl or Cmd with `equals`, `minus` and `0`), and scroll by a page
(`page_down` and `page_up`). Reload is F5 on Windows and Linux, but Cmd+R is on the deny-list,
so reload is not available on macOS. Closing a tab is out of scope.

**Acceptance criteria**

- [ ] `adapters/browser` with tab, history, zoom and page-scroll actions and a `system`
      choice.
- [ ] Shortcuts verified against the official shortcut pages of Chrome and Firefox (and
      Safari if you claim macOS).
- [ ] The macOS reload limitation is stated in the action description, and a test proves no
      denied combo is ever produced.
- [ ] Tests for every action and choice, including a `checkCommand` test.
- [ ] Registered in Studio and tried with `hasta-daemon --dry-run`.

**Pointers**

- `docs/adapters.md`
- `packages/adapter-sdk/src/commands.ts` (`DENIED_COMBOS`)

---

## 14. Opt-in "remember on this device" (landmarks only)

**Labels:** `good first issue`, `help wanted`, `studio`, `privacy`, `phase-1`

**Scope**

Today Studio forgets everything when the tab closes, unless you export a pack. Add an
**opt-in** setting, off by default, that saves the current pack in the browser's IndexedDB
on this device and loads it again next time. What is saved is exactly the `.hasta` pack
(landmark numbers, gestures, bindings), never camera frames or images. RFC 0001 lists this
as Phase 1 future work. This touches privacy, so the pull request waits 1 week for review.

**Acceptance criteria**

- [ ] A clearly labelled setting, **off by default**, explains in plain words what is
      stored and where.
- [ ] When on, the pack is saved to IndexedDB using the existing pack serialisation, and
      loaded and validated with the existing pack validation on start-up.
- [ ] A "Forget everything on this device" button deletes all stored data, with a
      confirmation, and works even when the setting is off.
- [ ] Nothing is written when the setting is off (tested).
- [ ] No images, video or camera frames are ever stored (tested by checking what is
      written).
- [ ] Turning the setting off asks whether to delete what is stored.
- [ ] Passes the accessibility checklist in CONTRIBUTING.md.

**Pointers**

- `docs/rfcs/0001-pack-format.md` (section 12, Future work)
- `packages/pack/src/serialize.ts`, `packages/pack/src/validate.ts`
- `apps/studio/src/state/studio-context.tsx`, `apps/studio/src/state/pack-reducer.ts`
- `apps/studio/src/screens/PackScreen.tsx`
- CONTRIBUTING.md, "The privacy promise"

---

## 15. Precompile the Ajv pack validator to drop 'unsafe-eval' from Studio's CSP

**Labels:** `good first issue`, `help wanted`, `pack`, `studio`, `privacy`

**Scope**

Studio's production Content Security Policy allows `'unsafe-eval'` only because Ajv
compiles the pack JSON Schema at run time. Ajv can generate a "standalone" validator ahead of
time. Generate it from `packages/pack/schema/pack.v1.schema.json`, use it in
`packages/pack/src/validate.ts`, and remove `'unsafe-eval'` from the CSP in
`apps/studio/vite.config.ts`. Error messages must stay the same.

**Acceptance criteria**

- [ ] The pack validator no longer calls `new Function` or `eval` at run time.
- [ ] `'unsafe-eval'` is removed from `script-src` in `apps/studio/vite.config.ts`, and the
      comment there is updated. `'wasm-unsafe-eval'` stays (MediaPipe needs it).
- [ ] The generated validator is either committed with a script to regenerate it and a test
      that fails if it is out of date, or generated during the build. Explain the choice in
      the pull request.
- [ ] All existing tests in `packages/pack/src/pack.test.ts` pass unchanged, including error
      message wording.
- [ ] `pnpm build`, then `pnpm --filter @hasta/studio preview`, loads and validates the
      example packs with no CSP errors in the browser console.

**Pointers**

- `apps/studio/vite.config.ts` (the `CSP` constant and its comment)
- `packages/pack/src/validate.ts`
- `packages/pack/schema/pack.v1.schema.json`
- Ajv documentation, "Standalone validation code"

---

## 16. Two-hand support in the engine

**Labels:** `good first issue`, `help wanted`, `core`

**Scope**

The tracker can report more than one hand, but the engine only uses the most confident one
(`pickHand` in `packages/core/src/engine.ts`). So a gesture recorded for the left hand
cannot fire while the right hand is also in view and slightly more confident. Track each
hand separately (smoothing, motion and static scoring per hand), so that one-hand gestures
work with either hand in view. This is **not** two-hand gestures (both hands together),
which RFC 0001 leaves for later; no pack format change is needed.

**Acceptance criteria**

- [ ] With two hands in view, a gesture whose `handedness` is `left` can fire from the left
      hand while the right hand is visible, and the other way round.
- [ ] With one hand in view, behaviour is unchanged (all existing tests in
      `packages/core/src/engine.test.ts` pass).
- [ ] Cooldown, hold and "release to re-arm" are tracked so the same gesture cannot fire
      twice from the two hands at once.
- [ ] New tests use synthetic hands from `@hasta/core/testing` with explicit timestamps (no
      sleeping).
- [ ] Studio's live view still shows sensible information (which hand is being used, or
      both).
- [ ] Performance: no noticeable slowdown with one hand (include a rough before and after
      timing in the pull request).

**Pointers**

- `packages/core/src/engine.ts` (`pickHand`, `forgetHand`, the per-frame update)
- `packages/core/src/landmarks.ts` (`HandObservation`, `TrackerFrame`)
- `packages/core/src/testing/synthetic-hand.ts`
- `packages/core/src/engine.test.ts`

---

## 17. Translate Studio

**Labels:** `good first issue`, `help wanted`, `localisation`, `studio`

**Scope**

All of Studio's text lives in `apps/studio/src/i18n/en.ts` and is shown with the `t()`
helper from `apps/studio/src/i18n/index.ts`. Studio picks a language from
`navigator.language` at start-up, and falls back to English for any missing message. Add one
language: copy `en.ts` to `<code>.ts` (for example `es.ts`), translate the values, and add it
to the `catalogs` in `index.ts`. One pull request per language, please.

**Acceptance criteria**

- [ ] A new catalogue file translates every key in `en.ts`, typed so that a misspelt key is a
      type error.
- [ ] `{placeholders}` are kept exactly as in English.
- [ ] The catalogue is registered in `apps/studio/src/i18n/index.ts`.
- [ ] A test checks that the new catalogue has the same keys and placeholders as `en.ts`.
- [ ] Screens checked by eye in the new language: nothing overflows or is cut off
      (screenshots without a camera image in the pull request are welcome).
- [ ] If possible, a second speaker of the language reviews the wording.
- [ ] Any English text you find that does not go through `t()` is listed in the pull request
      (adapter names and action labels, for example, are not translated yet).

**Pointers**

- `apps/studio/src/i18n/en.ts`, `apps/studio/src/i18n/index.ts`
- `apps/studio/src/main.tsx` (`setLanguage(navigator.language)`)
- CONTRIBUTING.md, "Localisation"

---

## 18. Daemon: per-app focus check (only send keys when the target app is focused)

**Labels:** `good first issue`, `help wanted`, `daemon`, `rfc`

**Scope**

Today the daemon sends input to whatever window is focused. A gesture bound to VLC's `n`
could type an "n" into a chat window. Propose, in an RFC **before any code**, an optional
focus check: a command (or binding) names a target app, and the daemon only sends the input
if that app is in front. The RFC should cover how the target is named portably (process
name, bundle id, window class), how the check works on Windows, macOS and Linux (X11 and
Wayland), what the daemon replies when the check fails (a new error code?), how this
changes `docs/protocol.md` and its version, and the privacy side (the daemon must not report
window titles or app lists back to Studio). This is RFC-first because it changes the wire
protocol and the allow-list.

**Acceptance criteria**

- [ ] An "RFC idea" issue is opened first to gather interest.
- [ ] `docs/rfcs/NNNN-focus-check.md` is written and opened as a Draft pull request, with
      sections on motivation, design, per-platform implementation, protocol changes, privacy,
      safety, and alternatives considered.
- [ ] The RFC says how adapters would declare their target app, with the VLC example from
      `docs/adapters.md`.
- [ ] No implementation code is merged until the RFC is Accepted.

**Pointers**

- `docs/protocol.md` (sections 4, 5 and 8)
- `daemon/hasta_daemon/server.py`, `daemon/hasta_daemon/sinks.py`,
  `daemon/hasta_daemon/allowlist.py`
- `packages/adapter-sdk/src/commands.ts`, `packages/adapter-sdk/src/adapter.ts`
- GOVERNANCE.md, "RFCs"; `.github/ISSUE_TEMPLATE/rfc.yml`

---

## 19. Record a real-hand benchmark dataset for false-trigger numbers

**Labels:** `good first issue`, `help wanted`, `dataset`, `core`, `privacy`

**Scope**

`scripts/false-triggers.test.ts` measures false triggers on **synthetic** hands, which are
kinder than real ones (no motion blur, no tracking dropouts). We also want honest numbers
from real hands: how often does a gesture fire when you did not mean it to? Record **your
own hands only**, with Studio, as landmark data (never video or images): a set of gestures,
plus several minutes of "ordinary" movement (typing, reaching for a mug, talking with your
hands). Then add a benchmark that replays the recordings through the engine and reports
correct triggers and false triggers per minute, in the same shape as the synthetic one.
Studio's Test screen already counts false triggers by hand ("Nothing: I am just moving
around"); this makes it repeatable.

**Acceptance criteria**

- [ ] Only the contributor's own hands are recorded, and the pull request states that they
      consent to publishing the landmark numbers under CC BY 4.0.
- [ ] Data is landmark numbers only, in the pack format or a documented JSON format based on
      it. No images, video, audio, names or health information. Nothing in the data or its
      description infers anything about the person's health or ability.
- [ ] A benchmark replays the recordings through `Engine` with explicit timestamps and
      prints true and false triggers per gesture and false triggers per minute, next to the
      synthetic numbers from `scripts/false-triggers.test.ts`.
- [ ] The benchmark is **not** part of the default `pnpm test` run (or is clearly marked and
      skipped by default), and does not need a webcam or network access.
- [ ] A short README next to the data explains how it was recorded (camera, lighting,
      distance) and its limits (one person, one set-up).

**Pointers**

- `scripts/false-triggers.test.ts` (the synthetic benchmark to mirror)
- `packages/core/src/engine.ts`, `packages/core/src/testing/synthetic-hand.ts`
- `apps/studio/src/screens/TestScreen.tsx`, `apps/studio/src/runtime/recorder.ts`
- CONTRIBUTING.md, "The privacy promise" and the Dataset lane

---

## 20. Screen-reader walkthrough and fixes for Studio

**Labels:** `good first issue`, `help wanted`, `accessibility`, `studio`

**Scope**

Walk through Studio from start to finish with a screen reader (NVDA on Windows, VoiceOver
on macOS, or Orca on Linux): connect to the daemon, record a gesture, test it, map it to an
action, set up activation and export the pack. Write down every place where you got lost,
heard something confusing, or could not reach a control. Then fix the small problems and open
separate issues for the large ones. Live regions already exist in several places (for example
the activity log and recording progress); check that they announce the right things without
being noisy.

**Acceptance criteria**

- [ ] The pull request includes a written walkthrough: screen reader, browser and operating
      system used, and what was announced at each step.
- [ ] Every control on every screen has an accessible name, and status changes (camera,
      daemon connection, kill switch, gesture fired) are announced.
- [ ] Focus moves sensibly when changing screens and after dialogs.
- [ ] Small fixes are made in the same pull request, each with a test where practical
      (Testing Library queries by role and name).
- [ ] Larger problems are filed as separate issues with the `accessibility` label.
- [ ] Passes the accessibility checklist in CONTRIBUTING.md.

**Pointers**

- `apps/studio/src/App.tsx`, `apps/studio/src/screens/`, `apps/studio/src/components/`
- `apps/studio/src/components/ActivityLog.tsx`, `apps/studio/src/components/KillSwitch.tsx`
- `apps/studio/src/screens/PackScreen.test.tsx` (example of a role-based test)
- CONTRIBUTING.md, "Accessibility checklist for UI changes"

---
