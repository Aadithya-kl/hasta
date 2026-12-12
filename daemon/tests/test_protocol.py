import json

import pytest

from hasta_daemon import protocol as p


def test_parse_each_message_type() -> None:
    hello = p.parse_client_message('{"type":"hello","v":1,"token":"abc","client":"x"}')
    assert hello == p.Hello(v=1, token="abc", client="x")
    assert p.parse_client_message('{"type":"hello","v":1}') == p.Hello(1, None, None)
    cmd = p.parse_client_message('{"type":"command","id":"c-1","command":{"kind":"x"}}')
    assert cmd == p.CommandMsg(id="c-1", command={"kind": "x"})
    assert p.parse_client_message('{"type":"kill"}') == p.Kill()
    assert p.parse_client_message('{"type":"resume"}') == p.Resume()
    assert p.parse_client_message('{"type":"status"}') == p.StatusReq()


@pytest.mark.parametrize(
    "text",
    [
        "not json",
        "[1,2]",
        '"hello"',
        "{}",
        '{"type":"exec"}',
        '{"type":5}',
        '{"type":"kill","now":true}',
        '{"type":"hello","v":"1"}',
        '{"type":"hello","v":true}',
        '{"type":"hello"}',
        '{"type":"hello","v":1,"token":123}',
        '{"type":"command","id":"","command":{}}',
        '{"type":"command","id":42,"command":{}}',
        '{"type":"command","command":{}}',
        '{"type":"command","id":"' + "x" * 65 + '","command":{}}',
    ],
)
def test_bad_messages(text: str) -> None:
    with pytest.raises(p.ProtocolError) as info:
        p.parse_client_message(text)
    assert info.value.code == "bad_message"


def test_bad_message_keeps_a_usable_id() -> None:
    with pytest.raises(p.ProtocolError) as info:
        p.parse_client_message('{"type":"command","id":"c-9","command":{},"extra":1}')
    assert info.value.msg_id == "c-9"


def test_builders() -> None:
    assert json.loads(p.ack_msg("c-1")) == {"type": "ack", "id": "c-1"}
    assert json.loads(p.error_msg("killed", "no")) == {
        "type": "error",
        "code": "killed",
        "message": "no",
    }
    assert json.loads(p.status_msg(killed=True, reason="hotkey")) == {
        "type": "status",
        "killed": True,
        "reason": "hotkey",
    }
