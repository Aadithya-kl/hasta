"""The WebSocket server that ties everything together (protocol.md, all sections).

Life of a connection:

1. ``_process_request`` checks the HTTP ``Host`` and ``Origin`` headers before the
   WebSocket handshake. Anything unexpected gets HTTP 403.
2. ``_handle`` waits up to 5 seconds for ``hello``, checks the version and token, and
   replies ``welcome``. A newly paired client replaces the previous one.
3. Each ``command`` is rate-limited, validated against the allow-list, refused while the
   kill switch is on, and finally run on a worker thread by the input sink.
4. When the paired client goes away the kill switch turns on (reason ``disconnect``).
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import sys
import threading
import time
from collections import deque
from collections.abc import Iterable
from http import HTTPStatus

from websockets.asyncio.server import Server, ServerConnection, serve
from websockets.datastructures import Headers
from websockets.exceptions import ConnectionClosed
from websockets.http11 import Request, Response

from . import __version__
from . import protocol as p
from .allowlist import (
    COMMAND_KINDS,
    Command,
    CommandRejected,
    KeyCombo,
    KeyPress,
    MouseClick,
    Scroll,
    validate_command,
)
from .auth import (
    DEFAULT_ALLOWED_ORIGINS,
    Clock,
    FailedAttemptLimiter,
    host_allowed,
    origin_allowed,
    tokens_match,
)
from .killswitch import KillSwitch
from .sinks import InputSink, SinkError

log = logging.getLogger(__name__)

#: Logger handed to websockets. At DEBUG level websockets logs frame contents, which
#: would include the pairing token from ``hello``, so this logger never goes below INFO,
#: even with ``--verbose``.
ws_log = logging.getLogger("hasta_daemon.websockets")
ws_log.setLevel(logging.INFO)

DEFAULT_PORT = 47615
BIND_HOST = "127.0.0.1"
HELLO_TIMEOUT = 5.0
RATE_LIMIT = 20  # commands ...
RATE_WINDOW = 1.0  # ... per this many seconds


def platform_name() -> str:
    """The ``platform`` value for ``welcome``: ``windows``, ``macos`` or ``linux``."""
    if sys.platform.startswith("win"):
        return "windows"
    if sys.platform == "darwin":
        return "macos"
    return "linux"


class RateLimiter:
    """Sliding window: allows at most ``limit`` events in any ``window`` seconds."""

    def __init__(
        self, limit: int = RATE_LIMIT, window: float = RATE_WINDOW, clock: Clock = time.monotonic
    ) -> None:
        self.limit = limit
        self.window = window
        self._clock = clock
        self._events: deque[float] = deque()

    def allow(self) -> bool:
        """Record one event and return True, or return False if it would exceed the limit."""
        now = self._clock()
        while self._events and self._events[0] <= now - self.window:
            self._events.popleft()
        if len(self._events) >= self.limit:
            return False
        self._events.append(now)
        return True


def _run_command(sink: InputSink, command: Command) -> None:
    """Dispatch one validated command to the sink. Runs on a worker thread."""
    match command:
        case KeyPress(key=key):
            sink.key_press(key)
        case KeyCombo(keys=keys):
            sink.key_combo(keys)
        case MouseClick(button=button, count=count):
            sink.mouse_click(button, count)
        case Scroll(dx=dx, dy=dy):
            sink.scroll(dx, dy)


class DaemonServer:
    """The daemon's WebSocket server.

    Args:
        token: the pairing token clients must send in ``hello``.
        sink: where validated commands go (``FakeSink`` in tests).
        killswitch: shared kill state (the hotkey thread flips it too).
        port: TCP port on 127.0.0.1; ``0`` picks a free port (useful in tests).
        allowed_origins: accepted ``Origin`` header values.
        clock: seconds-returning function used for lockout and rate limiting.
        hello_timeout: seconds a new connection has to send ``hello``.
    """

    def __init__(
        self,
        *,
        token: str,
        sink: InputSink,
        killswitch: KillSwitch,
        port: int = DEFAULT_PORT,
        allowed_origins: Iterable[str] = DEFAULT_ALLOWED_ORIGINS,
        clock: Clock = time.monotonic,
        hello_timeout: float = HELLO_TIMEOUT,
    ) -> None:
        self._token = token
        self.sink = sink
        self.killswitch = killswitch
        self.port = port
        self.allowed_origins = tuple(allowed_origins)
        self._clock = clock
        self.hello_timeout = hello_timeout
        self._limiter = FailedAttemptLimiter(clock=clock)
        self._server: Server | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        self._loop_thread: int | None = None
        self._client: ServerConnection | None = None
        self._replying_to_client = False
        self._background: set[asyncio.Task[None]] = set()

    # ----- lifecycle -------------------------------------------------------------------

    async def start(self) -> int:
        """Start listening on 127.0.0.1 and return the bound port."""
        self._loop = asyncio.get_running_loop()
        self._loop_thread = threading.get_ident()
        self.killswitch.add_listener(self._on_kill_state_changed)
        self._server = await serve(
            self._handle,
            BIND_HOST,
            self.port,
            process_request=self._process_request,
            max_size=p.MAX_MESSAGE_BYTES,
            logger=ws_log,
        )
        self.port = self._server.sockets[0].getsockname()[1]
        log.info("Listening on ws://%s:%d", BIND_HOST, self.port)
        return self.port

    async def stop(self) -> None:
        """Close every connection and stop listening."""
        self.killswitch.remove_listener(self._on_kill_state_changed)
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None
        for task in list(self._background):
            task.cancel()

    # ----- HTTP-level checks -----------------------------------------------------------

    def _process_request(self, connection: ServerConnection, request: Request) -> Response | None:
        """Reject the handshake with HTTP 403 unless Host and Origin are acceptable."""
        headers: Headers = request.headers
        hosts = headers.get_all("Host")
        if len(hosts) != 1 or not host_allowed(hosts[0], self.port):
            log.warning("Refused connection: unexpected Host header %r", hosts)
            return connection.respond(HTTPStatus.FORBIDDEN, "Forbidden: bad Host header.\n")
        origins = headers.get_all("Origin")
        if len(origins) != 1 or not origin_allowed(origins[0], self.allowed_origins):
            log.warning("Refused connection: Origin %r is not allowed", origins)
            return connection.respond(
                HTTPStatus.FORBIDDEN, "Forbidden: Origin missing or not allowed.\n"
            )
        return None

    # ----- kill state broadcast --------------------------------------------------------

    def _on_kill_state_changed(self, killed: bool, reason: str | None) -> None:
        """Kill switch listener. May run on the hotkey thread, so hop onto the loop."""
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        if threading.get_ident() == self._loop_thread:
            if self._replying_to_client:
                return  # the handler replies with status itself
            loop.call_soon(self._schedule_broadcast)
        else:
            loop.call_soon_threadsafe(self._schedule_broadcast)

    def _schedule_broadcast(self) -> None:
        task = asyncio.ensure_future(self._broadcast_status())
        self._background.add(task)
        task.add_done_callback(self._background.discard)

    async def _broadcast_status(self) -> None:
        client = self._client
        if client is not None:
            await self._send_status(client)

    async def _send_status(self, ws: ServerConnection) -> None:
        killed, reason = self.killswitch.snapshot()
        with contextlib.suppress(ConnectionClosed):
            await ws.send(p.status_msg(killed=killed, reason=reason))

    # ----- connection handler ----------------------------------------------------------

    async def _handle(self, ws: ServerConnection) -> None:
        peer = ws.remote_address
        log.info("Connection from %s", peer)
        authenticated = False
        rate = RateLimiter(clock=self._clock)
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.hello_timeout
        try:
            while True:
                if authenticated:
                    raw = await ws.recv()
                else:
                    try:
                        raw = await asyncio.wait_for(ws.recv(), max(0.0, deadline - loop.time()))
                    except TimeoutError:
                        await self._reject(
                            ws, p.UNAUTHORIZED, "No hello received in time.", p.CLOSE_UNAUTHORIZED
                        )
                        return
                if isinstance(raw, bytes):
                    await ws.close(p.CLOSE_UNSUPPORTED_DATA, "binary frames are not supported")
                    return
                try:
                    msg = p.parse_client_message(raw)
                except p.ProtocolError as exc:
                    await ws.send(p.error_msg(exc.code, exc.message, exc.msg_id))
                    continue

                if not authenticated:
                    if not isinstance(msg, p.Hello):
                        await self._reject(
                            ws, p.UNAUTHORIZED, "Send hello first.", p.CLOSE_UNAUTHORIZED
                        )
                        return
                    authenticated = await self._on_hello(ws, msg)
                    if not authenticated:
                        return
                    continue

                await self._on_message(ws, msg, rate)
        except ConnectionClosed:
            pass
        finally:
            log.info("Connection from %s closed", peer)
            if self._client is ws:
                self._client = None
                self.killswitch.kill("disconnect")

    async def _reject(self, ws: ServerConnection, code: str, message: str, close: int) -> None:
        """Send an error and close the connection with ``close``."""
        with contextlib.suppress(ConnectionClosed):
            await ws.send(p.error_msg(code, message))
            await ws.close(close, code)

    async def _on_hello(self, ws: ServerConnection, hello: p.Hello) -> bool:
        """Check a hello. Returns True when the client is now paired."""
        if self._limiter.is_locked():
            log.warning("Refused hello: locked out after too many wrong tokens")
            await self._reject(
                ws,
                p.LOCKED_OUT,
                "Too many wrong tokens. Try again in a minute.",
                p.CLOSE_LOCKED_OUT,
            )
            return False
        if hello.v != p.PROTOCOL_VERSION:
            await self._reject(
                ws,
                p.UNSUPPORTED_VERSION,
                f"This daemon speaks protocol version {p.PROTOCOL_VERSION}.",
                p.CLOSE_UNSUPPORTED_VERSION,
            )
            return False
        if not tokens_match(hello.token, self._token):
            self._limiter.record_failure()
            log.warning("Refused hello: missing or wrong token")  # never log the token
            await self._reject(
                ws, p.UNAUTHORIZED, "Missing or wrong pairing token.", p.CLOSE_UNAUTHORIZED
            )
            return False

        old = self._client
        self._client = ws  # set first so the old handler does not trigger "disconnect"
        if old is not None and old is not ws:
            log.info("A new client paired; closing the previous one")
            task = asyncio.ensure_future(old.close(p.CLOSE_REPLACED, "replaced"))
            self._background.add(task)
            task.add_done_callback(self._background.discard)

        killed, reason = self.killswitch.snapshot()
        await ws.send(
            p.welcome_msg(
                daemon=f"hasta-daemon/{__version__}",
                platform=platform_name(),
                commands=list(COMMAND_KINDS),
                killed=killed,
                reason=reason,
            )
        )
        log.info("Client paired (%s)", (hello.client or "unknown client")[:64])
        return True

    async def _on_message(
        self, ws: ServerConnection, msg: p.ClientMessage, rate: RateLimiter
    ) -> None:
        """Handle one message from a paired client."""
        if isinstance(msg, p.Hello):
            await ws.send(p.error_msg(p.BAD_MESSAGE, "Already paired on this connection."))
        elif isinstance(msg, p.Kill | p.Resume):
            self._replying_to_client = True
            try:
                if isinstance(msg, p.Kill):
                    self.killswitch.kill("client")
                else:
                    self.killswitch.resume()
            finally:
                self._replying_to_client = False
            await self._send_status(ws)
        elif isinstance(msg, p.StatusReq):
            await self._send_status(ws)
        elif isinstance(msg, p.CommandMsg):
            await ws.send(await self._on_command(msg, rate))

    async def _on_command(self, msg: p.CommandMsg, rate: RateLimiter) -> str:
        """Run one command and return the reply (``ack`` or ``error``) as JSON text."""
        if not rate.allow():
            return p.error_msg(p.RATE_LIMITED, "More than 20 commands in one second.", msg.id)
        try:
            command = validate_command(msg.command)
        except CommandRejected as exc:
            return p.error_msg(exc.code, exc.message, msg.id)
        if self.killswitch.killed:
            return p.error_msg(
                p.KILLED, "The kill switch is on; resume from Studio to continue.", msg.id
            )
        try:
            await asyncio.to_thread(_run_command, self.sink, command)
        except SinkError as exc:
            log.warning("Input failed: %s", exc)
            return p.error_msg(p.SINK_ERROR, str(exc), msg.id)
        except Exception as exc:
            log.exception("Input failed")
            return p.error_msg(p.SINK_ERROR, f"Input failed: {exc}", msg.id)
        return p.ack_msg(msg.id)
