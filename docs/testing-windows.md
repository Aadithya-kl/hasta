# Manual test checklist (Windows, real webcam, real key presses)

Automated tests cover the recogniser, the pack format, the daemon (with a fake input sink)
and the whole chain up to the daemon in `--dry-run` mode. Some things can only be checked
by a person with a real camera and a real keyboard. Run this list before a release, or
after changing the tracker, Studio or the daemon's input code. Allow about 20 minutes.

Write down your Windows version, browser and version, webcam model, and whether Studio
reported "a background worker" or "the main page" for tracking. Tick each box. Anything
that fails is a bug report ([template](../.github/ISSUE_TEMPLATE/bug.yml)).

## Setup

- [ ] `pnpm install`, `pnpm fetch-models` and `pnpm dev` work in PowerShell. Studio opens at
      `http://127.0.0.1:5173`.
- [ ] `pnpm fetch-models` run a second time says the files are already there and correct.
- [ ] In `daemon\`: `py -3 -m venv .venv`, `.venv\Scripts\Activate.ps1`, `pip install -e .`
      work.

## Part A: Studio (milestone M3)

**Camera and tracking**

- [ ] Start camera: the browser asks for permission once. The picture is mirrored like a
      mirror (raise your right hand: it appears on the right).
- [ ] Hand points are drawn on your hand and follow it smoothly. Turning "Show hand points"
      off hides them.
- [ ] Frames per second is 20 or more on a typical laptop, with tracking in "a background
      worker" (Chrome or Edge).
- [ ] With a second camera plugged in, the camera picker switches between them.
- [ ] Denying camera permission shows a clear message, not a blank panel.
- [ ] Stop camera turns the webcam light off.

**Recording**

- [ ] Record a hand shape (for example a thumbs-up). Five captures take under a minute,
      and the gesture works right away in Test.
- [ ] Record a movement (for example a swipe to the left): three recordings, each started
      by simply moving, and it works right away.
- [ ] The optional countdown can be switched off. No step has a time limit you must beat.
- [ ] Recording with no hand in view says so, instead of saving a bad sample.
- [ ] Recording a shape that looks very like an existing one shows a conflict warning.

**Test mode**

- [ ] The fired gesture and its confidence appear when you perform it.
- [ ] Doing nothing in particular (talking, scratching your face, reaching for a mug) for a
      minute causes few or no fires. Note the number shown by the false-trigger counter
      after marking false fires with **F**.
- [ ] A swipe fires once, and the return movement does not fire the opposite swipe.
- [ ] Holding a shape fires once (not repeatedly) unless "repeat" is on.

**Mapping, activation, packs**

- [ ] Map a gesture to an action from the dropdowns. The threshold, cooldown and hold
      sliders change behaviour as expected.
- [ ] Armed mode: nothing fires until the arm gesture is shown. Hasta disarms by itself
      after the idle time, and the status pill shows it.
- [ ] Export a pack, reload Studio (the unsaved warning appears first), import the file:
      everything is back.
- [ ] Importing a broken file (cut it in half in Notepad) shows a readable error and keeps
      the current pack.
- [ ] Both example packs load.

**Accessibility**

- [ ] Everything can be reached with Tab / Shift+Tab, and the focus ring is always visible.
- [ ] Narrator (Win+Ctrl+Enter) reads the buttons, sliders and status changes sensibly.
- [ ] At 200% browser zoom nothing is cut off.
- [ ] Windows "high contrast" theme keeps text and focus visible.

**Privacy**

- [ ] With DevTools → Network open while the camera runs for 2 minutes, every request goes
      to `127.0.0.1` (no `googleapis.com`, no other host).
- [ ] `pnpm build` then `pnpm --filter @hasta/studio preview` (port 4173) also works with
      Wi-Fi turned off after the first load.

## Part B: daemon and real input (milestone M6)

Open Notepad and PowerPoint (or any slide app) to have something to type into.

**Pairing and safety**

- [ ] `hasta-daemon` prints a token, a pairing link, and the kill-switch hotkey.
- [ ] Opening the pairing link connects Studio. The link disappears from the address bar,
      and the token is masked on the Connect screen.
- [ ] A wrong token is refused with a clear message. Five wrong tries lock pairing for a
      minute.
- [ ] The daemon refuses connections from another origin (open the Studio URL as
      `http://localhost:5173`: refused unless allowed with `--allow-origin`).
- [ ] `netstat -ano | findstr 47615` shows it listening on `127.0.0.1` only.

**Real key presses**

- [ ] With the presenter pack loaded and PowerPoint presenting: arm with an open palm,
      swipe left → next slide, swipe right → previous slide.
- [ ] Thumbs-up starts the slide show (PowerPoint: F5). Fist stops it (Esc).
- [ ] Media pack: play/pause, next and volume work with Spotify or a browser video.
- [ ] An `os-input` key combo (for example Ctrl+C / Ctrl+V in Notepad) works.
- [ ] Mouse click and scroll actions work.

**Kill switch**

- [ ] **Esc** in Studio stops actions immediately: gestures show as blocked in the
      activity log, and the daemon prints "Kill switch ON".
- [ ] **Ctrl+Shift+F12** stops actions even when Studio is not focused (try it while
      PowerPoint is focused).
- [ ] Pressing either again does not resume. Only the Resume button in Studio does.
- [ ] Closing the Studio tab stops actions ("reason: disconnect"). Reopening and pairing
      needs a Resume.
- [ ] Ctrl+C in the daemon terminal quits cleanly.

**Things the daemon must refuse**

- [ ] The daemon log never shows the token in full. (Search the terminal scrollback.)
- [ ] Ctrl+Alt+Delete and Ctrl+Shift+F12 cannot be used as actions: building either
      combo in the Actions screen shows an error instead of saving it. (The daemon also
      rejects them, which is covered by automated tests.)
