"""Offline export and rollback probes. Never write to a site's published directory."""
import argparse
import hashlib
import json
import math
import statistics
import tempfile
import time
import tracemalloc
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from src.export_web import _write_json


def probe(root, job):
    target = root / f"job-{job}.json"
    payload = {"id": job, "label": "測試", "samples": [None, 0, 1.25] * 500}
    start = time.perf_counter()
    digest = _write_json(target, payload)
    elapsed = (time.perf_counter() - start) * 1000
    data = target.read_bytes()
    if json.loads(data) != payload or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Export differs from the submitted data")
    return elapsed, len(data)


def run(workers, seconds):
    with tempfile.TemporaryDirectory() as folder, ThreadPoolExecutor(workers) as pool:
        root = Path(folder)
        probe(root, 0)
        tracemalloc.start()
        start = time.perf_counter()
        samples = []
        count = 0
        while True:
            # Separate destinations avoid depending on the OS's shared-writer semantics.
            for elapsed, size in pool.map(lambda job: probe(root, job), range(32)):
                samples.append(elapsed)
                count += 1
            if time.perf_counter() - start >= seconds:
                break
            if len(samples) > 4096:
                samples = samples[-4096:]
            time.sleep(0.1)
        duration = time.perf_counter() - start
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        samples.sort()
        return dict(workers=workers, writes=count, last_payload_bytes=size,
                    elapsed_s=round(duration, 3), peak_python_bytes=peak,
                    sample_count=len(samples), p50_ms=round(statistics.median(samples), 3),
                    p95_ms=round(samples[math.ceil(len(samples)*0.95)-1], 3))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--seconds", type=int, choices=(0, 1800, 7200), default=0)
    args = parser.parse_args()
    print(json.dumps([run(1, 0), run(5, 0), run(10, args.seconds)], indent=2))
