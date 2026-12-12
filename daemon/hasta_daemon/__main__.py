"""Command-line entry point: ``hasta-daemon`` or ``python -m hasta_daemon``.

Starts the WebSocket server, registers the kill hotkey, prints the pairing banner
(protocol.md section 2) and runs until Ctrl+C.
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import logging
import sys
from urllib.parse import urlsplit

from . import __version__
from .auth import DEFAULT_ALLOWED_ORIGINS, generate_token, origin_allowed
from .hotkey import start_kill_hotkey
from .killswitch import KillSwitch
from .server import BIND_HOST, DEFAULT_PORT, DaemonServer
from .sinks import InputSink, LoggingSink, PynputSink, SinkError

log = logging.getLogger("hasta_daemon")

DEFAULT_STUDIO_URL = "http://127.0.0.1:5173"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="hasta-daemon",
        description=(
            "Turn allow-listed Hasta gesture actions into key presses and mouse input on "
            "this computer. Listens on 127.0.0.1 only."
        ),
    )
    parser.add_argument(
        "--port", type=int, default=DEFAULT_PORT, help=f"TCP port (default {DEFAULT_PORT})"
    )
    parser.add_argument(
        "--allow-origin",
        action="append",
        default=[],
        metavar="ORIGIN",
        help="extra allowed Origin, e.g. http://localhost:3000 (repeatable)",
    )
    parser.add_argument(
        "--studio-url",
        default=DEFAULT_STUDIO_URL,
        help=f"Studio address used in the pairing link (default {DEFAULT_STUDIO_URL})",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="log commands instead of sending real input (the hotkey still works)",
    )
    parser.add_argument(
        "--no-hotkey", action="store_true", help="do not register the Ctrl+Shift+F12 hotkey"
    )
    parser.add_argument("--verbose", action="store_true", help="show debug logging")
    parser.add_argument("--version", action="version", version=f"hasta-daemon {__version__}")
    return parser


def format_banner(port: int, token: str, studio_url: str) -> str:
    """The start-up banner, exactly as in protocol.md section 2."""
    link = f"{studio_url.rstrip('/')}/#pair={token}"
    return (
        f"Hasta daemon {__version__} — listening on ws://{BIND_HOST}:{port} "
        "(this computer only)\n"
        "\n"
        f"  Pairing token:  {token}\n"
        "\n"
        "  Pair: open Hasta Studio → Connect, and paste the token above.\n"
        "  Or open this link to pair in one step:\n"
        f"    {link}\n"
        "\n"
        "  Kill switch: Ctrl+Shift+F12 stops all actions at once (resume from Studio).\n"
        "  Press Ctrl+C here to quit.\n"
    )


def _origin_of(url: str) -> str:
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


async def _run(args: argparse.Namespace, sink: InputSink) -> None:
    killswitch = KillSwitch()  # starts killed, reason "startup"
    token = generate_token()
    allowed = (*DEFAULT_ALLOWED_ORIGINS, *args.allow_origin)
    server = DaemonServer(
        token=token, sink=sink, killswitch=killswitch, port=args.port, allowed_origins=allowed
    )
    try:
        port = await server.start()
    except OSError as exc:
        log.error("Could not listen on %s:%d: %s", BIND_HOST, args.port, exc)
        raise SystemExit(1) from exc

    listener = None if args.no_hotkey else start_kill_hotkey(killswitch)
    if args.no_hotkey:
        log.warning("Kill hotkey disabled (--no-hotkey).")
    if not origin_allowed(_origin_of(args.studio_url), allowed):
        log.warning(
            "The Studio URL %s is not an allowed origin; add --allow-origin %s",
            args.studio_url,
            _origin_of(args.studio_url),
        )

    print(format_banner(port, token, args.studio_url), flush=True)
    del token  # the server keeps its own copy; nothing below needs it
    try:
        await asyncio.Event().wait()  # run until Ctrl+C cancels us
    finally:
        if listener is not None:
            listener.stop()
        await server.stop()


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    if not args.verbose:
        logging.getLogger("hasta_daemon.websockets").setLevel(logging.WARNING)
    # The banner contains "—" and "→"; never crash on a console that cannot show them.
    with contextlib.suppress(AttributeError, ValueError):
        sys.stdout.reconfigure(errors="replace")  # type: ignore[union-attr]

    sink: InputSink
    if args.dry_run:
        sink = LoggingSink()
        log.info("Dry run: commands are logged, no real input is sent.")
    else:
        try:
            sink = PynputSink()
        except SinkError as exc:
            log.error("%s\nTry --dry-run to test without real input.", exc)
            raise SystemExit(1) from exc

    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(_run(args, sink))
    print("Hasta daemon stopped.")


if __name__ == "__main__":
    main()
