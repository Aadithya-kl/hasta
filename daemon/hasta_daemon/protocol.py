"""Parsing client messages and building server messages (protocol.md sections 3 and 4).

The server receives one JSON object per text frame. :func:`parse_client_message` turns
that text into one of five small dataclasses, or raises :class:`ProtocolError`. It only
checks the *envelope* (``type``, ``id`` and friends); the contents of a command are
checked by :mod:`hasta_daemon.allowlist`.

The ``*_msg`` helpers build the JSON strings the server sends back.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

PROTOCOL_VERSION = 1

# Error codes (protocol.md section 4).
UNAUTHORIZED = "unauthorized"
LOCKED_OUT = "locked_out"
UNSUPPORTED_VERSION = "unsupported_version"
BAD_MESSAGE = "bad_message"
ACTION_NOT_ALLOWED = "action_not_allowed"
KILLED = "killed"
RATE_LIMITED = "rate_limited"
SINK_ERROR = "sink_error"

# WebSocket close codes used by the daemon.
CLOSE_REPLACED = 4000
CLOSE_UNSUPPORTED_VERSION = 4400
CLOSE_UNAUTHORIZED = 4401
CLOSE_LOCKED_OUT = 4429
CLOSE_UNSUPPORTED_DATA = 1003  # binary frames
CLOSE_TOO_BIG = 1009  # sent by websockets itself when max_size is exceeded

MAX_MESSAGE_BYTES = 4096
ID_MAX_LENGTH = 64


class ProtocolError(Exception):
    """A message could not be understood. ``code`` is a protocol error code."""

    def __init__(self, code: str, message: str, msg_id: str | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.msg_id = msg_id


@dataclass(frozen=True)
class Hello:
    """First message of every connection. ``token`` is ``None`` when it was left out."""

    v: int
    token: str | None
    client: str | None


@dataclass(frozen=True)
class CommandMsg:
    """A request to perform one command. ``command`` is still unvalidated JSON."""

    id: str
    command: Any


@dataclass(frozen=True)
class Kill:
    """Turn the kill switch on."""


@dataclass(frozen=True)
class Resume:
    """Turn the kill switch off."""


@dataclass(frozen=True)
class StatusReq:
    """Ask for the current kill state."""


ClientMessage = Hello | CommandMsg | Kill | Resume | StatusReq

_FIELDS: dict[str, tuple[frozenset[str], frozenset[str]]] = {
    # type: (required fields, optional fields); "type" itself is implied.
    "hello": (frozenset({"v"}), frozenset({"token", "client"})),
    "command": (frozenset({"id", "command"}), frozenset()),
    "kill": (frozenset(), frozenset()),
    "resume": (frozenset(), frozenset()),
    "status": (frozenset(), frozenset()),
}


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def parse_client_message(text: str) -> ClientMessage:
    """Decode one text frame into a typed client message.

    Raises :class:`ProtocolError` with code ``bad_message`` for anything malformed.
    When a ``command`` has a usable ``id`` the error carries it so the reply can echo it.
    """
    try:
        obj = json.loads(text)
    except (ValueError, RecursionError) as exc:
        raise ProtocolError(BAD_MESSAGE, "The message is not valid JSON.") from exc
    if not isinstance(obj, dict):
        raise ProtocolError(BAD_MESSAGE, "The message must be a JSON object.")

    msg_type = obj.get("type")
    if not isinstance(msg_type, str) or msg_type not in _FIELDS:
        raise ProtocolError(BAD_MESSAGE, "Unknown or missing message 'type'.")

    msg_id = obj.get("id")
    usable_id = msg_id if isinstance(msg_id, str) and 1 <= len(msg_id) <= ID_MAX_LENGTH else None

    required, optional = _FIELDS[msg_type]
    present = set(obj) - {"type"}
    unknown = sorted(present - required - optional)
    if unknown:
        raise ProtocolError(
            BAD_MESSAGE,
            f"Unknown field(s) for '{msg_type}': {', '.join(f[:32] for f in unknown)}.",
            usable_id,
        )
    missing = sorted(required - present)
    if missing:
        raise ProtocolError(
            BAD_MESSAGE, f"Missing field(s) for '{msg_type}': {', '.join(missing)}.", usable_id
        )

    if msg_type == "hello":
        return _parse_hello(obj)
    if msg_type == "command":
        if usable_id is None:
            raise ProtocolError(BAD_MESSAGE, "'id' must be a string of 1 to 64 characters.")
        return CommandMsg(id=usable_id, command=obj["command"])
    if msg_type == "kill":
        return Kill()
    if msg_type == "resume":
        return Resume()
    return StatusReq()


def _parse_hello(obj: dict[str, Any]) -> Hello:
    v = obj["v"]
    if not _is_int(v):
        raise ProtocolError(BAD_MESSAGE, "'v' must be an integer.")
    token = obj.get("token")
    if token is not None and not isinstance(token, str):
        raise ProtocolError(BAD_MESSAGE, "'token' must be a string.")
    client = obj.get("client")
    if client is not None and not isinstance(client, str):
        raise ProtocolError(BAD_MESSAGE, "'client' must be a string.")
    return Hello(v=v, token=token, client=client)


def _dump(obj: dict[str, Any]) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def welcome_msg(
    *, daemon: str, platform: str, commands: list[str], killed: bool, reason: str | None
) -> str:
    """The reply to a successful ``hello``."""
    return _dump(
        {
            "type": "welcome",
            "v": PROTOCOL_VERSION,
            "daemon": daemon,
            "platform": platform,
            "commands": commands,
            "killed": killed,
            "reason": reason,
        }
    )


def ack_msg(msg_id: str) -> str:
    """A command ran successfully."""
    return _dump({"type": "ack", "id": msg_id})


def error_msg(code: str, message: str, msg_id: str | None = None) -> str:
    """Something went wrong. ``id`` is included only when it is known."""
    obj: dict[str, Any] = {"type": "error"}
    if msg_id is not None:
        obj["id"] = msg_id
    obj["code"] = code
    obj["message"] = message
    return _dump(obj)


def status_msg(*, killed: bool, reason: str | None) -> str:
    """The current kill state."""
    return _dump({"type": "status", "killed": killed, "reason": reason})
