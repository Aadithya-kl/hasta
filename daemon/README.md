# hasta-daemon

`hasta-daemon` is the small program that lets Hasta Studio press keys and click the mouse
on your computer. Studio recognises your hand gestures in the browser; when a gesture is
mapped to an action (for example "swipe left = Right arrow"), Studio sends that action to
the daemon, and the daemon turns it into real keyboard or mouse input.

It is deliberately limited:

- It listens on `127.0.0.1` only (this computer), on port `47615` by default.
- Only Studio pages from an allowed address can connect, and only after pairing with a
  one-time token shown in the terminal.
- It only knows four kinds of action: press a key, press a key combo, click, and scroll.
  It cannot type text, run programs or move the pointer.
- It starts with the kill switch **on**: nothing happens until you pair and resume.

The full wire protocol is in [../docs/protocol.md](../docs/protocol.md). See also
[../docs/architecture.md](../docs/architecture.md).

## Install

You need Python 3.11 or newer.

**Windows (PowerShell):**

```powershell
cd daemon
py -3 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e .
```

**macOS / Linux:**

```bash
cd daemon
python3 -m venv .venv
source .venv/bin/activate
pip install -e .
```

Prefer [`uv`](https://docs.astral.sh/uv/)? `uv venv && uv pip install -e .` works too.

## Run

```bash
hasta-daemon             # real input
hasta-daemon --dry-run   # log actions instead of performing them (good for a first try)
```

`python -m hasta_daemon` does the same as `hasta-daemon`.

| Option                 | What it does                                                             |
| ---------------------- | ------------------------------------------------------------------------ |
| `--port N`             | Listen on port `N` (default `47615`).                                    |
| `--allow-origin URL`   | Also accept Studio served from `URL`, e.g. `http://localhost:3000`. Repeatable. |
| `--studio-url URL`     | Studio address used in the pairing link (default `http://127.0.0.1:5173`). |
| `--dry-run`            | Log actions; send no real input. The kill hotkey still works.            |
| `--no-hotkey`          | Do not register the Ctrl+Shift+F12 hotkey.                               |
| `--verbose`            | More logging (the pairing token is never logged).                        |

Press **Ctrl+C** in the terminal to quit.

## Pairing

On start-up the daemon prints a banner like this:

```
Hasta daemon 0.1.0 — listening on ws://127.0.0.1:47615 (this computer only)

  Pairing token:  K7QF-2MXD-9PZA-HT3W

  Pair: open Hasta Studio → Connect, and paste the token above.
  Or open this link to pair in one step:
    http://127.0.0.1:5173/#pair=K7QF-2MXD-9PZA-HT3W

  Kill switch: Ctrl+Shift+F12 stops all actions at once (resume from Studio).
  Press Ctrl+C here to quit.
```

Either paste the token into Studio (dashes and case do not matter) or open the link. A new
token is generated every time the daemon starts and is kept in memory only. After 5 wrong
tokens within a minute, pairing is refused for the next minute.

Only one Studio tab is connected at a time; pairing a new one disconnects the old one.

## Kill switch

The kill switch stops all actions at once. While it is on, every action is refused.

- **Ctrl+Shift+F12** anywhere on your computer turns it on.
- Studio's Stop button (or Esc) turns it on.
- Closing or reloading Studio turns it on.
- The daemon starts with it on.

Only Studio can turn it off again ("resume"). Pressing the hotkey again does not resume.

## What actions are allowed

| Kind          | Example                                                    |
| ------------- | ---------------------------------------------------------- |
| `key_press`   | `{"kind": "key_press", "key": "right"}`                    |
| `key_combo`   | `{"kind": "key_combo", "keys": ["ctrl", "shift", "t"]}`    |
| `mouse_click` | `{"kind": "mouse_click", "button": "left", "count": 1}`    |
| `scroll`      | `{"kind": "scroll", "dx": 0, "dy": 3}`                     |

Keys are letters, digits, `f1`–`f24`, the modifiers `ctrl`/`shift`/`alt`/`cmd`,
navigation and editing keys, media keys and common punctuation. A few combos are refused
even though their keys are allowed (`cmd+r`, `cmd+x`, `ctrl+alt+delete`, and the kill
hotkey). At most 20 actions per second are accepted. The exact rules are in
[../docs/protocol.md](../docs/protocol.md) section 5 and in
[`hasta_daemon/allowlist.py`](hasta_daemon/allowlist.py).

## Platform notes

- **Windows:** works out of the box. Input cannot reach windows running as administrator
  unless the daemon also runs as administrator (do not do that unless you need it).
- **macOS:** give your terminal app (Terminal, iTerm, …) the **Accessibility** permission
  in System Settings → Privacy & Security → Accessibility, then restart the terminal.
  The global hotkey may also need **Input Monitoring**.
- **Linux:** needs an X11 session (or permission to use `uinput`). Wayland sessions may
  block synthetic input and global hotkeys; if the hotkey cannot be registered the daemon
  prints a warning and keeps running, so use Studio's Stop button instead.
- Keys `f13`–`f24` do not exist on every platform; using a missing key returns a
  `sink_error` that says so.

## Development

The package layout, one small module per job:

| Module          | Job                                                              |
| --------------- | ---------------------------------------------------------------- |
| `allowlist.py`  | Key names, deny-listed combos, `validate_command`.               |
| `protocol.py`   | Parse client messages, build server messages, error/close codes. |
| `auth.py`       | Token generation and comparison, lockout, Host/Origin checks.    |
| `killswitch.py` | Thread-safe kill state with change listeners.                    |
| `sinks.py`      | Input backends: `PynputSink` (real), `LoggingSink`, `FakeSink`.  |
| `hotkey.py`     | The Ctrl+Shift+F12 global hotkey.                                |
| `server.py`     | The WebSocket server that ties it all together.                  |
| `__main__.py`   | Command-line options and the start-up banner.                    |

Install the dev tools and run the checks:

```bash
pip install -e ".[dev]"
ruff check .
ruff format --check .
pytest
```

The tests never send real input: they use `FakeSink`, and `PynputSink` refuses to start
inside pytest unless `HASTA_ALLOW_REAL_INPUT=1` is set.
