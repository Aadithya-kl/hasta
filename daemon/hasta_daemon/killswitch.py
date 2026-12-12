"""The kill switch: one on/off state that blocks every command while it is on.

It can be flipped from two places at once: the asyncio server (client ``kill``/``resume``
and disconnects) and the pynput hotkey thread. A lock keeps the state consistent, and
listeners are told about every change so the server can send a ``status`` message.

Listeners are called *on the thread that changed the state*. A listener that needs the
event loop should hop over with ``loop.call_soon_threadsafe`` (the server does this).
"""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from typing import Literal

log = logging.getLogger(__name__)

Reason = Literal["startup", "hotkey", "client", "disconnect"]
REASONS: frozenset[str] = frozenset({"startup", "hotkey", "client", "disconnect"})

#: Called with ``(killed, reason)`` after every state change.
Listener = Callable[[bool, str | None], None]


class KillSwitch:
    """Thread-safe kill state. The daemon starts killed with reason ``startup``."""

    def __init__(self, killed: bool = True, reason: str | None = "startup") -> None:
        self._lock = threading.Lock()
        self._killed = killed
        self._reason: str | None = reason if killed else None
        self._listeners: list[Listener] = []

    @property
    def killed(self) -> bool:
        with self._lock:
            return self._killed

    @property
    def reason(self) -> str | None:
        """Why the switch is on, or ``None`` when it is off."""
        with self._lock:
            return self._reason

    def snapshot(self) -> tuple[bool, str | None]:
        """Read ``(killed, reason)`` together, so they always agree."""
        with self._lock:
            return self._killed, self._reason

    def add_listener(self, listener: Listener) -> None:
        with self._lock:
            self._listeners.append(listener)

    def remove_listener(self, listener: Listener) -> None:
        with self._lock:
            if listener in self._listeners:
                self._listeners.remove(listener)

    def kill(self, reason: str) -> bool:
        """Turn the switch on. Returns True if the state changed.

        If it is already on, the first reason is kept (pressing the hotkey after a
        disconnect still reports ``disconnect``), and nothing is broadcast.
        """
        if reason not in REASONS:
            raise ValueError(f"unknown kill reason: {reason!r}")
        with self._lock:
            if self._killed:
                return False
            self._killed = True
            self._reason = reason
            listeners = list(self._listeners)
        log.warning("Kill switch ON (reason: %s). No input will be sent.", reason)
        self._notify(listeners, True, reason)
        return True

    def resume(self) -> bool:
        """Turn the switch off. Returns True if the state changed."""
        with self._lock:
            if not self._killed:
                return False
            self._killed = False
            self._reason = None
            listeners = list(self._listeners)
        log.info("Kill switch OFF (resumed by client).")
        self._notify(listeners, False, None)
        return True

    @staticmethod
    def _notify(listeners: list[Listener], killed: bool, reason: str | None) -> None:
        for listener in listeners:
            try:
                listener(killed, reason)
            except Exception:
                log.exception("Kill switch listener failed")
