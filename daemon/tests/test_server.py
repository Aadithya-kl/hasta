"""End-to-end tests: a real DaemonServer on a free port, a real websockets client, and a
FakeSink so no real input is ever sent. Each test drives asyncio with asyncio.run()."""

from __future__ import annotations

import asyncio
import json
import threading
from typing import Any

import pytest
from _support import (
    ORIGIN,
    TOKEN,
    FakeClock,
    close_code,
    command,
    hello,
    open_client,
    pair,
    recv,
    running_server,
    send,
    wait_until,
)
from websockets.exceptions import InvalidStatus

from hasta_daemon.killswitch import KillSwitch
from hasta_daemon.sinks import FakeSink

RIGHT = {"kind": "key_press", "key": "right"}


def run(coro: Any) -> Any:
    return asyncio.run(coro)


# --- handshake: Host and Origin -------------------------------------------------------


@pytest.mark.parametrize("origin", ["http://evil.example", "http://127.0.0.1:9999", None])
def test_bad_or_missing_origin_is_rejected_with_403(origin: str | None) -> None:
    async def scenario() -> None:
        async with running_server() as server:
            with pytest.raises(InvalidStatus) as info:
                await open_client(server, origin=origin)
            assert info.value.response.status_code == 403

    run(scenario())


def test_extra_allowed_origin_is_accepted() -> None:
    async def scenario() -> None:
        async with running_server(allowed_origins=["http://localhost:3000"]) as server:
            ws = await open_client(server, origin="http://localhost:3000")
            assert (await hello(ws))["type"] == "welcome"
            await ws.close()

    run(scenario())


async def raw_handshake(port: int, host: str, origin: str = ORIGIN) -> str:
    """Send a hand-written WebSocket upgrade request and return the HTTP status line."""
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    writer.write(
        (
            "GET / HTTP/1.1\r\n"
            f"Host: {host}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n"
            "Sec-WebSocket-Version: 13\r\n"
            f"Origin: {origin}\r\n"
            "\r\n"
        ).encode()
    )
    await writer.drain()
    status = (await asyncio.wait_for(reader.readline(), 2)).decode().strip()
    writer.close()
    return status


def test_wrong_host_is_rejected_with_403() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            assert " 403 " in await raw_handshake(server.port, f"evil.example:{server.port}")
            assert " 403 " in await raw_handshake(server.port, "127.0.0.1:1")
            # Sanity check: the same request with a good Host upgrades.
            assert " 101 " in await raw_handshake(server.port, f"localhost:{server.port}")

    run(scenario())


# --- hello and the token ---------------------------------------------------------------


def test_welcome_contents_and_startup_kill() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await open_client(server)
            welcome = await hello(ws)
            assert welcome == {
                "type": "welcome",
                "v": 1,
                "daemon": "hasta-daemon/0.1.0",
                "platform": welcome["platform"],
                "commands": ["key_press", "key_combo", "mouse_click", "scroll"],
                "killed": True,
                "reason": "startup",
            }
            assert welcome["platform"] in {"windows", "macos", "linux"}
            await ws.close()

    run(scenario())


@pytest.mark.parametrize("token", [None, "", "AAAA-BBBB-CCCC-DDDD"])
def test_missing_or_wrong_token_is_unauthorized(token: str | None) -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await open_client(server)
            reply = await hello(ws, token=token)
            assert reply["type"] == "error"
            assert reply["code"] == "unauthorized"
            assert await close_code(ws) == 4401

    run(scenario())


def test_token_compare_ignores_dashes_and_case() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await open_client(server)
            assert (await hello(ws, token=TOKEN.replace("-", "").lower()))["type"] == "welcome"
            await ws.close()

    run(scenario())


@pytest.mark.parametrize(
    "msg", [{"type": "command", "id": "c-1", "command": RIGHT}, {"type": "resume"}]
)
def test_message_before_hello_is_unauthorized(msg: dict[str, Any]) -> None:
    async def scenario() -> None:
        sink = FakeSink()
        ks = KillSwitch(killed=False)
        async with running_server(sink=sink, killswitch=ks) as server:
            ws = await open_client(server)
            await send(ws, msg)
            reply = await recv(ws)
            assert reply["code"] == "unauthorized"
            assert await close_code(ws) == 4401
        assert sink.calls == []

    run(scenario())


def test_hello_timeout_closes_with_4401() -> None:
    async def scenario() -> None:
        async with running_server(hello_timeout=0.1) as server:
            ws = await open_client(server)
            assert (await recv(ws))["code"] == "unauthorized"
            assert await close_code(ws) == 4401

    run(scenario())


def test_unsupported_version() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await open_client(server)
            await send(ws, {"type": "hello", "v": 2, "token": TOKEN})
            assert (await recv(ws))["code"] == "unsupported_version"
            assert await close_code(ws) == 4400

    run(scenario())


def test_lockout_after_five_wrong_tokens() -> None:
    async def scenario() -> None:
        clock = FakeClock()
        async with running_server(clock=clock) as server:
            for _ in range(5):
                clock.advance(1)
                ws = await open_client(server)
                assert (await hello(ws, token="WRONG"))["code"] == "unauthorized"
                assert await close_code(ws) == 4401
            # Locked: even the right token is refused.
            ws = await open_client(server)
            assert (await hello(ws))["code"] == "locked_out"
            assert await close_code(ws) == 4429
            clock.advance(59)
            ws = await open_client(server)
            assert (await hello(ws))["code"] == "locked_out"
            assert await close_code(ws) == 4429
            # 60 s after the fifth failure the lock lifts.
            clock.advance(1)
            ws = await open_client(server)
            assert (await hello(ws))["type"] == "welcome"
            await ws.close()

    run(scenario())


# --- kill switch -----------------------------------------------------------------------


def test_command_while_killed_then_resume() -> None:
    async def scenario() -> None:
        sink = FakeSink()
        async with running_server(sink=sink) as server:
            ws = await pair(server)
            reply = await command(ws, RIGHT, "c-1")
            assert reply["type"] == "error"
            assert reply["id"] == "c-1"
            assert reply["code"] == "killed"
            assert sink.calls == []

            await send(ws, {"type": "resume"})
            assert await recv(ws) == {"type": "status", "killed": False, "reason": None}
            assert await command(ws, RIGHT, "c-2") == {"type": "ack", "id": "c-2"}
            assert sink.calls == [("key_press", "right")]
            await ws.close()

    run(scenario())


def test_every_command_kind_reaches_the_sink() -> None:
    async def scenario() -> None:
        sink = FakeSink()
        async with running_server(sink=sink) as server:
            ws = await pair(server, resume=True)
            cmds = [
                {"kind": "key_combo", "keys": ["ctrl", "shift", "t"]},
                {"kind": "mouse_click", "button": "middle", "count": 2},
                {"kind": "scroll", "dx": -3, "dy": 5},
            ]
            for i, cmd in enumerate(cmds):
                assert (await command(ws, cmd, f"c-{i}"))["type"] == "ack"
            assert sink.calls == [
                ("key_combo", ("ctrl", "shift", "t")),
                ("mouse_click", "middle", 2),
                ("scroll", -3, 5),
            ]
            await ws.close()

    run(scenario())


def test_client_kill_blocks_commands() -> None:
    async def scenario() -> None:
        sink = FakeSink()
        async with running_server(sink=sink) as server:
            ws = await pair(server, resume=True)
            await send(ws, {"type": "kill"})
            assert await recv(ws) == {"type": "status", "killed": True, "reason": "client"}
            assert (await command(ws, RIGHT))["code"] == "killed"
            await send(ws, {"type": "status"})
            assert await recv(ws) == {"type": "status", "killed": True, "reason": "client"}
            assert sink.calls == []
            await ws.close()

    run(scenario())


def test_hotkey_from_another_thread_blocks_and_broadcasts() -> None:
    async def scenario() -> None:
        sink = FakeSink()
        ks = KillSwitch()
        async with running_server(sink=sink, killswitch=ks) as server:
            ws = await pair(server, resume=True)

            # Simulate the pynput listener thread pressing Ctrl+Shift+F12 twice.
            def press_hotkey() -> None:
                ks.kill("hotkey")
                ks.kill("hotkey")

            thread = threading.Thread(target=press_hotkey)
            thread.start()
            thread.join()

            assert await recv(ws) == {"type": "status", "killed": True, "reason": "hotkey"}
            assert (await command(ws, RIGHT))["code"] == "killed"
            # Pressing the hotkey twice did not resume, and sent only one status.
            await send(ws, {"type": "status"})
            assert await recv(ws) == {"type": "status", "killed": True, "reason": "hotkey"}
            assert sink.calls == []
            await ws.close()

    run(scenario())


def test_disconnect_kills_and_reconnect_must_resume() -> None:
    async def scenario() -> None:
        sink = FakeSink()
        ks = KillSwitch()
        async with running_server(sink=sink, killswitch=ks) as server:
            ws = await pair(server, resume=True)
            assert not ks.killed
            await ws.close()
            await wait_until(lambda: ks.killed)
            assert ks.snapshot() == (True, "disconnect")

            ws = await open_client(server)
            welcome = await hello(ws)
            assert welcome["killed"] is True
            assert welcome["reason"] == "disconnect"
            assert (await command(ws, RIGHT))["code"] == "killed"
            await send(ws, {"type": "resume"})
            assert (await recv(ws))["killed"] is False
            assert (await command(ws, RIGHT))["type"] == "ack"
            assert sink.calls == [("key_press", "right")]
            await ws.close()

    run(scenario())


def test_unauthenticated_disconnect_does_not_kill() -> None:
    async def scenario() -> None:
        ks = KillSwitch()
        async with running_server(killswitch=ks) as server:
            ws = await pair(server, resume=True)
            stranger = await open_client(server)
            await stranger.close()
            await send(ws, {"type": "status"})
            assert (await recv(ws))["killed"] is False
            await ws.close()

    run(scenario())


# --- one client at a time --------------------------------------------------------------


def test_second_client_replaces_the_first() -> None:
    async def scenario() -> None:
        sink = FakeSink()
        ks = KillSwitch()
        async with running_server(sink=sink, killswitch=ks) as server:
            first = await pair(server, resume=True)
            second = await pair(server)
            assert await close_code(first) == 4000
            assert first.close_reason == "replaced"
            # Replacement is not a disconnect: the new client can keep working.
            assert not ks.killed
            assert (await command(second, RIGHT))["type"] == "ack"
            # Kill-state changes now go to the new client.
            threading.Thread(target=ks.kill, args=("hotkey",)).start()
            assert (await recv(second))["reason"] == "hotkey"
            await second.close()

    run(scenario())


# --- allow-list over the wire ----------------------------------------------------------


@pytest.mark.parametrize(
    ("cmd", "code"),
    [
        ({"kind": "type_text", "text": "hi"}, "action_not_allowed"),
        ({"kind": "shell", "cmd": "calc"}, "action_not_allowed"),
        ({"kind": "run", "program": "calc.exe"}, "action_not_allowed"),
        ({"kind": "launch", "app": "x"}, "action_not_allowed"),
        ({"kind": "key_press", "key": "windows"}, "action_not_allowed"),
        ({"kind": "key_combo", "keys": ["a", "ctrl"]}, "action_not_allowed"),
        ({"kind": "key_combo", "keys": ["ctrl", "shift", "alt", "cmd", "a"]}, "action_not_allowed"),
        ({"kind": "key_combo", "keys": ["ctrl"]}, "action_not_allowed"),
        ({"kind": "key_combo", "keys": ["shift", "shift", "a"]}, "action_not_allowed"),
        ({"kind": "key_combo", "keys": ["cmd", "r"]}, "action_not_allowed"),
        ({"kind": "key_combo", "keys": ["ctrl", "shift", "f12"]}, "action_not_allowed"),
        ({"kind": "scroll", "dx": 0, "dy": 50}, "action_not_allowed"),
        ({"kind": "scroll", "dx": 0, "dy": 0}, "action_not_allowed"),
        ({"kind": "mouse_click", "button": "left", "count": 3}, "action_not_allowed"),
        ({"kind": "mouse_click", "button": "left", "count": True}, "bad_message"),
        ({"kind": "scroll", "dx": False, "dy": 1}, "bad_message"),
        ({"kind": "key_press", "key": "a", "hold_ms": 5000}, "bad_message"),
        ("key_press", "bad_message"),
    ],
)
def test_commands_outside_the_allow_list_are_rejected(cmd: Any, code: str) -> None:
    async def scenario() -> None:
        sink = FakeSink()
        async with running_server(sink=sink) as server:
            ws = await pair(server, resume=True)
            reply = await command(ws, cmd, "c-7")
            assert reply["type"] == "error"
            assert reply["id"] == "c-7"
            assert reply["code"] == code
            assert reply["message"]
            # The connection stays open.
            assert (await command(ws, RIGHT, "c-8"))["type"] == "ack"
            assert sink.calls == [("key_press", "right")]
            await ws.close()

    run(scenario())


def test_unknown_type_and_fields_are_bad_message() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await pair(server)
            for msg in (
                {"type": "exec", "cmd": "calc"},
                {"type": "status", "verbose": True},
                {"type": "command", "id": "c-1", "command": RIGHT, "priority": 1},
            ):
                await send(ws, msg)
                assert (await recv(ws))["code"] == "bad_message"
            await send(ws, {"type": "status"})
            assert (await recv(ws))["type"] == "status"
            await ws.close()

    run(scenario())


# --- rate limit, size limits, framing --------------------------------------------------


def test_rate_limit_21st_command_in_one_second() -> None:
    async def scenario() -> None:
        clock = FakeClock()
        sink = FakeSink()
        async with running_server(sink=sink, clock=clock) as server:
            ws = await pair(server, resume=True)
            for i in range(20):
                assert (await command(ws, RIGHT, f"c-{i}"))["type"] == "ack"
                clock.advance(0.01)
            reply = await command(ws, RIGHT, "c-20")
            assert reply["code"] == "rate_limited"
            assert reply["id"] == "c-20"
            assert len(sink.calls) == 20
            clock.advance(1.0)  # the window has slid past the burst
            assert (await command(ws, RIGHT, "c-21"))["type"] == "ack"
            await ws.close()

    run(scenario())


def test_oversize_message_closes_with_1009() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await pair(server)
            # Exactly 4096 bytes is still fine (it is a bad message, but not too big).
            pad = "x" * (4096 - len(json.dumps({"type": "status", "pad": ""})))
            await ws.send(json.dumps({"type": "status", "pad": pad}))
            assert (await recv(ws))["code"] == "bad_message"
            await ws.send(json.dumps({"type": "status", "pad": pad + "x"}))
            assert await close_code(ws) == 1009

    run(scenario())


def test_non_json_is_bad_message_and_connection_stays_open() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await pair(server)
            for text in ("not json", "[1, 2]", "null"):
                await ws.send(text)
                assert (await recv(ws))["code"] == "bad_message"
            await send(ws, {"type": "status"})
            assert (await recv(ws))["type"] == "status"
            await ws.close()

    run(scenario())


def test_binary_frame_closes_with_1003() -> None:
    async def scenario() -> None:
        async with running_server() as server:
            ws = await pair(server)
            await ws.send(b'{"type":"status"}')
            assert await close_code(ws) == 1003

    run(scenario())


# --- sink errors -----------------------------------------------------------------------


class BrokenSink(FakeSink):
    def key_press(self, key: str) -> None:
        raise OSError("access denied by the OS")


def test_sink_failure_is_reported_as_sink_error() -> None:
    async def scenario() -> None:
        async with running_server(sink=BrokenSink()) as server:
            ws = await pair(server, resume=True)
            reply = await command(ws, RIGHT, "c-1")
            assert reply["code"] == "sink_error"
            assert reply["id"] == "c-1"
            assert "access denied" in reply["message"]
            await send(ws, {"type": "status"})
            assert (await recv(ws))["type"] == "status"
            await ws.close()

    run(scenario())


def test_sink_runs_off_the_event_loop_thread() -> None:
    threads: list[int] = []

    class ThreadSink(FakeSink):
        def key_press(self, key: str) -> None:
            threads.append(threading.get_ident())

    async def scenario() -> None:
        async with running_server(sink=ThreadSink()) as server:
            ws = await pair(server, resume=True)
            assert (await command(ws, RIGHT))["type"] == "ack"
            await ws.close()
        assert threads
        assert threads[0] != threading.get_ident()

    run(scenario())


def test_token_is_never_logged(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level("DEBUG")

    async def scenario() -> None:
        async with running_server() as server:
            ws = await pair(server)
            await ws.close()
            ws = await open_client(server)
            await hello(ws, token="WRONG-TOKEN")
            await close_code(ws)

    run(scenario())
    # Everything the daemon side logged (the test client's own logger is excluded).
    daemon_logs = "\n".join(
        r.getMessage() for r in caplog.records if not r.name.startswith("websockets.client")
    )
    assert "Refused hello" in daemon_logs
    assert TOKEN not in daemon_logs
    assert TOKEN.replace("-", "") not in daemon_logs
    assert "WRONG-TOKEN" not in daemon_logs
