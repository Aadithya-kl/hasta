from typing import Any

import pytest

from hasta_daemon.allowlist import (
    DENIED_COMBOS,
    KEY_NAMES,
    MODIFIERS,
    CommandRejected,
    KeyCombo,
    KeyPress,
    MouseClick,
    Scroll,
    validate_command,
)


def rejected(obj: Any) -> CommandRejected:
    with pytest.raises(CommandRejected) as info:
        validate_command(obj)
    return info.value


def test_key_names_match_protocol() -> None:
    assert len(KEY_NAMES) == 26 + 10 + 24 + 4 + 16 + 6 + 11
    for name in ("a", "z", "0", "9", "f1", "f24", "cmd", "print_screen", "grave"):
        assert name in KEY_NAMES
    assert {"ctrl", "shift", "alt", "cmd"} == MODIFIERS
    assert frozenset({"ctrl", "shift", "f12"}) in DENIED_COMBOS


@pytest.mark.parametrize(
    ("obj", "expected"),
    [
        ({"kind": "key_press", "key": "right"}, KeyPress("right")),
        ({"kind": "key_combo", "keys": ["ctrl", "c"]}, KeyCombo(("ctrl", "c"))),
        (
            {"kind": "key_combo", "keys": ["ctrl", "shift", "alt", "t"]},
            KeyCombo(("ctrl", "shift", "alt", "t")),
        ),
        ({"kind": "key_combo", "keys": ["cmd", "d"]}, KeyCombo(("cmd", "d"))),
        ({"kind": "mouse_click", "button": "left", "count": 2}, MouseClick("left", 2)),
        ({"kind": "scroll", "dx": 0, "dy": -20}, Scroll(0, -20)),
        ({"kind": "scroll", "dx": 20, "dy": 0}, Scroll(20, 0)),
    ],
)
def test_valid_commands(obj: dict[str, Any], expected: object) -> None:
    assert validate_command(obj) == expected


@pytest.mark.parametrize("kind", ["type_text", "shell", "run", "launch", "mouse_move", ""])
def test_unknown_kinds_are_not_allowed(kind: str) -> None:
    exc = rejected({"kind": kind, "text": "rm -rf /"})
    assert exc.code == "action_not_allowed"
    assert "not allowed" in exc.message


@pytest.mark.parametrize(
    "obj",
    [
        {"kind": "key_press", "key": "F5"},  # names are lower case
        {"kind": "key_press", "key": "hello"},
        {"kind": "key_press", "key": "f25"},
        {"kind": "key_combo", "keys": ["a", "b"]},  # non-modifier first
        {"kind": "key_combo", "keys": ["ctrl", "shift"]},  # last is a modifier
        {"kind": "key_combo", "keys": ["ctrl"]},  # too short
        {"kind": "key_combo", "keys": []},
        {"kind": "key_combo", "keys": ["ctrl", "shift", "alt", "cmd", "a"]},  # too long
        {"kind": "key_combo", "keys": ["ctrl", "ctrl", "a"]},  # duplicate
        {"kind": "key_combo", "keys": ["cmd", "r"]},
        {"kind": "key_combo", "keys": ["cmd", "x"]},
        {"kind": "key_combo", "keys": ["ctrl", "alt", "delete"]},
        {"kind": "key_combo", "keys": ["alt", "ctrl", "delete"]},  # order does not matter
        {"kind": "key_combo", "keys": ["ctrl", "shift", "f12"]},
        {"kind": "key_combo", "keys": ["shift", "ctrl", "f12"]},
        {"kind": "mouse_click", "button": "back", "count": 1},
        {"kind": "mouse_click", "button": "left", "count": 3},
        {"kind": "mouse_click", "button": "left", "count": 0},
        {"kind": "scroll", "dx": 0, "dy": 21},
        {"kind": "scroll", "dx": -21, "dy": 0},
        {"kind": "scroll", "dx": 0, "dy": 0},
    ],
)
def test_not_allowed(obj: dict[str, Any]) -> None:
    assert rejected(obj).code == "action_not_allowed"


@pytest.mark.parametrize(
    "obj",
    [
        "key_press",
        ["key_press"],
        None,
        {},
        {"kind": 5},
        {"kind": "key_press"},  # missing key
        {"kind": "key_press", "key": 5},
        {"kind": "key_press", "key": "a", "repeat": 100},  # unknown field
        {"kind": "key_combo", "keys": "ctrl+c"},
        {"kind": "key_combo", "keys": ["ctrl", 3]},
        {"kind": "mouse_click", "button": "left", "count": True},  # bool is not int
        {"kind": "mouse_click", "button": "left", "count": 1.0},
        {"kind": "mouse_click", "button": "left", "count": 1, "x": 10, "y": 10},
        {"kind": "scroll", "dx": True, "dy": 1},
        {"kind": "scroll", "dx": 0, "dy": "3"},
        {"kind": "scroll", "dx": 0},
    ],
)
def test_malformed_is_bad_message(obj: Any) -> None:
    assert rejected(obj).code == "bad_message"


def test_messages_are_readable_and_truncated() -> None:
    exc = rejected({"kind": "key_press", "key": "x" * 1000})
    assert len(exc.message) < 100
    assert "allow-list" in exc.message
    assert "deny-list" in rejected({"kind": "key_combo", "keys": ["cmd", "r"]}).message
