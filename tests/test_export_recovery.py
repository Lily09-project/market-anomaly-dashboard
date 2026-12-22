"""Failure injection uses only pytest temporary directories."""
import hashlib
import json
from pathlib import Path

import pytest

from src.export_web import _write_json


def test_failed_replace_keeps_previous_version_and_retry_succeeds(tmp_path, monkeypatch):
    target = tmp_path / "payload.json"
    previous = b'{"revision":1}\n'
    target.write_bytes(previous)

    def fail_replace(self, destination):
        assert destination == target
        assert self.parent == target.parent
        raise OSError("simulated storage failure")

    with monkeypatch.context() as patch:
        patch.setattr(Path, "replace", fail_replace)
        with pytest.raises(OSError, match="storage failure"):
            _write_json(target, {"revision": 2})
    assert target.read_bytes() == previous
    assert list(tmp_path.iterdir()) == [target]
    payload = {"revision": 2, "values": [0, None, "測試"]}
    digest = _write_json(target, payload)
    assert target.read_bytes() == '{"revision":2,"values":[0,null,"測試"]}\n'.encode()
    assert hashlib.sha256(target.read_bytes()).hexdigest() == digest
    assert json.loads(target.read_bytes()) == payload
