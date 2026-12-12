import threading

import pytest

from hasta_daemon.killswitch import KillSwitch


def test_starts_killed_with_startup_reason() -> None:
    ks = KillSwitch()
    assert ks.snapshot() == (True, "startup")


def test_kill_and_resume_notify_listeners() -> None:
    ks = KillSwitch()
    seen: list[tuple[bool, str | None]] = []
    ks.add_listener(lambda killed, reason: seen.append((killed, reason)))
    assert ks.resume()
    assert not ks.resume()  # already running: no change, no event
    assert ks.kill("client")
    assert not ks.kill("hotkey")  # already killed: first reason kept, no event
    assert ks.snapshot() == (True, "client")
    assert seen == [(False, None), (True, "client")]


def test_hotkey_twice_does_not_resume() -> None:
    ks = KillSwitch(killed=False)
    ks.kill("hotkey")
    ks.kill("hotkey")
    assert ks.snapshot() == (True, "hotkey")


def test_unknown_reason_is_an_error() -> None:
    with pytest.raises(ValueError, match="unknown kill reason"):
        KillSwitch().kill("because")


def test_broken_listener_does_not_break_the_switch() -> None:
    ks = KillSwitch(killed=False)

    def boom(killed: bool, reason: str | None) -> None:
        raise RuntimeError("listener bug")

    ks.add_listener(boom)
    assert ks.kill("hotkey")
    assert ks.killed


def test_thread_safety() -> None:
    """Many threads flipping the switch: listener events alternate and match the state."""
    ks = KillSwitch(killed=False)
    events: list[bool] = []
    lock = threading.Lock()

    def listener(killed: bool, reason: str | None) -> None:
        with lock:
            events.append(killed)

    ks.add_listener(listener)
    start = threading.Barrier(8)

    def worker(n: int) -> None:
        start.wait()
        for _ in range(500):
            if n % 2:
                ks.kill("hotkey")
            else:
                ks.resume()

    threads = [threading.Thread(target=worker, args=(n,)) for n in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    # Every real change produced exactly one event. Because check-and-set is atomic the
    # state strictly alternated, so "on" events outnumber "off" events by exactly the
    # final state (we started off).
    killed, reason = ks.snapshot()
    assert events
    assert events.count(True) - events.count(False) == (1 if killed else 0)
    assert reason == ("hotkey" if killed else None)
