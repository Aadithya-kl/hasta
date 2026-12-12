# Daemon wire protocol, version 1

Studio (or any client) talks to `hasta-daemon` over a WebSocket on the loopback
interface. This document is the contract between `packages/adapter-sdk`
(`DaemonClient`) and `daemon/hasta_daemon`. Change both sides together.

## 1. Transport and connection rules

| Rule              | Value                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Address           | `ws://127.0.0.1:47615` by default (`--port` to change). The daemon binds **only** to `127.0.0.1`.                                                                                                                   |
| Host header       | Must be `127.0.0.1:<port>` or `localhost:<port>`, otherwise HTTP 403 (DNS-rebinding defence).                                                                                                                       |
| Origin header     | Required and must be in the allow-list, otherwise HTTP 403. Default allow-list: `http://127.0.0.1:5173`, `http://localhost:5173`, `http://127.0.0.1:4173`, `http://localhost:4173`. Add more with `--allow-origin`. |
| Message format    | One JSON object per text frame, UTF-8. Binary frames close the connection (code 1003).                                                                                                                              |
| Maximum size      | 4096 bytes per message. Larger messages close the connection (code 1009).                                                                                                                                           |
| Handshake timeout | The first message must be `hello` within 5 seconds, otherwise close with code 4401.                                                                                                                                 |
| Clients           | One authenticated client at a time. A new authenticated client replaces the old one, which is closed with code 4000 (`replaced`).                                                                                   |

## 2. Pairing token

- Generated at start-up from `secrets` (cryptographic randomness): 16 characters from the
  alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O/1/I/L), shown in groups of four:
  `K7QF-2MXD-9PZA-HT3W` (about 79 bits).
- Kept **in memory only**. Never written to disk or logs other than the start-up banner.
- Compared with a constant-time comparison. Dashes and case are ignored when comparing.
- After 5 failed `hello` attempts within 60 seconds, every `hello` is refused for the next
  60 seconds (`error` code `locked_out`).

Start-up banner (printed to the terminal):

```
Hasta daemon 0.1.0 — listening on ws://127.0.0.1:47615 (this computer only)

  Pairing token:  K7QF-2MXD-9PZA-HT3W

  Pair: open Hasta Studio → Connect, and paste the token above.
  Or open this link to pair in one step:
    http://127.0.0.1:5173/#pair=K7QF-2MXD-9PZA-HT3W

  Kill switch: Ctrl+Shift+F12 stops all actions at once (resume from Studio).
  Press Ctrl+C here to quit.
```

Studio reads `#pair=` from its URL, removes it from the address bar immediately with
`history.replaceState`, and connects.

## 3. Messages from client to daemon

```jsonc
{ "type": "hello", "v": 1, "token": "K7QF-2MXD-9PZA-HT3W", "client": "hasta-studio/0.1.0" }
{ "type": "command", "id": "c-42", "command": { "kind": "key_press", "key": "right" } }
{ "type": "kill" }
{ "type": "resume" }
{ "type": "status" }
```

- `id` is any string of 1–64 characters chosen by the client; it is echoed in the reply.
- Every message other than `hello` requires a completed `hello`.
- Unknown `type` values or unknown fields are rejected with `error` code `bad_message`.

## 4. Messages from daemon to client

```jsonc
{ "type": "welcome", "v": 1, "daemon": "hasta-daemon/0.1.0", "platform": "windows",
  "commands": ["key_press", "key_combo", "mouse_click", "scroll"],
  "killed": true, "reason": "startup" }
{ "type": "ack", "id": "c-42" }
{ "type": "error", "id": "c-42", "code": "action_not_allowed", "message": "…" }
{ "type": "status", "killed": true, "reason": "hotkey" }
```

The daemon sends `status` whenever the kill state changes (for example when the hotkey
is pressed) and in reply to a `status` request.

### Error codes

| Code                  | Meaning                                                             | Connection   |
| --------------------- | ------------------------------------------------------------------- | ------------ |
| `unauthorized`        | Missing or wrong token, or a message before `hello`.                | closed, 4401 |
| `locked_out`          | Too many wrong tokens recently.                                     | closed, 4429 |
| `unsupported_version` | `hello.v` is not 1.                                                 | closed, 4400 |
| `bad_message`         | Not JSON, not an object, unknown type or fields, wrong field types. | stays open   |
| `action_not_allowed`  | The command kind or a key/button/value is not on the allow-list.    | stays open   |
| `killed`              | The kill switch is on; nothing runs until `resume`.                 | stays open   |
| `rate_limited`        | More than 20 commands in the last second.                           | stays open   |
| `sink_error`          | The operating system refused the input. The message says why.       | stays open   |

## 5. Commands (the allow-list)

Only these four kinds exist. Anything else, including any way to type text, run a
program or a shell command, is rejected with `action_not_allowed`.

| Kind          | Fields                                                   | Rules                                                                                                                                                                                                                  |
| ------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key_press`   | `key`                                                    | `key` is an allowed key name (5.1). Pressed and released.                                                                                                                                                              |
| `key_combo`   | `keys`: array                                            | 2–4 distinct allowed keys. All but the last must be modifiers; the last must not be a modifier. Pressed in order, released in reverse order, always released even on error. Combos on the deny-list (5.2) are refused. |
| `mouse_click` | `button`: `left` \| `right` \| `middle`, `count`: 1 \| 2 | Clicks at the current pointer position. Never moves the pointer.                                                                                                                                                       |
| `scroll`      | `dx`, `dy`: integers −20…20                              | Not both zero. Positive `dy` scrolls down, positive `dx` scrolls right.                                                                                                                                                |

Commands never hold a key or button down after they finish.

### 5.1 Key names

- Letters `a`–`z`, digits `0`–`9`, function keys `f1`–`f24`.
- Modifiers: `ctrl`, `shift`, `alt`, `cmd` (the Windows key on Windows, Command on macOS).
- Navigation and editing: `up`, `down`, `left`, `right`, `home`, `end`, `page_up`,
  `page_down`, `enter`, `esc`, `tab`, `space`, `backspace`, `delete`, `insert`,
  `print_screen`.
- Media: `media_play_pause`, `media_next`, `media_previous`, `media_volume_up`,
  `media_volume_down`, `media_volume_mute`.
- Punctuation: `minus`, `equals`, `comma`, `period`, `slash`, `backslash`, `semicolon`,
  `quote`, `bracket_left`, `bracket_right`, `grave`.

### 5.2 Deny-listed combos

`cmd+r` (Run dialog), `cmd+x` (power menu), `ctrl+alt+delete`, and the kill hotkey
`ctrl+shift+f12`. The list lives in `daemon/hasta_daemon/allowlist.py`.

## 6. Kill switch

The daemon has one kill state with a reason:

| Reason       | When                                                                               |
| ------------ | ---------------------------------------------------------------------------------- |
| `startup`    | The daemon just started. Studio resumes after the user pairs.                      |
| `hotkey`     | The global hotkey **Ctrl+Shift+F12** was pressed.                                  |
| `client`     | The client sent `kill` (Studio's Esc key or Stop button).                          |
| `disconnect` | The authenticated client disconnected (for example Studio was closed or reloaded). |

While killed, every command is refused with `killed`. Pressing the hotkey again does
**not** resume. Only an authenticated client's `resume` clears the kill state.

## 7. Edge cases (as implemented and tested)

- **`bad_message` vs `action_not_allowed`:** malformed input (wrong JSON types, `true`
  where a number is expected, unknown or missing fields) is `bad_message`. Well-formed
  input that is not on the allow-list (unknown kind or key, combo rules, deny-list,
  out-of-range values) is `action_not_allowed`.
- **Order of checks for a command:** envelope, rate limit, allow-list, kill switch, then the
  input sink. Rejected-by-rate-limit commands do not count towards the limit.
- **Before `hello`:** a valid non-`hello` message gets `unauthorized` (close 4401). Non-JSON
  or a malformed `hello` gets `bad_message`, but the 5-second deadline still applies. A
  second `hello` on a paired connection is `bad_message`.
- **`hello` checks** run in the order lockout, version, token. A missing token counts as a
  failed attempt; a wrong version does not.
- **`reason`** is `null` when not killed. Killing while already killed keeps the first reason
  and sends no new `status`.
- **`kill` and `resume`** always get a `status` reply. Changes from elsewhere (the hotkey) are
  pushed to the paired client.
- **Replacement is not a disconnect:** the kill state is unchanged and shown in the new
  client's `welcome`.
- **`welcome.platform`** is `windows`, `macos` or `linux`.
- **Matching:** Host and Origin compare case-insensitively; a trailing `/` on the Origin is
  ignored; repeated Host or Origin headers are refused; a Host without a port is refused;
  whitespace, dashes and case in the token are ignored.
- **Close reasons** carry the error code as text (for example 4401 `unauthorized`).
- **Platform limits:** `f13`–`f24` do not exist on every system (the daemon answers
  `sink_error`). The global hotkey may be unavailable on Wayland or headless Linux; the
  daemon warns and keeps running, and Studio's kill switch still works.
- **Logs:** the token is never logged, even with `--verbose` (the WebSocket library's frame
  logging is kept at INFO).

## 8. Versioning

`hello.v` and `welcome.v` carry the protocol version (1). A breaking change raises it; the
daemon refuses versions it does not speak with `unsupported_version`.
