import re

from hasta_daemon.auth import (
    TOKEN_ALPHABET,
    FailedAttemptLimiter,
    generate_token,
    host_allowed,
    normalize_token,
    origin_allowed,
    tokens_match,
)


def test_token_format() -> None:
    tokens = {generate_token() for _ in range(50)}
    assert len(tokens) == 50
    pattern = re.compile(rf"^[{TOKEN_ALPHABET}]{{4}}(-[{TOKEN_ALPHABET}]{{4}}){{3}}$")
    for token in tokens:
        assert pattern.match(token), token
        assert not set("0O1IL") & set(token)


def test_token_compare_ignores_dashes_and_case() -> None:
    expected = "K7QF-2MXD-9PZA-HT3W"
    assert normalize_token(" k7qf-2mxd-9pza-ht3w ") == "K7QF2MXD9PZAHT3W"
    assert tokens_match("k7qf2mxd9pzaht3w", expected)
    assert tokens_match("K7QF-2MXD-9PZA-HT3W", expected)
    assert not tokens_match("K7QF-2MXD-9PZA-HT3X", expected)
    assert not tokens_match("", expected)
    assert not tokens_match(None, expected)
    assert not tokens_match("K7QF-2MXD-9PZA-HT3Wé", expected)  # non-ASCII is fine, just wrong


def test_limiter_locks_after_five_failures_in_window() -> None:
    limiter = FailedAttemptLimiter()
    for i in range(4):
        limiter.record_failure(now=100.0 + i)
        assert not limiter.is_locked(now=100.0 + i)
    limiter.record_failure(now=110.0)
    assert limiter.is_locked(now=110.0)
    assert limiter.is_locked(now=169.9)
    assert not limiter.is_locked(now=170.0)


def test_limiter_forgets_old_failures() -> None:
    limiter = FailedAttemptLimiter()
    for i in range(4):
        limiter.record_failure(now=float(i))
    limiter.record_failure(now=61.0)  # the first failures are older than 60 s
    assert not limiter.is_locked(now=61.0)


def test_limiter_uses_injected_clock() -> None:
    t = [0.0]
    limiter = FailedAttemptLimiter(clock=lambda: t[0])
    for _ in range(5):
        limiter.record_failure()
    assert limiter.is_locked()
    t[0] = 60.0
    assert not limiter.is_locked()


def test_host_allowed() -> None:
    assert host_allowed("127.0.0.1:47615", 47615)
    assert host_allowed("localhost:47615", 47615)
    assert host_allowed("LOCALHOST:47615", 47615)
    assert not host_allowed("127.0.0.1:47616", 47615)
    assert not host_allowed("127.0.0.1", 47615)
    assert not host_allowed("evil.example:47615", 47615)
    assert not host_allowed("localhost.evil.example:47615", 47615)
    assert not host_allowed("", 47615)
    assert not host_allowed(None, 47615)


def test_origin_allowed() -> None:
    allowed = ["http://127.0.0.1:5173", "http://localhost:5173"]
    assert origin_allowed("http://127.0.0.1:5173", allowed)
    assert origin_allowed("http://localhost:5173", allowed)
    assert not origin_allowed("http://localhost:5174", allowed)
    assert not origin_allowed("https://evil.example", allowed)
    assert not origin_allowed("null", allowed)
    assert not origin_allowed("", allowed)
    assert not origin_allowed(None, allowed)
