"""Repository checks that need no browser: mutation, data-quality, architecture, dependencies, documentation.

Run through ``verify.py``, which works on a disposable clone: ``mutation`` edits source files in place.
"""
from __future__ import annotations

import argparse
import ast
import hashlib
import json
import math
import re
import shutil
import subprocess  # nosec B404
import sys
from pathlib import Path

from scripts.acceptance import links

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web/public/data"
DOCS = ["README.md", "CHANGELOG.md", "SECURITY.md", "CONTRIBUTING.md", *(f"docs/{name}.md" for name in (
    "ARCHITECTURE", "METHODS", "MODEL_CARD", "DATA_CONTRACT", "TESTING", "ACCEPTANCE", "PERFORMANCE",
    "RECOVERY", "VERIFICATION_REPORT", "TECHNICAL_DEBT", "ROADMAP"))]


def run(command: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    # The commands are fixed argument lists written in this file; no shell and no outside input.
    executable = shutil.which(command[0]) or command[0]
    return subprocess.run([executable, *command[1:]], cwd=cwd, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", check=False, timeout=300)  # nosec B603


def mutation(allow_dirty: bool = False) -> tuple[dict, list[str]]:
    """Every listed fault must make its own tests fail on an assertion."""
    if not allow_dirty and run(["git", "status", "--porcelain", "--untracked-files=no"], ROOT).stdout.strip():
        raise SystemExit("mutation edits source files: run it through verify.py or on a clean checkout")
    cases = json.loads((ROOT / "scripts/mutations.json").read_text(encoding="utf-8"))

    def test(path: str) -> subprocess.CompletedProcess[str]:
        if path.endswith(".py"):
            return run([sys.executable, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider", path], ROOT)
        return run(["npx", "vitest", "run", path], ROOT / "web")

    problems, results = [], []
    for path in sorted({case["test"] for case in cases}):
        baseline = test(path)
        if baseline.returncode:
            problems.append(f"{path} fails without any mutation:\n{baseline.stdout[-1500:]}")
    if problems:
        return {"results": results}, problems
    for case in cases:
        target = ROOT / case["file"]
        original = target.read_bytes()
        text = original.decode("utf-8")
        if text.count(case["find"]) != 1:
            problems.append(f"{case['file']}: mutation site found {text.count(case['find'])} times: {case['find']}")
            continue
        try:
            target.write_bytes(text.replace(case["find"], case["replace"]).encode("utf-8"))
            outcome = test(case["test"])
        finally:
            target.write_bytes(original)
        killed = outcome.returncode != 0 and re.search(r"AssertionError|^E +assert", outcome.stdout + outcome.stderr, re.M) is not None
        results.append({**case, "killed": killed})
        if not killed:
            problems.append(f"survived: {case['file']}: {case['find']} -> {case['replace']}")
    return {"killed": sum(r["killed"] for r in results), "total": len(cases), "results": results}, problems


def data_quality() -> tuple[dict, list[str]]:
    problems: list[str] = []
    manifest = json.loads((DATA / "manifest.json").read_text(encoding="utf-8"))
    counts = {}

    def reject(token: str) -> float:
        raise ValueError(f"{token} is not valid JSON")

    def walk(value: object, where: str) -> int:
        if isinstance(value, dict):
            return sum(walk(v, f"{where}.{k}") for k, v in value.items())
        if isinstance(value, list):
            return sum(walk(v, where) for v in value)
        if isinstance(value, float) and not math.isfinite(value):
            problems.append(f"{where} is not finite")
        return 1

    for name, expected in manifest["files"].items():
        raw = (DATA / name).read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            problems.append(f"{name} does not match its manifest digest")
        counts[name] = walk(json.loads(raw, parse_constant=reject), name)
    extra = {p.name for p in DATA.glob("*.json")} - set(manifest["files"]) - {"manifest.json"}
    if extra:
        problems.append(f"files missing from the manifest: {sorted(extra)}")
    from scripts.data_rules import check
    problems += check({name: json.loads((DATA / name).read_bytes()) for name in manifest["files"]})
    return {"schema": manifest["schema_version"], "values": counts}, problems


def cycles(graph: dict[str, set[str]]) -> list[list[str]]:
    found: list[list[str]] = []
    state: dict[str, int] = {}

    def visit(node: str, path: list[str]) -> None:
        state[node] = 1
        for following in sorted(graph.get(node, ())):
            if state.get(following) == 1:
                found.append([*path[path.index(following):], following])
            elif following in graph and following not in state:
                visit(following, [*path, following])
        state[node] = 2

    for start in sorted(graph):
        if start not in state:
            visit(start, [start])
    return found


def architecture() -> tuple[dict, list[str]]:
    python: dict[str, set[str]] = {}
    long_functions = []
    for path in sorted((ROOT / "src").rglob("*.py")):
        module = ".".join(path.relative_to(ROOT).with_suffix("").parts).removesuffix(".__init__")
        tree = ast.parse(path.read_text(encoding="utf-8"))
        used = set()
        for node in tree.body:  # imports inside functions cannot deadlock at start-up
            if isinstance(node, ast.Import):
                used |= {alias.name for alias in node.names}
            elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
                used |= {node.module, *(f"{node.module}.{alias.name}" for alias in node.names)}
        python[module] = used
        long_functions += [f"{path.relative_to(ROOT).as_posix()}:{f.lineno} {f.name} ({f.end_lineno - f.lineno + 1})"
                           for f in ast.walk(tree) if isinstance(f, (ast.FunctionDef, ast.AsyncFunctionDef))
                           and f.end_lineno - f.lineno >= 100]
    python = {module: {u for u in used if u in python and u != module} for module, used in python.items()}
    web = ROOT / "web/src"
    sources = [p for p in web.rglob("*.ts*") if ".test." not in p.name]
    graph: dict[str, set[str]] = {}
    for path in sources:
        text = re.sub(r"(?ms)^import type .*?;$", "", path.read_text(encoding="utf-8"))
        graph[path.relative_to(web).as_posix()] = {
            candidate.relative_to(web).as_posix()
            for ref in re.findall(r"""^(?:import|export)\b[^;]*?from\s+["'](\.[^"']+)["']""", text, re.M)
            for candidate in ((path.parent / f"{ref}{end}").resolve() for end in ("", ".ts", ".tsx")) if candidate in sources}
    layers = [f"web/src/{name} imports {used}" for name, uses in graph.items() if name.startswith("lib/")
              for used in uses if used.startswith(("routes/", "components/"))]
    loops = cycles(python) + cycles(graph)
    return ({"python_modules": len(python), "web_modules": len(graph), "long_functions": long_functions},
            [f"import cycle: {' -> '.join(loop)}" for loop in loops] + layers)


def dependencies() -> tuple[dict, list[str]]:
    problems = []
    lock = json.loads((ROOT / "web/package-lock.json").read_text(encoding="utf-8"))
    package = json.loads((ROOT / "web/package.json").read_text(encoding="utf-8"))
    declared = {**package.get("dependencies", {}), **package.get("devDependencies", {})}
    problems += [f"npm {name} is not pinned: {version}" for name, version in declared.items() if not re.fullmatch(r"\d[\w.+-]*", version)]
    problems += [f"npm {name} has no integrity hash" for name, item in lock["packages"].items() if name and not item.get("integrity") and not item.get("link")]
    unused = [name for name in package.get("dependencies", {}) if name != "react-dom" and not any(
        re.search(rf"""["']{re.escape(name)}(/[^"']*)?["']""", p.read_text(encoding="utf-8")) for p in (ROOT / "web/src").rglob("*.ts*"))]
    problems += [f"npm {name} is declared but never imported" for name in unused]
    for path in sorted((ROOT / ".github/workflows").glob("*.yml")):
        problems += [f"{path.name}: action not pinned to a commit: {ref}" for ref in re.findall(r"uses:\s+([^\s#]+)", path.read_text(encoding="utf-8"))
                     if not ref.startswith("./") and not re.search(r"@[0-9a-f]{40}$", ref)]
    check = run([sys.executable, "-m", "pip", "check"], ROOT)
    if check.returncode:
        problems.append(check.stdout.strip())
    licenses: dict[str, int] = {}
    for name, item in lock["packages"].items():
        if name:
            licenses[str(item.get("license"))] = licenses.get(str(item.get("license")), 0) + 1
    return {"npm_packages": len(lock["packages"]) - 1, "npm_licenses": licenses}, problems


def documentation() -> tuple[dict, list[str]]:
    problems = [f"missing document: {name}" for name in DOCS if not (ROOT / name).is_file()]
    problems += [f"broken link in {source}: {ref}" for source, ref in links()]
    from verify import MODES
    testing = (ROOT / "docs/TESTING.md").read_text(encoding="utf-8")
    problems += [f"docs/TESTING.md does not describe verify mode {mode}" for mode in MODES if f"`{mode}`" not in testing]
    return {"documents": len(DOCS), "modes": len(MODES)}, problems


CHECKS = {"mutation": mutation, "data-quality": data_quality, "architecture": architecture,
          "dependencies": dependencies, "documentation": documentation}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("check", choices=CHECKS)
    name = parser.parse_args().check
    details, problems = CHECKS[name]()
    print(json.dumps({"check": name, "status": "failed" if problems else "passed", "problems": problems, **details}, ensure_ascii=False, indent=2))
    return int(bool(problems))


if __name__ == "__main__":
    raise SystemExit(main())
