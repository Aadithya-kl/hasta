"""The global kill hotkey, Ctrl+Shift+F12 (protocol.md section 6).

pynput runs the listener on its own thread; when the hotkey fires we call
``killswitch.kill("hotkey")``, which is thread-safe. Pressing it again never resumes.

Registering a global hotkey can fail (for example on Linux without an X server, or on
Wayland). In that case we log a warning and carry on: the client can still use its own
Stop button, and closing the client also kills.
"""

from __future__ import annotations

import logging
from typing import Any

from .killswitch import KillSwitch

log = logging.getLogger(__name__)

KILL_HOTKEY = "<ctrl>+<shift>+<f12>"


def start_kill_hotkey(killswitch: KillSwitch) -> Any | None:
    """Start listening for the kill hotkey.

    Returns the running pynput listener (call ``.stop()`` on it when shutting down), or
    ``None`` if the hotkey could not be registered.
    """

    def on_hotkey() -> None:
        killswitch.kill("hotkey")

    try:
        from pynput import keyboard  # lazy: importing pynput talks to the display server

        listener = keyboard.GlobalHotKeys({KILL_HOTKEY: on_hotkey})
        listener.daemon = True
        listener.start()
    except Exception as exc:
        log.warning(
            "Could not register the kill hotkey Ctrl+Shift+F12 (%s). The daemon keeps "
            "running; use Studio's Stop button (or close Studio) to stop actions.",
            exc,
        )
        return None
    log.info("Kill hotkey Ctrl+Shift+F12 is active.")
    return listener
