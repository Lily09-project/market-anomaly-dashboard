"""Offline acceptance. Deliberate mutations only touch disposable copies."""
import ast
import hashlib
import importlib.metadata
import json
import os
import re
import shutil
import multiprocessing
from contextlib import redirect_stdout, redirect_stderr
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
MUTATIONS = ['backtest', 'held = positions[:-1]', 'held = positions[1:]', 'held * asset - trades * cost', 'held * asset + trades * cost']


def run_case(folder):
    # Start a clean interpreter for each mutation, with no command parsing.
    os.chdir(folder)
    sys.path.insert(0, str(folder))
    import pytest
    with open("case.log", "w", encoding="utf8") as log, redirect_stdout(log), redirect_stderr(log):
        status = pytest.main(["-q", "--color=no", "test_independent_oracle.py"])
    raise SystemExit(int(status))


def oracle():
    name, *changes = MUTATIONS
    results = []
    with tempfile.TemporaryDirectory() as temp:
        for i, change in enumerate([None, changes[:2], changes[2:]]):
            folder = Path(temp) / str(i)
            shutil.copytree(ROOT / "src", folder / "src", ignore=shutil.ignore_patterns("__pycache__"))
            target = folder / f"src/analytics/{name}.py"
            if change:
                code = target.read_text(encoding="utf8")
                if code.count(change[0]) != 1:
                    raise ValueError(f"Mutation site changed: {change[0]}")
                target.write_text(code.replace(*change), encoding="utf8")
            shutil.copy(ROOT / "tests/test_independent_oracle.py", folder)
            worker = multiprocessing.get_context("spawn").Process(target=run_case, args=(folder,))
            worker.start()
            worker.join(120)
            if worker.is_alive():
                worker.terminate()
                worker.join()
                raise TimeoutError("Mutation exceeded 120 s")
            output = (folder / "case.log").read_text(encoding="utf8")
            exit_code = worker.exitcode
            if (not change and exit_code) or (change and
                    (exit_code != 1 or not re.search(r"(?m)^E +(?:AssertionError: )?assert ", output))):
                raise RuntimeError(output)
            results.append({"change": change, "exit": exit_code, "output": output})
    return results


def links():
    broken = []
    for md in [*ROOT.glob("*.md"), *(ROOT / "docs").rglob("*.md")]:
        content = re.sub(r"(?ms)^~{3}.*?^~{3}|^```.*?^```", "", md.read_text(encoding="utf8"))
        for ref in re.findall(r"\]\(([^)\s]+)\)", content):
            path = unquote(ref.split("#")[0].split("?")[0].strip("<>"))
            if not path or re.match(r"^[a-z]+:|^/", path, re.I):
                continue
            target = (md.parent / path).resolve()
            if not target.is_relative_to(ROOT) or not target.exists():
                broken.append([md.relative_to(ROOT).as_posix(), ref])
    return broken


def main():
    start = time.monotonic()
    report = {"seed": 20261222, "python": sys.version, "mutations": oracle(), "missing": links()}
    lock = json.loads((ROOT / "web/package-lock.json").read_text(encoding="utf8"))
    report["npm"] = {k: [v.get("version"), v.get("license")] for k, v in lock["packages"].items() if k}
    report["installed_python"] = {d.name: [d.version, d.metadata.get("License-Expression") or
                                  d.metadata.get("License", "")[:100]] for d in importlib.metadata.distributions()}
    report["files"] = {}
    report["action_refs"] = sorted(set(
        ref for path in (ROOT / ".github/workflows").glob("*.yml")
        for ref in re.findall(r"uses:\s+([^\s#]+)", path.read_text(encoding="utf8"))
        if not ref.startswith("./")
    ))
    report["unpinned"] = [ref for ref in report["action_refs"] if not re.search(r"@[0-9a-f]{40}$", ref)]
    for base, glob in (("src", "*.py"), ("web/src", "*.ts*"), ("tests", "*.py"), ("web/e2e", "*.ts")):
        for p in sorted((ROOT / base).rglob(glob)):
            s = p.read_text(encoding="utf8")
            info = {"lines": len(s.splitlines()), "sha256": hashlib.sha256(p.read_bytes()).hexdigest(),
                    "test_exceptions": len(re.findall(r"skipif|pytest.skip|test.skip|pragma: no cover", s))}
            if p.suffix == ".py":
                tree = ast.parse(s)
                info["long_functions"] = [f.name for f in ast.walk(tree)
                                          if isinstance(f, (ast.FunctionDef, ast.AsyncFunctionDef))
                                          and f.end_lineno - f.lineno >= 100]
            report["files"][p.relative_to(ROOT).as_posix()] = info
    report["seconds"] = time.monotonic() - start
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if report["unpinned"]:
        raise SystemExit("Unpinned actions: " + str(report["unpinned"]))
    if report["missing"]:
        raise SystemExit("Broken relative links: " + str(report["missing"]))


if __name__ == "__main__":
    main()
