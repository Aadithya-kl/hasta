"""The allow-list: the only commands the daemon will ever turn into input.

This module is the heart of the daemon's safety story. A command from the client is a
small JSON object such as ``{"kind": "key_press", "key": "right"}``. Before anything
touches the keyboard or mouse it goes through :func:`validate_command`, which either
returns a typed, checked dataclass or raises :class:`CommandRejected`.

There is deliberately no way to type free text, run a program or move the pointer.
See ``docs/protocol.md`` section 5 for the contract this file implements.
"""

from __future__ import annotations

import string
from dataclasses import dataclass
from typing import Any

#: Commands that are malformed (wrong types, unknown or missing fields).
BAD_MESSAGE = "bad_message"
#: Commands that are well-formed but ask for something that is not allowed.
ACTION_NOT_ALLOWED = "action_not_allowed"

#: The four command kinds, in the order they are advertised in ``welcome``.
COMMAND_KINDS: tuple[str, ...] = ("key_press", "key_combo", "mouse_click", "scroll")

#: Keys that may only appear before the last key of a combo.
MODIFIERS: frozenset[str] = frozenset({"ctrl", "shift", "alt", "cmd"})

_NAVIGATION = (
    "up",
    "down",
    "left",
    "right",
    "home",
    "end",
    "page_up",
    "page_down",
    "enter",
    "esc",
    "tab",
    "space",
    "backspace",
    "delete",
    "insert",
    "print_screen",
)
_MEDIA = (
    "media_play_pause",
    "media_next",
    "media_previous",
    "media_volume_up",
    "media_volume_down",
    "media_volume_mute",
)
_PUNCTUATION = (
    "minus",
    "equals",
    "comma",
    "period",
    "slash",
    "backslash",
    "semicolon",
    "quote",
    "bracket_left",
    "bracket_right",
    "grave",
)

#: Every key name a client may use (protocol.md section 5.1).
KEY_NAMES: frozenset[str] = frozenset(
    [*string.ascii_lowercase]
    + [*string.digits]
    + [f"f{n}" for n in range(1, 25)]
    + sorted(MODIFIERS)
    + list(_NAVIGATION)
    + list(_MEDIA)
    + list(_PUNCTUATION)
)

#: Combos that are refused even though every key in them is allowed (protocol.md 5.2).
#: Stored as frozensets so the order the client lists the modifiers in does not matter.
DENIED_COMBOS: frozenset[frozenset[str]] = frozenset(
    {
        frozenset({"cmd", "r"}),  # Windows Run dialog
        frozenset({"cmd", "x"}),  # Windows power-user menu
        frozenset({"ctrl", "alt", "delete"}),  # Secure attention sequence
        frozenset({"ctrl", "shift", "f12"}),  # Our own kill hotkey
    }
)

MOUSE_BUTTONS: frozenset[str] = frozenset({"left", "right", "middle"})
MOUSE_COUNTS: frozenset[int] = frozenset({1, 2})
SCROLL_LIMIT = 20
COMBO_MIN_KEYS = 2
COMBO_MAX_KEYS = 4


class CommandRejected(Exception):
    """A command failed validation.

    ``code`` is the protocol error code (``bad_message`` or ``action_not_allowed``) and
    ``message`` is a short sentence a person can read in Studio.
    """

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class KeyPress:
    """Press and release one key."""

    key: str


@dataclass(frozen=True)
class KeyCombo:
    """Press ``keys`` in order, then release them in reverse order."""

    keys: tuple[str, ...]


@dataclass(frozen=True)
class MouseClick:
    """Click ``count`` times at the current pointer position."""

    button: str
    count: int


@dataclass(frozen=True)
class Scroll:
    """Scroll by ``dx``/``dy`` steps. Positive ``dy`` is down, positive ``dx`` is right."""

    dx: int
    dy: int


Command = KeyPress | KeyCombo | MouseClick | Scroll

_FIELDS: dict[str, frozenset[str]] = {
    "key_press": frozenset({"kind", "key"}),
    "key_combo": frozenset({"kind", "keys"}),
    "mouse_click": frozenset({"kind", "button", "count"}),
    "scroll": frozenset({"kind", "dx", "dy"}),
}


def _is_int(value: Any) -> bool:
    """True for real integers. ``True``/``False`` are ints in Python but not here."""
    return isinstance(value, int) and not isinstance(value, bool)


def _check_fields(obj: dict[str, Any], kind: str) -> None:
    expected = _FIELDS[kind]
    unknown = sorted(set(obj) - expected)
    if unknown:
        raise CommandRejected(BAD_MESSAGE, f"Unknown field(s) for {kind}: {', '.join(unknown)}.")
    missing = sorted(expected - set(obj))
    if missing:
        raise CommandRejected(BAD_MESSAGE, f"Missing field(s) for {kind}: {', '.join(missing)}.")


def _check_key(key: Any) -> str:
    if not isinstance(key, str):
        raise CommandRejected(BAD_MESSAGE, "A key name must be a string.")
    if key not in KEY_NAMES:
        # Truncate so a huge string cannot bloat the reply.
        raise CommandRejected(ACTION_NOT_ALLOWED, f"Key '{key[:32]}' is not on the allow-list.")
    return key


def _validate_key_press(obj: dict[str, Any]) -> KeyPress:
    return KeyPress(key=_check_key(obj["key"]))


def _validate_key_combo(obj: dict[str, Any]) -> KeyCombo:
    keys = obj["keys"]
    if not isinstance(keys, list):
        raise CommandRejected(BAD_MESSAGE, "'keys' must be an array of key names.")
    checked = tuple(_check_key(k) for k in keys)
    if not COMBO_MIN_KEYS <= len(checked) <= COMBO_MAX_KEYS:
        raise CommandRejected(
            ACTION_NOT_ALLOWED,
            f"A combo needs {COMBO_MIN_KEYS} to {COMBO_MAX_KEYS} keys, got {len(checked)}.",
        )
    if len(set(checked)) != len(checked):
        raise CommandRejected(ACTION_NOT_ALLOWED, "A combo cannot repeat a key.")
    *modifiers, last = checked
    for key in modifiers:
        if key not in MODIFIERS:
            raise CommandRejected(
                ACTION_NOT_ALLOWED,
                f"'{key}' is not a modifier; only the last key of a combo may be a non-modifier.",
            )
    if last in MODIFIERS:
        raise CommandRejected(
            ACTION_NOT_ALLOWED, f"The last key of a combo must not be a modifier ('{last}')."
        )
    if frozenset(checked) in DENIED_COMBOS:
        raise CommandRejected(
            ACTION_NOT_ALLOWED, f"The combo {'+'.join(checked)} is on the deny-list."
        )
    return KeyCombo(keys=checked)


def _validate_mouse_click(obj: dict[str, Any]) -> MouseClick:
    button, count = obj["button"], obj["count"]
    if not isinstance(button, str):
        raise CommandRejected(BAD_MESSAGE, "'button' must be a string.")
    if not _is_int(count):
        raise CommandRejected(BAD_MESSAGE, "'count' must be an integer.")
    if button not in MOUSE_BUTTONS:
        raise CommandRejected(ACTION_NOT_ALLOWED, "'button' must be 'left', 'right' or 'middle'.")
    if count not in MOUSE_COUNTS:
        raise CommandRejected(ACTION_NOT_ALLOWED, "'count' must be 1 or 2.")
    return MouseClick(button=button, count=count)


def _validate_scroll(obj: dict[str, Any]) -> Scroll:
    dx, dy = obj["dx"], obj["dy"]
    if not (_is_int(dx) and _is_int(dy)):
        raise CommandRejected(BAD_MESSAGE, "'dx' and 'dy' must be integers.")
    for name, value in (("dx", dx), ("dy", dy)):
        if not -SCROLL_LIMIT <= value <= SCROLL_LIMIT:
            raise CommandRejected(
                ACTION_NOT_ALLOWED,
                f"'{name}' must be between -{SCROLL_LIMIT} and {SCROLL_LIMIT}.",
            )
    if dx == 0 and dy == 0:
        raise CommandRejected(ACTION_NOT_ALLOWED, "A scroll needs a non-zero 'dx' or 'dy'.")
    return Scroll(dx=dx, dy=dy)


_VALIDATORS = {
    "key_press": _validate_key_press,
    "key_combo": _validate_key_combo,
    "mouse_click": _validate_mouse_click,
    "scroll": _validate_scroll,
}


def validate_command(obj: Any) -> Command:
    """Check a decoded ``command`` object and return it as a typed dataclass.

    Raises :class:`CommandRejected` with ``bad_message`` for malformed input and
    ``action_not_allowed`` for anything outside the allow-list.
    """
    if not isinstance(obj, dict):
        raise CommandRejected(BAD_MESSAGE, "'command' must be a JSON object.")
    kind = obj.get("kind")
    if kind is None:
        raise CommandRejected(BAD_MESSAGE, "The command has no 'kind'.")
    if not isinstance(kind, str):
        raise CommandRejected(BAD_MESSAGE, "'kind' must be a string.")
    validator = _VALIDATORS.get(kind)
    if validator is None:
        raise CommandRejected(
            ACTION_NOT_ALLOWED,
            f"Command kind '{kind[:32]}' is not allowed. Allowed kinds: "
            f"{', '.join(COMMAND_KINDS)}.",
        )
    _check_fields(obj, kind)
    return validator(obj)
