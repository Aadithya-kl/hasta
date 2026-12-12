import re
from pathlib import Path

import pytest

from hasta_daemon.__main__ import build_parser, format_banner

PROTOCOL_MD = Path(__file__).resolve().parents[2] / "docs" / "protocol.md"


def test_banner_matches_protocol_md() -> None:
    if not PROTOCOL_MD.exists():
        pytest.skip("docs/protocol.md is not available (daemon used outside the monorepo)")
    text = PROTOCOL_MD.read_text(encoding="utf-8")
    match = re.search(r"Start-up banner.*?```\n(.*?)```", text, re.DOTALL)
    assert match, "banner block not found in protocol.md"
    expected = match.group(1)
    banner = format_banner(47615, "K7QF-2MXD-9PZA-HT3W", "http://127.0.0.1:5173")
    assert banner == expected


def test_cli_defaults_and_repeatable_origins() -> None:
    args = build_parser().parse_args([])
    assert args.port == 47615
    assert args.studio_url == "http://127.0.0.1:5173"
    assert not args.dry_run
    assert not args.no_hotkey
    args = build_parser().parse_args(
        ["--allow-origin", "http://a:1", "--allow-origin", "http://b:2", "--dry-run"]
    )
    assert args.allow_origin == ["http://a:1", "http://b:2"]
    assert args.dry_run
