# Security policy

Hasta reads a webcam and sends key presses to your computer. We take security and privacy
reports seriously. Thank you for helping keep people safe.

## Supported versions

Hasta is in **Phase 0** (pre-release). There are no stable releases yet.

| Version                    | Supported |
| -------------------------- | --------- |
| `main` branch              | Yes       |
| Phase 0 pre-release builds | Yes       |
| Anything older             | No        |

Fixes go into `main`. Once we publish releases, this table will list which ones get
security fixes.

## How to report a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub:

1. Go to the repository's **Security** tab:
   <https://github.com/Aadithya-kl/hasta/security>.
2. Click **Report a vulnerability**. This uses GitHub's private vulnerability reporting.
   Or go straight to <https://github.com/Aadithya-kl/hasta/security/advisories/new>.
3. Fill in the form. Only you and the maintainers can see it.

If you cannot use GitHub's form, open a public issue that says only "I have a security
report, please contact me" with no details, and a maintainer will set up a private
channel.

### What to include

- What the problem is and what an attacker could do with it.
- Which part of Hasta is affected (daemon, Studio, a package, an adapter) and the commit
  or version.
- Your operating system and browser, if relevant.
- Clear steps to reproduce. A small script or test is ideal.
- Whether you think it is already being exploited.
- How you would like to be credited, or if you prefer to stay anonymous.

**Do not send images or videos of yourself or anyone else.** Describe gestures in words,
or use synthetic landmark data. We never need camera footage to fix a bug.

## What happens next

| Step                                        | Target                                       |
| ------------------------------------------- | -------------------------------------------- |
| We acknowledge your report                  | Within **5 days**                            |
| We confirm the problem and share a fix plan | Within **30 days**                           |
| We release the fix and publish an advisory  | As soon as the fix is ready, agreed with you |

We will keep you updated, credit you in the advisory if you want, and ask for a CVE when it
makes sense. Hasta is run by volunteers, so please be patient with us. Please give us a
reasonable chance to fix the problem before you disclose it publicly. We aim for 90 days at
most.

## Scope

These are in scope. We especially want to hear about them:

- **Daemon token or origin bypass.** Any way to send commands to the daemon without the
  pairing token, from a web page whose origin is not on the allow-list, from another
  machine, or through DNS rebinding.
- **Running actions that are not allow-listed.** Any way to make the daemon type text,
  run a program or shell command, press a deny-listed combo, hold a key down, move the
  pointer, or do anything outside the four allowed command kinds.
- **Kill switch failures.** Any way to make actions run while the kill switch is on, or to
  resume without the user's deliberate action.
- **Camera frames leaving memory.** Any code path that writes camera frames to disk
  (including caches, logs, crash dumps or test fixtures) or sends them over the network.
- **Pack parsing.** Crashes, hangs, excessive memory use, prototype pollution, or code
  execution from a malicious `.hasta` file, and any way to smuggle image data into a pack.
- **Cross-site scripting (XSS) in Studio**, for example through pack names, descriptions
  or the `#pair=` link.
- **Pairing token leaks**, for example the token being written to disk, logs, browser
  history or a referrer.

## Out of scope

- Attacks that need someone to already control your user account or have administrator
  rights on your computer. They can press keys without Hasta.
- Other programs on your computer that read the pairing token from the daemon's terminal
  window.
- Recognition mistakes, for example a gesture being misread. Please report those as normal
  bugs.
- Denial of service by flooding the daemon from your own machine, beyond the documented
  rate limit.
- Bugs in third-party dependencies (such as MediaPipe or pynput) that do not affect Hasta.
  Please report those upstream. Tell us too if Hasta makes them worse.
- Missing security headers or best-practice findings with no demonstrated impact.
- Social engineering of maintainers or users.

## Security model in brief

Full details are in [docs/protocol.md](docs/protocol.md).

- **Loopback only.** The daemon listens on `127.0.0.1` only. It is never reachable from
  the network.
- **Host and Origin checks.** Every connection must have a `Host` of `127.0.0.1:<port>` or
  `localhost:<port>` (defence against DNS rebinding) and an `Origin` on the allow-list.
  Anything else gets HTTP 403.
- **Pairing token in memory.** The daemon creates a random pairing token at start-up. It is
  kept in memory only, shown once in the terminal, and compared in constant time. Too many
  wrong tokens cause a lockout.
- **Allow-list of four command kinds.** The daemon only accepts `key_press`, `key_combo`,
  `mouse_click` and `scroll`, with checked key names and values. Some combos, such as the
  Run dialog, are always refused.
- **Kill switch.** Pressing **Ctrl+Shift+F12** stops all actions at once. The daemon also
  starts in the stopped state, and stops when Studio disconnects. Only a paired client can
  resume it.
- **No text, no shell, no programs.** There is no command for typing free text, running a
  shell command or launching a program, and there never will be without an RFC approved
  unanimously by the steering group (see [GOVERNANCE.md](GOVERNANCE.md)).
- **On-device processing.** Camera frames are processed in memory, in the browser, and are
  never saved or sent anywhere. Packs hold only normalised hand-landmark numbers.
