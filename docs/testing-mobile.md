# Manual test checklist (phones and tablets)

Studio's phone and tablet support (Phase 3, step 1 of [RFC 0004](rfcs/0004-mobile.md)) is
checked automatically only with emulated devices in Chromium. This list needs a real
phone or tablet. Run it before a release, or after changing the layout, the camera code,
the manifest or the service worker. Allow about 20 minutes per device.

Write down the device, the operating system and browser versions, and whether Studio
reported "a background worker" or "the page" for tracking. Tick each box. Anything that
fails is a bug report ([template](../.github/ISSUE_TEMPLATE/bug.yml)).

## Setup

Cameras only work on a secure page. Use one of:

- **A static HTTPS copy:** `pnpm fetch-models && pnpm --filter @hasta/studio build`, then
  serve `apps/studio/dist` from any HTTPS host you control.
- **Android only, over USB:** run `pnpm dev` on the computer, enable USB debugging on the
  phone, open `chrome://inspect/#devices` on the computer and forward port `5173` to
  `127.0.0.1:5173`. Then open `http://127.0.0.1:5173` in Chrome on the phone. The dev
  server has no service worker, so do the offline checks with an HTTPS copy.

## Android (Chrome)

- [ ] Studio opens in one column with no sideways scrolling, in portrait and landscape.
- [ ] Chrome offers **Install app** (menu). After installing, the Hasta icon is on the home
      screen (round or squircle, hand not cut off) and Studio opens without the address
      bar.
- [ ] **Stop all actions** stays at the top while you scroll through each section.
- [ ] Start camera: Chrome asks for permission once. The front camera picture is mirrored
      (raise your right hand: it appears on the right).
- [ ] "Which camera": **Back camera** switches to the rear camera without an error. Its
      picture is **not** mirrored, and hand points sit on your hand.
- [ ] With the back camera, hold your right hand in front of the phone: "Hand" says
      "Right hand". Move it to your left: the points move left on screen.
- [ ] Switching back to **Front camera** works, and the picture is mirrored again.
- [ ] Frames per second is 15 or more with tracking in "a background worker". If not,
      close other apps and note the device.
- [ ] Record a hand shape and a movement with the front camera, then test them in **Test**
      with the back camera (and the other way round). Both are recognised.
- [ ] Export the pack (a `.hasta` file is downloaded), then import it again on the Pack
      screen.
- [ ] Offline: open Studio once and start the camera, then turn on flight mode, close
      Studio and open it from the home screen. It loads, the camera starts and hands are
      tracked.
- [ ] All buttons are easy to tap; nothing is hidden under the notch or the navigation
      bar.
- [ ] TalkBack: the camera switch reads as "Which camera, Front camera, radio button,
      selected" (or similar), and Stop all actions is reachable by swiping.

## iPhone and iPad (Safari)

- [ ] Studio opens in one column on iPhone and in portrait on iPad, with no sideways
      scrolling.
- [ ] Share menu > **Add to Home Screen** shows the Hasta icon and the name "Hasta".
      Opened from the home screen, Studio runs without Safari's toolbars.
- [ ] Nothing is hidden under the notch, the Dynamic Island or the home indicator, in
      portrait and landscape.
- [ ] Start camera: Safari asks for permission. Front camera mirrored, back camera not.
- [ ] Switching between **Front camera** and **Back camera** works repeatedly without
      reloading. (Safari can ask for permission again in the installed app.)
- [ ] With the back camera, your right hand is reported as "Right hand", and moving it to
      your left moves the points left.
- [ ] Record and test a hand shape and a movement, swapping cameras between recording and
      testing. Export and re-import the pack.
- [ ] Offline: after one visit with the camera started, turn on flight mode and open
      Studio from the home screen. It loads and tracks hands.
- [ ] VoiceOver: the camera switch and Stop all actions are announced with their labels.

## Known limits

- Phones cannot press keys or control other apps from the browser. Connecting a phone to
  the daemon on a computer is step 2 of RFC 0004 and is not built yet.
- The back camera assumes your hand is in front of the phone, seen as you see it. If you
  prop the phone up with the back camera facing you, left and right movements swap: use
  the front camera for that.
