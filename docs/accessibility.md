# Accessibility in Hasta

Hasta exists to make computers easier to use for people who find a keyboard, mouse or
touchscreen hard, tiring or impossible. Studio, the app where people record and tune
their gestures, has to be usable by those same people. This document sets out what we
promise, what Studio actually does today (checked against the code), what is still
missing, and how to tell us about a problem.

See also: the accessibility checklist in [CONTRIBUTING.md](../CONTRIBUTING.md#accessibility-checklist-for-ui-changes)
and [docs/architecture.md](architecture.md) for how the pieces fit together.

## 1. Our commitments

1. **Your gestures, your way.** Hasta never ships a fixed gesture vocabulary that you must
   perform "correctly". You record your own gestures, with whichever hand, range of
   movement and speed works for you, and you can tune how sure Hasta must be.
2. **Keyboard first.** Everything in Studio works with the keyboard alone, with a visible
   focus indicator.
3. **Large targets.** Every interactive element is at least 44 by 44 CSS pixels.
4. **Screen-reader friendly.** Every control has a label, and status changes are announced.
5. **No time pressure.** No step has a time limit you cannot turn off or extend.
6. **Never colour alone.** Status is always shown with text as well as colour.
7. **Calm motion.** Animations respect `prefers-reduced-motion`.
8. **A way out, always.** One key (Esc) or one big button stops every action at once.
9. **No judgement of bodies.** Hasta never infers or labels anyone's health or ability
   (section 3).

## 2. What Studio does today

This audit was done by reading `apps/studio/src` (components, screens, `App.tsx`,
`styles.css`) and by a keyboard walk-through of the production build (`vite build`,
`vite preview`) in Chromium with Playwright, using a fake camera. It has **not** yet been
checked with a real screen reader (see section 4).

Legend: **Yes** = done and verified; **Partly** = done with known gaps; **No** = not done.

### 2.1 Target sizes: Yes

- `styles.css` sets `--target: 44px` and applies it as `min-height` (and `min-width` for
  `.btn`) to buttons, nav buttons, text inputs, selects, textareas, range inputs,
  `details summary`, and the `.check` / `.radio` labels.
- Checkboxes and radio buttons are drawn at 1.35rem but sit inside a label that is at
  least 44 px tall and is itself clickable.
- The Stop and Resume buttons (`.btn-kill`, `.btn-resume`) and the main recording and
  export buttons (`.btn-large`) are 56 px tall (Stop and Resume are 48 px in the narrow
  phone header, so they fit next to the title).
- The Playwright check found no visible interactive element smaller than 44 x 44 px on any
  screen, with or without the camera running. Since Phase 3 it also runs with emulated
  phones and tablets (Pixel 7, iPad Mini, 360 px and 320 px wide); see section 2.14.

### 2.2 Keyboard navigation and focus management: Yes

- All controls are native `<button>`, `<input>`, `<select>`, `<textarea>`, `<details>` and
  `<label>` elements, so they work with Tab, Shift+Tab, Enter, Space and arrow keys
  without custom key handling.
- Tab order follows the page: skip link, Stop button, section navigation, the camera
  panel, then the current screen.
- The section navigation (`App.tsx`) is a list of buttons inside
  `<nav aria-label="Studio sections">`; the current one has `aria-current="page"`.
- When recording starts, focus moves to the recorder's heading
  (`GesturesScreen.tsx`, `headingRef` with `tabIndex={-1}`).
- Changing section moves focus to the new section's heading. After recording,
  cancelling or deleting, focus returns to the Gestures heading.

### 2.3 Visible focus style: Yes

- `:focus-visible` draws a 3 px solid outline in `--focus` (`#a14a00` light, `#ffb000` dark) with a 3 px offset
  on every focusable element. Headings that receive focus programmatically have no
  outline (`h2:focus { outline: none; }`), which is intended.
- The hidden file input shows its focus on the visible "Import a .hasta file" label
  (`.dropzone:focus-within`).

### 2.4 Skip link: Yes

`App.tsx` renders "Skip to main content" as the first element. It is off screen until
focused (`.skip-link:focus` moves it into view) and targets `<main id="main"
tabIndex={-1}>`. Verified: Enter on the link moves focus to `main`.

### 2.5 Live regions and announcements: Mostly yes

| Where                                                                       | How                                                                                                     |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Activity log (`ActivityLog.tsx`)                                            | `<ol aria-live="polite" aria-relevant="additions">`: recognised gestures, sent actions, arming, errors. |
| Recorder progress                                                           | `role="status" aria-live="polite"`: "2 of 3–5 samples", countdown, "Waiting for your movement…".        |
| Recorder threshold suggestion, saved notices, import result, unsaved banner | `role="status"`.                                                                                        |
| Kill switch state                                                           | `role="status"` paragraph when stopped.                                                                 |
| Errors (camera, recording, import, connect)                                 | `role="alert"`.                                                                                         |

The live meters update about ten times a second but are not live regions, so they do not
flood a screen reader; each `Meter` has `role="group"` and an `aria-label` with the
percentage. Status regions stay mounted (empty and visually hidden when there is nothing to say), so
screen readers announce new messages reliably.

### 2.6 Labels: Yes

- Every input, select and textarea has a `<label htmlFor>` (generated with `useId`), or a
  `<fieldset>` with a `<legend>` for groups (gesture type, activation mode, key
  combination).
- `Slider.tsx` shows the value in words in an `<output>` and sets `aria-valuetext`
  (for example "0.25 s" or "70%"), with an optional hint linked by `aria-describedby`.
- The video has `aria-label` ("Your camera picture with the tracked hand drawn on top");
  the overlay canvas is `aria-hidden`.
- Decorative symbols are hidden (`■` in the Stop button, the sample dots), and keyboard
  shortcuts are exposed with `aria-keyshortcuts` ("Escape" on Stop, "F" on "Mark last as
  false trigger").
- The token field's Show/Hide button uses `aria-pressed`.
- All Studio strings go through `t()`, and `<html lang>` follows the chosen language.

### 2.7 Reduced motion: Yes, with little to reduce

`styles.css` turns off all CSS transitions and animations under
`@media (prefers-reduced-motion: reduce)`. Studio currently has no CSS animations; the
moving parts are the live camera picture and the hand overlay, which reflect the
person's own movement. The overlay can be turned off ("Show hand points").

### 2.8 Colour and contrast: Yes (high-contrast mode lightly handled)

- Light and dark themes follow `prefers-color-scheme`. Text colours were checked against
  their backgrounds: body text, muted text (`#4a5260`, 7.3:1 on the light background),
  links, warnings and errors all pass 4.5:1 in both themes, and white text on the blue,
  red and green buttons passes (5.4:1 or better).
- Status never relies on colour alone: status chips are words ("Camera on", "Not armed"),
  meters print the percentage and a "✓" when it passes the threshold, and the threshold
  is also a marker line on the bar.
- The focus outline and form-field borders reach 3:1 in both themes. Basic
  `forced-colors` styles keep borders and focus visible in Windows high-contrast mode.

### 2.9 No time-limited steps: Mostly yes

- **Static recording** captures when you press "Capture sample". The 3-second countdown is
  **optional and off by default** (`withCountdown` starts `false` in `GesturesScreen.tsx`;
  checkbox "Use a 3-second countdown before capturing").
- **Dynamic recording** has no time limit: Studio waits for your movement for as long as it
  takes, and you can cancel. The help text says so ("There is no time limit.").
- If no hand is seen for about a second during a static capture (`captureStatic`,
  30 frames), the capture stops with "No hand in view"; nothing is lost and you can press
  Capture again.
- **Armed mode's idle timeout** is a deliberate safety time limit: it disarms after a quiet
  period. It is adjustable from 2 to 600 seconds on the Activation screen, and "Always"
  mode has no timeout at all. You can also arm with the "Arm now" button instead of a
  gesture.

### 2.10 Gesture-size sensitivity: Yes (for movements)

The pack setting `settings.gestureSize` (0.25 to 3, default 1; Activation screen,
"Gesture size", 25 % to 300 %) sets how big a movement must be before it counts:

- `packages/core/src/dynamic.ts`: `minExtentFor(gestureSize)` = 1.5 x `gestureSize` palm
  units;
- `packages/core/src/engine.ts`: `scoreMovement` ignores movements smaller than that
  (`bigEnough: false`);
- `apps/studio/src/runtime/recorder.ts`: `captureDynamic` rejects recordings smaller than
  0.8 x that size, with a message suggesting a lower gesture size.

The hint on the slider says: "Lower it if large movements are hard or tiring." Gesture
size does not affect static hand shapes; for those, use the threshold.

### 2.11 Per-gesture thresholds and hold times: Yes

On the Actions screen (`MapScreen.tsx`) each gesture has its own:

- **Confidence needed** (threshold), 30 % to 98 %. After recording, Studio suggests a
  threshold from how similar your own samples are (`suggestStaticThreshold`,
  `suggestDynamicThreshold`) and warns if another gesture looks too similar.
- **Wait before it can fire again** (cooldown), 0 to 5 s.
- **Hold for** (static gestures), 0 to 3 s: useful if tremor or involuntary movement causes
  accidental triggers.
- **Repeat while held** (static gestures).
- **Which hand** is set when a gesture is recorded: either hand, left only or right only.

The Test screen counts triggers and false triggers so people can tune these safely; it
does not send actions unless "Also run the actions while testing" is ticked.

### 2.12 Kill switch: Yes

- `KillSwitch.tsx` is always in the header: a large red "Stop all actions" button (56 px
  tall), and the **Esc** key anywhere in Studio (a capture-phase `keydown` listener on
  `window`). Below 900 px wide the header sticks to the top of the screen, so the button
  is always reachable while scrolling (unless the screen is shorter than 500 px, where a
  sticky header would cover the page).
- Stopping kills the recogniser and, when connected, the daemon. Resuming always needs a
  deliberate click on "Resume actions"; no key resumes, so a held or bumped key cannot
  restart actions.
- The daemon has its own global hotkey (Ctrl+Shift+F12) and starts stopped; closing Studio
  also stops it.

### 2.13 Mirror setting and left-handed use: Yes

- Activation screen: "Let a gesture recorded with one hand work with the other hand"
  (`normalisation.mirror`, on by default). With it on, a left hand is mirrored onto
  right-hand form before matching (`normaliseShape` in `packages/core/src/normalise.ts`),
  so a left-handed person can use packs recorded with a right hand and the other way
  round.
- Movements are never mirrored: a swipe to the left is a swipe to the left whichever hand
  makes it.
- Hasta reports the person's real (anatomical) hand, not the mirrored picture's, so
  "left hand only" means your left hand.

### 2.14 Phones, tablets and touch: Partly (emulated only)

- **One column below 900 px:** the camera comes first, then the current screen, then the
  activity log. This is also the DOM order, so reading and focus order match what is on
  screen at every width. On wide screens CSS grid places the activity log under the
  camera instead.
- **Kill switch:** in a sticky header next to the title (section 2.12). The "Esc" hint is
  hidden on touch screens without a keyboard (`hover: none` and `pointer: coarse`); the
  button keeps `aria-keyshortcuts`.
- **No sideways scrolling:** checked on every screen at 320 px (1280 px at 400% zoom),
  360 px, 412 px (Pixel 7) and 768 px (iPad Mini). The section buttons wrap onto more
  lines instead of hiding.
- **Safe areas:** `viewport-fit=cover` with `env(safe-area-inset-*)` padding keeps
  controls clear of notches, rounded corners and the home indicator.
- **Front and back camera:** a labelled radio group ("Which camera") with a hint, shown
  on touch devices and wherever the browser reports more than one camera. The picture is
  mirrored only for the front camera; gestures and "left hand"/"right hand" mean the same
  with both cameras.
- **Installed app:** the manifest uses `display: standalone`, so the browser's own
  controls disappear. Studio's controls do not depend on them.
- **Not yet checked on real devices or with TalkBack or VoiceOver on iOS.** Run
  [testing-mobile.md](testing-mobile.md).

## 3. The rule: no inference about health or ability

**Hasta never infers or labels a user's health or ability from their movement.**

- The recogniser compares your movement with **your own** recorded templates and produces
  only gesture scores. There is no model or field that estimates tremor, range of
  movement, fatigue, diagnosis or ability, and we will not add one.
- If someone wants to describe their needs (for example "I record with my left hand
  resting on the desk"), they write it themselves in the pack's **Notes** field
  (`notes`, free text, optional, at most 2000 characters; Pack screen, "Notes (optional,
  free text)"). Hasta never fills it in, parses it or acts on it.
- Gesture settings such as a low gesture size or a long hold time are just settings. They
  must never be presented as, or turned into, a statement about the person.
- The same rule applies to research and to future dataset work (see the "Design and
  accessibility research" lane in CONTRIBUTING.md): no collecting or publishing anything
  that infers or labels a person's health or ability from their movement, informed
  consent for any study, and no video.

## 4. Known gaps and to-do list

We would rather list problems honestly than claim more than we have.

**Fixed after the first audit (December 2026):** focus-ring and field-border contrast
in the light theme (focus `#a14a00`, borders `#7b8494`, both above 3:1); visible focus on
the "Import a .hasta file" control; focus moves to the new section's heading when you
change section, and returns to the Gestures heading after recording, cancelling or
deleting; status regions (kill switch, gesture and pack notices) stay mounted so changes
are announced; the Test screen no longer announces a gesture twice; the "F" shortcut can
be turned off; all Studio strings go through `t()` and `<html lang>` follows the chosen
language; basic `forced-colors` styles; "Add a sample" and the recorder agree on limits;
the camera hint and export privacy hint are corrected; hold and cooldown sliders cover the
full ranges the pack format allows; the activity list is keyboard-scrollable.

Still open:

1. **Esc is reserved for the kill switch.** Because Esc stops actions everywhere
   (`KillSwitch.tsx`), it cannot also close or cancel things. This is a deliberate safety
   choice. It means every cancel action needs a visible button. The rename field is
   currently cancelled by submitting it unchanged.
2. **The activity log can be chatty.** It announces every recognition, including blocked
   ones and the follow-up "sent" line, and there is no way to quieten it. A
   "fewer announcements" setting would help.
3. **The countdown cannot be cancelled once started,** except with the recorder's Cancel,
   which leaves the recorder.
4. **Adapter action labels and the tracker's camera error messages** are English-only.
   They come from packages outside Studio's catalogue.
5. **Forced colours are only lightly handled.** Meter fills and sample dots may still
   disappear in Windows high-contrast mode (the text remains). This is untested on real
   Windows.
6. **Not tested with assistive technology yet.** So far there has been no testing with:
   - screen readers: NVDA, JAWS, Narrator, VoiceOver (macOS or iOS), TalkBack, Orca;
   - speech input: Dragon, Voice Control;
   - switch access or eye-gaze systems;
   - zoom at 200% and 400% on real browsers (the layout switches to one column below
     900 px; an emulated 320 x 200 px viewport, which is 1280 x 800 at 400%, has no
     sideways scrolling, but this is not a substitute for real zoom testing);
   - any browser other than Chromium (real phones and tablets included: so far only
     emulated in Chromium, see [testing-mobile.md](testing-mobile.md)).

   User studies with disabled people have not started. This is good first issue 20 and
   part of the Windows checklist in [testing-windows.md](testing-windows.md).

## 5. Reporting an accessibility problem

Please tell us. Accessibility bugs are treated as real bugs, not nice-to-haves.

1. Open a [bug report](../.github/ISSUE_TEMPLATE/bug.yml) (on GitHub: **New issue** ->
   **Bug report**). Start the title with `bug: accessibility:` and choose **Studio
   (apps/studio)** as the component if you are not sure.
2. In "What happened?" and "Steps to reproduce", please include:
   - the assistive technology and version you use, if any (screen reader, speech input,
     switch access, eye gaze, screen magnifier, high-contrast mode, keyboard only);
   - your browser and operating system;
   - which screen and which control, and what you expected to hear or see.
3. **Privacy:** do not attach webcam pictures or videos of yourself. Describe the gesture in
   words. Only describe your own health or ability if you want to; it is never needed.
4. Security problems go through private vulnerability reporting instead (see
   [SECURITY.md](../SECURITY.md)).

Want to help fix things? See the "Design and accessibility research" lane and the
accessibility checklist in [CONTRIBUTING.md](../CONTRIBUTING.md). We especially welcome
disabled contributors and people who rely on alternative input.
