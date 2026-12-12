import subprocess
import sys
from types import SimpleNamespace
from typing import Any

import pytest

from hasta_daemon.sinks import FakeSink, LoggingSink, PynputSink, SinkError


def test_fake_sink_records_calls_in_order() -> None:
    sink = FakeSink()
    sink.key_combo(["ctrl", "shift", "t"])
    sink.key_press("a")
    sink.mouse_click("right", 1)
    sink.scroll(0, 3)
    assert sink.calls == [
        ("key_combo", ("ctrl", "shift", "t")),
        ("key_press", "a"),
        ("mouse_click", "right", 1),
        ("scroll", 0, 3),
    ]


def test_logging_sink_only_logs(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level("INFO")
    LoggingSink().key_combo(["ctrl", "c"])
    assert "[dry-run] key_combo ctrl+c" in caplog.text


def test_pynput_sink_refuses_to_start_under_pytest() -> None:
    with pytest.raises(RuntimeError, match="refuses to send real input"):
        PynputSink()


def test_importing_the_daemon_does_not_load_pynput() -> None:
    code = (
        "import sys, hasta_daemon.sinks, hasta_daemon.server, hasta_daemon.hotkey, "
        "hasta_daemon.__main__; assert 'pynput' not in sys.modules"
    )
    subprocess.run([sys.executable, "-c", code], check=True)  # noqa: S603


# --- PynputSink logic with pynput replaced by fakes (no OS input involved) -------------


class FakeKeyCode:
    def __init__(self, char: str) -> None:
        self.char = char

    @classmethod
    def from_char(cls, char: str) -> "FakeKeyCode":
        return cls(char)

    def __repr__(self) -> str:
        return f"<{self.char}>"


class FakeKeyboard:
    def __init__(self, fail_on: Any = None) -> None:
        self.events: list[tuple[str, Any]] = []
        self.fail_on = fail_on

    def press(self, key: Any) -> None:
        if key == self.fail_on:
            raise OSError("refused by OS")
        self.events.append(("press", key))

    def release(self, key: Any) -> None:
        self.events.append(("release", key))


class FakeMouse:
    def __init__(self) -> None:
        self.events: list[tuple[Any, ...]] = []

    def click(self, button: Any, count: int) -> None:
        self.events.append(("click", button, count))

    def scroll(self, dx: int, dy: int) -> None:
        self.events.append(("scroll", dx, dy))


def fake_pynput_sink(fail_on: Any = None) -> PynputSink:
    sink = object.__new__(PynputSink)  # skip __init__: never touch real pynput
    key = SimpleNamespace(ctrl="CTRL", shift="SHIFT", cmd="CMD", f1="F1", right="RIGHT")
    sink._keyboard_mod = SimpleNamespace(Key=key, KeyCode=FakeKeyCode)
    sink._mouse_mod = SimpleNamespace(Button=SimpleNamespace(left="LEFT", right="RIGHT_BTN"))
    sink._keyboard = FakeKeyboard(fail_on)
    sink._mouse = FakeMouse()
    return sink


def test_pynput_combo_presses_in_order_and_releases_in_reverse() -> None:
    sink = fake_pynput_sink()
    sink.key_combo(["ctrl", "shift", "right"])
    assert sink._keyboard.events == [
        ("press", "CTRL"),
        ("press", "SHIFT"),
        ("press", "RIGHT"),
        ("release", "RIGHT"),
        ("release", "SHIFT"),
        ("release", "CTRL"),
    ]


def test_pynput_combo_releases_even_when_a_press_fails() -> None:
    sink = fake_pynput_sink(fail_on="SHIFT")
    with pytest.raises(OSError, match="refused"):
        sink.key_combo(["ctrl", "shift", "right"])
    assert sink._keyboard.events == [("press", "CTRL"), ("release", "CTRL")]


def test_pynput_missing_key_is_a_clear_sink_error_before_pressing() -> None:
    sink = fake_pynput_sink()
    with pytest.raises(SinkError, match="'f24' is not available on this platform"):
        sink.key_combo(["ctrl", "f24"])
    assert sink._keyboard.events == []


def test_pynput_punctuation_letters_mouse_and_scroll() -> None:
    sink = fake_pynput_sink()
    sink.key_press("slash")
    sink.key_press("a")
    events = sink._keyboard.events
    assert [(kind, k.char) for kind, k in events] == [
        ("press", "/"),
        ("release", "/"),
        ("press", "a"),
        ("release", "a"),
    ]
    sink.mouse_click("left", 2)
    sink.scroll(1, 3)  # protocol: positive dy = down; pynput: positive dy = up
    assert sink._mouse.events == [("click", "LEFT", 2), ("scroll", 1, -3)]
