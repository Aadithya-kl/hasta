"""Shared helpers for the server tests: a fake clock, a running server, a paired client.

Every server here uses FakeSink, so no test can press a real key.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Any

from websockets.asyncio.client import ClientConnection, connect

from hasta_daemon.killswitch import KillSwitch
from hasta_daemon.server import DaemonServer
from hasta_daemon.sinks import FakeSink

TOKEN = "K7QF-2MXD-9PZA-HT3W"
ORIGIN = "http://127.0.0.1:5173"
TIMEOUT = 2.0


class FakeClock:
    """A clock that only moves when the test says so."""

    def __init__(self, start: float = 1000.0) -> None:
        self.t = start

    def __call__(self) -> float:
        return self.t

    def advance(self, seconds: float) -> None:
        self.t += seconds


@asynccontextmanager
async def running_server(**kwargs: Any) -> AsyncIterator[DaemonServer]:
    """Start a DaemonServer on a free port with a FakeSink; stop it afterwards."""
    kwargs.setdefault("token", TOKEN)
    kwargs.setdefault("sink", FakeSink())
    kwargs.setdefault("killswitch", KillSwitch())
    server = DaemonServer(port=0, **kwargs)
    await server.start()
    try:
        yield server
    finally:
        await server.stop()


async def open_client(server: DaemonServer, origin: str | None = ORIGIN) -> ClientConnection:
    return await connect(f"ws://127.0.0.1:{server.port}", origin=origin)  # type: ignore[arg-type]


async def send(ws: ClientConnection, obj: dict[str, Any]) -> None:
    await ws.send(json.dumps(obj))


async def recv(ws: ClientConnection) -> dict[str, Any]:
    return json.loads(await asyncio.wait_for(ws.recv(), TIMEOUT))


async def hello(ws: ClientConnection, token: str | None = TOKEN) -> dict[str, Any]:
    msg: dict[str, Any] = {"type": "hello", "v": 1, "client": "tests/0"}
    if token is not None:
        msg["token"] = token
    await send(ws, msg)
    return await recv(ws)


async def pair(server: DaemonServer, *, resume: bool = False) -> ClientConnection:
    """Connect, say hello and (optionally) resume, asserting each step worked."""
    ws = await open_client(server)
    welcome = await hello(ws)
    assert welcome["type"] == "welcome", welcome
    if resume:
        await send(ws, {"type": "resume"})
        assert await recv(ws) == {"type": "status", "killed": False, "reason": None}
    return ws


async def command(ws: ClientConnection, cmd: Any, msg_id: str = "c-1") -> dict[str, Any]:
    await send(ws, {"type": "command", "id": msg_id, "command": cmd})
    return await recv(ws)


async def close_code(ws: ClientConnection) -> int | None:
    """Wait for the server to close the connection and return the close code."""
    await asyncio.wait_for(ws.wait_closed(), TIMEOUT)
    return ws.close_code


async def wait_until(predicate: Callable[[], bool]) -> None:
    """Yield to the event loop until ``predicate()`` is true (fails after TIMEOUT)."""
    async with asyncio.timeout(TIMEOUT):
        while not predicate():
            await asyncio.sleep(0.005)
