"""Input sinks: the only code that turns a validated command into keyboard/mouse input.

* :class:`PynputSink` sends real input through `pynput`.
* :class:`LoggingSink` only logs what it would do (``--dry-run``).
* :class:`FakeSink` records calls in a list; the tests use it so they never press keys.

All sinks take already-validated values (see :mod:`hasta_daemon.allowlist`), so they do
not re-check the allow-list.
"""

from __future__ import annotations

import logging
import os
import sys
from collections.abc import Sequence
from typing import Any, Protocol

log = logging.getLogger(__name__)


class SinkError(Exception):
    """The operating system (or pynput) could not perform the input."""


class InputSink(Protocol):
    """What the server needs from an input backend. Every method is blocking."""

    def key_press(self, key: str) -> None: ...

    def key_combo(self, keys: Sequence[str]) -> None: ...

    def mouse_click(self, button: str, count: int) -> None: ...

    def scroll(self, dx: int, dy: int) -> None: ...


class FakeSink:
    """Records every call as a tuple in :attr:`calls`. For tests only."""

    def __init__(self) -> None:
        self.calls: list[tuple[Any, ...]] = []

    def key_press(self, key: str) -> None:
        self.calls.append(("key_press", key))

    def key_combo(self, keys: Sequence[str]) -> None:
        self.calls.append(("key_combo", tuple(keys)))

    def mouse_click(self, button: str, count: int) -> None:
        self.calls.append(("mouse_click", button, count))

    def scroll(self, dx: int, dy: int) -> None:
        self.calls.append(("scroll", dx, dy))


class LoggingSink:
    """Dry-run sink: logs each command instead of performing it."""

    def key_press(self, key: str) -> None:
        log.info("[dry-run] key_press %s", key)

    def key_combo(self, keys: Sequence[str]) -> None:
        log.info("[dry-run] key_combo %s", "+".join(keys))

    def mouse_click(self, button: str, count: int) -> None:
        log.info("[dry-run] mouse_click %s x%d", button, count)

    def scroll(self, dx: int, dy: int) -> None:
        log.info("[dry-run] scroll dx=%d dy=%d", dx, dy)


#: Our key names that are ``pynput.keyboard.Key`` attributes (the names happen to match).
_SPECIAL_KEYS: dict[str, str] = {
    "ctrl": "ctrl",
    "shift": "shift",
    "alt": "alt",
    "cmd": "cmd",
    "up": "up",
    "down": "down",
    "left": "left",
    "right": "right",
    "home": "home",
    "end": "end",
    "page_up": "page_up",
    "page_down": "page_down",
    "enter": "enter",
    "esc": "esc",
    "tab": "tab",
    "space": "space",
    "backspace": "backspace",
    "delete": "delete",
    "insert": "insert",
    "print_screen": "print_screen",
    "media_play_pause": "media_play_pause",
    "media_next": "media_next",
    "media_previous": "media_previous",
    "media_volume_up": "media_volume_up",
    "media_volume_down": "media_volume_down",
    "media_volume_mute": "media_volume_mute",
    **{f"f{n}": f"f{n}" for n in range(1, 25)},
}

#: Our punctuation names and the character pynput should type for them.
_PUNCTUATION_CHARS: dict[str, str] = {
    "minus": "-",
    "equals": "=",
    "comma": ",",
    "period": ".",
    "slash": "/",
    "backslash": "\\",
    "semicolon": ";",
    "quote": "'",
    "bracket_left": "[",
    "bracket_right": "]",
    "grave": "`",
}


def _running_under_pytest() -> bool:
    return "pytest" in sys.modules or "PYTEST_CURRENT_TEST" in os.environ


class PynputSink:
    """Sends real keyboard and mouse input with pynput.

    Safety net: refuses to start inside a pytest run unless ``HASTA_ALLOW_REAL_INPUT=1``,
    so a test that forgets to use :class:`FakeSink` fails instead of pressing keys.
    """

    def __init__(self) -> None:
        if _running_under_pytest() and os.environ.get("HASTA_ALLOW_REAL_INPUT") != "1":
            raise RuntimeError(
                "PynputSink refuses to send real input during tests. Use FakeSink, or set "
                "HASTA_ALLOW_REAL_INPUT=1 if you really mean it."
            )
        try:
            # Imported here, not at module level: importing pynput connects to the
            # display server, which must never happen just because sinks was imported.
            from pynput import keyboard, mouse
        except Exception as exc:  # pynput raises various errors without a display
            raise SinkError(f"Could not load pynput for real input: {exc}") from exc
        self._keyboard_mod = keyboard
        self._mouse_mod = mouse
        self._keyboard = keyboard.Controller()
        self._mouse = mouse.Controller()

    def _resolve(self, name: str) -> Any:
        """Map one of our key names to a pynput ``Key`` or ``KeyCode``."""
        key_enum = self._keyboard_mod.Key
        key_code = self._keyboard_mod.KeyCode
        if name in _SPECIAL_KEYS:
            key = getattr(key_enum, _SPECIAL_KEYS[name], None)
            if key is None:
                raise SinkError(f"The key '{name}' is not available on this platform.")
            return key
        if name in _PUNCTUATION_CHARS:
            return key_code.from_char(_PUNCTUATION_CHARS[name])
        if len(name) == 1:  # a-z, 0-9
            return key_code.from_char(name)
        raise SinkError(f"No mapping for key '{name}'.")

    def key_press(self, key: str) -> None:
        k = self._resolve(key)
        self._keyboard.press(k)
        self._keyboard.release(k)

    def key_combo(self, keys: Sequence[str]) -> None:
        resolved = [self._resolve(name) for name in keys]  # fail before pressing anything
        pressed: list[Any] = []
        try:
            for k in resolved:
                self._keyboard.press(k)
                pressed.append(k)
        finally:
            for k in reversed(pressed):
                try:
                    self._keyboard.release(k)
                except Exception:
                    log.exception("Failed to release %s", k)

    def mouse_click(self, button: str, count: int) -> None:
        btn = getattr(self._mouse_mod.Button, button, None)
        if btn is None:
            raise SinkError(f"The mouse button '{button}' is not available.")
        self._mouse.click(btn, count)

    def scroll(self, dx: int, dy: int) -> None:
        # pynput uses positive dy for "up"; the protocol uses positive dy for "down".
        self._mouse.scroll(dx, -dy)
