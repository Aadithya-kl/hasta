"""Pairing token, failed-attempt lockout, and Host/Origin checks (protocol.md 1 and 2).

Everything here is a pure function or a small class with an injectable clock, so it can
be tested without a network or real time passing.
"""

from __future__ import annotations

import hmac
import secrets
import time
from collections import deque
from collections.abc import Callable, Iterable

#: No 0/O/1/I/L, so the token survives being read aloud or copied by hand.
TOKEN_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # noqa: S105 (an alphabet, not a secret)
TOKEN_LENGTH = 16
TOKEN_GROUP = 4

DEFAULT_ALLOWED_ORIGINS: tuple[str, ...] = (
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "http://127.0.0.1:4173",
    "http://localhost:4173",
)

Clock = Callable[[], float]


def generate_token() -> str:
    """Return a fresh random token formatted like ``K7QF-2MXD-9PZA-HT3W``."""
    raw = "".join(secrets.choice(TOKEN_ALPHABET) for _ in range(TOKEN_LENGTH))
    return "-".join(raw[i : i + TOKEN_GROUP] for i in range(0, TOKEN_LENGTH, TOKEN_GROUP))


def normalize_token(token: str) -> str:
    """Drop dashes and surrounding whitespace and upper-case, so ``k7qf2mxd...`` matches."""
    return token.strip().replace("-", "").upper()


def tokens_match(given: str | None, expected: str) -> bool:
    """Compare a client-supplied token with ours in constant time."""
    if given is None:
        return False
    a = normalize_token(given).encode("utf-8")
    b = normalize_token(expected).encode("utf-8")
    return hmac.compare_digest(a, b)


class FailedAttemptLimiter:
    """Locks out ``hello`` after too many wrong tokens.

    After ``max_failures`` failures within ``window`` seconds, :meth:`is_locked` is true
    for ``lockout`` seconds. Pass ``clock`` (a function returning seconds) in tests.
    """

    def __init__(
        self,
        max_failures: int = 5,
        window: float = 60.0,
        lockout: float = 60.0,
        clock: Clock = time.monotonic,
    ) -> None:
        self.max_failures = max_failures
        self.window = window
        self.lockout = lockout
        self._clock = clock
        self._failures: deque[float] = deque()
        self._locked_until = float("-inf")

    def _now(self, now: float | None) -> float:
        return self._clock() if now is None else now

    def is_locked(self, now: float | None = None) -> bool:
        """True while ``hello`` must be refused with ``locked_out``."""
        return self._now(now) < self._locked_until

    def record_failure(self, now: float | None = None) -> None:
        """Remember one wrong token; may start a lockout."""
        t = self._now(now)
        self._failures.append(t)
        while self._failures and self._failures[0] <= t - self.window:
            self._failures.popleft()
        if len(self._failures) >= self.max_failures:
            self._locked_until = t + self.lockout
            self._failures.clear()


def host_allowed(host: str | None, port: int) -> bool:
    """True if the ``Host`` header names this computer on our port.

    Rejecting other names defends against DNS rebinding: a web page on ``evil.example``
    that resolves to 127.0.0.1 would still send ``Host: evil.example``.
    """
    if not host:
        return False
    return host.strip().lower() in {f"127.0.0.1:{port}", f"localhost:{port}"}


def origin_allowed(origin: str | None, allowed: Iterable[str]) -> bool:
    """True if the ``Origin`` header is present and exactly on the allow-list."""
    if not origin:
        return False
    return origin.strip().rstrip("/").lower() in {o.rstrip("/").lower() for o in allowed}
