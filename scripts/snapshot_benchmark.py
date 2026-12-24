"""Measure byte-identical public exports in a temporary directory."""

import hashlib
import json
import statistics
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter_ns

from src.export_web import _write_json


def benchmark():
    body = {"n": 1, "values": [1, 2.5, None] * 500}
    raw = (json.dumps(body, sort_keys=True, separators=(",", ":")) + "\n").encode()
    sha = hashlib.sha256(raw).hexdigest()
    times = []
    rewrites = 0
    with TemporaryDirectory() as folder:
        path = Path(folder) / "snapshot.json"
        _write_json(path, body)
        for _ in range(101):
            old = path.stat().st_ino
            start = perf_counter_ns()
            digest = _write_json(path, body)
            times.append((perf_counter_ns() - start) / 1e6)
            if digest != sha or path.read_bytes() != raw:
                raise ValueError("Snapshot content mismatch")
            rewrites += old != path.stat().st_ino
    return {
        "p50_ms": round(statistics.median(times), 3),
        "p95_ms": round(sorted(times)[95], 3),
        "rewrites": rewrites,
    }


if __name__ == "__main__":
    print(json.dumps(benchmark()))
