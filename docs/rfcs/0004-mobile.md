# RFC 0004: Hasta on phones and tablets

| Field   | Value                                                                       |
| ------- | --------------------------------------------------------------------------- |
| Status  | Accepted for Phase 3 (PWA); Draft for native control (needs follow-up RFCs) |
| Created | 2026-12-13                                                                  |
| Depends | [RFC 0001](0001-pack-format.md), [protocol.md](../protocol.md)              |

## 1. Summary

Phase 3 makes Hasta useful on phones and tablets in three steps of increasing risk:

1. **Studio as an installable Progressive Web App (built in Phase 3).** Record, test and
   share packs on a phone, offline, with the front or back camera. No new permissions or
   network access beyond what Studio already has.
2. **Phone as a remote for the computer (design below, not built).** The phone recognises
   gestures and asks the desktop daemon to press keys over the local network. This is
   the first time anything other than `127.0.0.1` could reach the daemon, so it needs a
   new, authenticated protocol version.
3. **Controlling the phone itself (design notes, not built).** For example an Android
   accessibility service that turns gestures into "back", "scroll" or "home". This needs
   native code and its own RFC.

## 2. Step 1: the Studio PWA

- A web app manifest (name, icons, `display: standalone`, theme colours) and the existing
  service worker make Studio installable and offline-capable.
- Layout: one column below 900 px, with large targets. The camera panel stays at the top
  so the hand is always visible while recording. The kill switch stays reachable at the
  top of the screen.
- Camera: a front/back camera switch (`facingMode`). The picture is mirrored only for the
  front camera. Landmarks always follow RFC 0001 §8 (selfie view), so for the back camera
  Studio mirrors x before recognition. A pack recorded with either camera then works with
  both.
- Performance: phones run the tracker in a worker like desktops. Studio shows FPS, and the
  docs suggest closing other apps if it drops below 15.
- What a phone can do in the PWA: everything except pressing keys on the phone itself.
  Browsers cannot inject input into other apps. Connecting to a daemon on the computer is
  step 2.

The privacy rules do not change: frames stay in the tracker, and the CSP still allows only
Studio's own origin and the local daemon.

## 3. Step 2: phone as a remote (protocol v2 design)

### 3.1 Threat model

The daemon currently trusts `127.0.0.1` plus a token. On a local network we must also
assume:

- other devices on the same Wi-Fi can see and replay traffic;
- browsers can be tricked into connecting to LAN addresses (DNS rebinding, malicious
  pages);
- phones change IP addresses and networks.

### 3.2 Design

- **Off by default.** `hasta-daemon --lan` enables it explicitly. The daemon prints the
  interface and address it listens on and asks for confirmation in the terminal.
- **Pairing by QR code.** The daemon shows a QR code holding its address and a fresh
  256-bit random key. It never leaves the daemon's memory except through the QR code on
  the screen. The phone scans it, so the key is never typed or sent over the network.
- **Every message is authenticated.** Plain `ws://` cannot be trusted on a LAN, and
  self-signed TLS certificates are not workable in phone browsers. So each message carries
  a strictly increasing counter and an HMAC-SHA-256 over the message and counter, using
  the pairing key. The daemon drops anything with a bad MAC or an old counter, which
  blocks replays. (The Web Crypto API provides HMAC in browsers.)
- **The same allow-list, the same kill switch.** Commands are exactly the Phase 0
  commands, with the same deny-list and rate limit. The daemon's hotkey still stops
  everything. A disconnect or 3 seconds of silence (the phone sends heartbeats) counts as
  a kill.
- **No landmarks or images over the network.** The phone recognises gestures itself and
  sends only commands such as `key_press right`, as Studio does today.
- **Visible state.** The daemon terminal shows which phone is paired. Pairing again
  replaces the key, and `--lan` sessions end when the daemon quits.

Open questions for the follow-up RFC: confidentiality (commands are visible on the LAN
though not forgeable; acceptable for slide clicks, not for anything sensitive); whether
Studio's CSP should allow `ws://` to private addresses only when the user pairs; and a
pure-Python HMAC implementation in the daemon (the standard library has `hmac`, so no new
dependency is needed).

## 4. Step 3: controlling the phone itself

| Platform | Mechanism                                                         | Notes                                                                                                                                                                        |
| -------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android  | An accessibility service with MediaPipe's Android hand landmarker | Can perform global actions (back, home, recents) and gestures (scroll, tap). Google Play reviews accessibility-service apps strictly, and the purpose must be accessibility. |
| iOS      | No public API to control other apps                               | Only inside Hasta's own app, or through Apple's built-in Switch Control. Hasta could act as a switch source only through supported accessories.                              |

Any native app must reuse `@hasta/core`'s algorithms (through a port such as
`embedded/hasta-lite`) and RFC 0001 packs, so a pack recorded on the computer works on the
phone. It needs its own RFC covering the action allow-list, the kill switch (a persistent
notification with "Stop"), and store-policy compliance.

## 5. Alternatives considered

- **A native app first.** Rejected for Phase 3: it is costly to build and maintain, and
  each store has its own review risk. The PWA covers recording and sharing packs today.
- **Sending landmarks from the phone to the desktop.** Rejected. It moves body data over
  the network for no gain, since the phone can recognise gestures itself.
- **TLS with a self-signed certificate.** Rejected. Phone browsers make users click
  through scary warnings, which teaches bad habits. The HMAC design gives authenticity
  without certificates.
