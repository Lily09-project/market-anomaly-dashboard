"""Verify public snapshot reuse independently of the export manifest."""

import hashlib
import os
from pathlib import Path

from src.export_web import _write_json


def test_reuse_and_repair(tmp_path: Path) -> None:
    path = tmp_path / "snapshot.json"
    expected = b'{"n":2}\n'
    digest = hashlib.sha256(expected).hexdigest()
    assert _write_json(path, {"n": 2}) == digest
    os.utime(path, (1000000000, 1000000000))
    before = path.stat().st_mtime_ns
    assert _write_json(path, {"n": 2}) == digest
    assert path.stat().st_mtime_ns == before
    path.write_bytes(b'{"n":3}\n')
    assert _write_json(path, {"n": 2}) == digest
    assert path.read_bytes() == expected
    path.write_bytes(b"{")
    _write_json(path, {"n": 2})
    assert path.read_bytes() == expected
