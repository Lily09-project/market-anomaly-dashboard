"""Run checks on a clean snapshot of HEAD and retain each command's output."""
import argparse
import html
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = 4272
CPBL = False


SITE = ("benchmark", "stress", "accessibility", "visual", "compatibility")
CHECKS = ("mutation", "data-quality", "architecture", "dependencies", "documentation")
MODES = ("workflows", "quick", "full", "correctness", "security", "performance", "recovery", "ui", "engines",
         "offline", "rollback", "release", *SITE, *CHECKS)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=MODES, default="quick", nargs="?")
    parser.add_argument("--seconds", type=int, choices=[0, 1800, 7200], default=0)
    parser.add_argument("--previous", type=Path, help="earlier dist to compare with (rollback, benchmark, visual)")
    parser.add_argument("--candidate", type=Path)
    args = parser.parse_args()
    if args.mode == "rollback" and not (args.previous and args.candidate):
        parser.error("rollback requires --previous and --candidate dist directories")
    if args.seconds and args.mode not in ("full", "performance", "release", "stress"):
        parser.error("--seconds requires performance, stress, full or release")
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    out = ROOT / "reports" / "verification" / f"{stamp}-{sha[:8]}"
    out.mkdir(parents=True)
    print(f"驗證已提交版本 {sha}，報告目錄 {out}", flush=True)
    results = []
    environment = dict(os.environ, CI="1", PYTHONUTF8="1", E2E_PORT=str(PORT))
    python = sys.executable
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm") or "npm"

    def run(name, cmd, cwd, timeout=1800):
        start = time.monotonic()
        with (out / f"{name}.log").open("wb") as log:
            try:
                code = subprocess.run(cmd, cwd=cwd, stdout=log, stderr=subprocess.STDOUT,
                                      env=environment, timeout=timeout, check=False).returncode
            except (OSError, subprocess.TimeoutExpired) as error:
                log.write(str(error).encode())
                code = -1
        results.append(dict(name=name, command=cmd, exit=code, seconds=round(time.monotonic()-start, 3)))
        status = "失敗" if code else "通過"
        print(name, status, flush=True)
        report = dict(status="failed" if any(item["exit"] for item in results) else "incomplete", commit=sha, mode=args.mode, os=platform.platform(), python=sys.version,
                      duration_requested=args.seconds, results=results)
        (out / "summary.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
        rows = [f"# 驗證紀錄 · {args.mode}", "", f"提交：{sha}", "",
                "|項目|狀態|秒數|原始紀錄|", "|---|---|---:|---|"]
        for item in results:
            label = "失敗" if item["exit"] else "通過"
            key = item["name"]
            rows.append(f"|{key}|{label}|{item['seconds']}|[{key}.log]({key}.log)|")
        rows.extend(["", "僅列出本次實際執行的步驟。正式資料、雲端檢查與部署須另核對 GitHub Actions。"])
        markdown = "\n".join(rows) + "\n"
        (out / "驗證紀錄.md").write_text(markdown, encoding="utf-8")
        (out / "index.html").write_text('<!doctype html><meta charset="utf-8"><title>驗證紀錄</title>'
                                        '<pre>' + html.escape(markdown) + '</pre>', encoding="utf-8")
        return code == 0

    with tempfile.TemporaryDirectory(prefix="quality-") as folder:
        repo = Path(folder) / "source"
        if not run("checkout", ["git", "clone", "--quiet", "--no-hardlinks", "--no-checkout",
                                str(ROOT), str(repo)], ROOT):
            return 1
        if not run("revision", ["git", "checkout", "--quiet", "--detach", sha], repo):
            return 1
        web = repo / "web"
        mode = args.mode
        complete = mode in ("full", "release")
        if mode == "workflows":
            run("snapshot", [python, "-m", "pytest", "tests/test_snapshot_reuse.py", "tests/test_export_recovery.py"], repo)
        if complete or mode in ("quick", "correctness", "recovery"):
            opts = ["tests/test_export_recovery.py", "tests/test_reference_cases.py"]
            if complete or mode == "correctness":
                opts = ["--cov=src.analytics", "--cov=src.export_web", "--cov-fail-under=90"]
            if CPBL and os.name == "nt" and (complete or mode == "correctness"):
                if not run("venv", [python, "-m", "venv", ".venv"], repo):
                    return 1
                if not run("locked", [str(repo / ".venv/Scripts/python.exe"), "-m", "pip", "install",
                                      "-r", "requirements.lock.txt"], repo):
                    return 1
            run("pytest", [python, "-W", "error", "-m", "pytest", "-q", "--basetemp",
                           str(Path(folder) / "pytest"), *opts], repo)
        if complete or mode == "offline":
            run("acceptance", [python, "-m", "scripts.acceptance"], repo)
        if complete or mode in ("performance", "offline"):
            run("snapshot-benchmark", [python, "-m", "scripts.snapshot_benchmark"], repo)
            run("export-load", [python, "-m", "scripts.export_probe", "--seconds",
                                str(args.seconds)], repo, args.seconds + 300)
        if complete or mode == "security":
            run("dependencies", [python, "-m", "pip", "check"], repo)
            run("bandit", [python, "-m", "bandit", "-q", "-r", "src", "run_all.py", "-ll"], repo)
            run("python-audit", [python, "-m", "pip_audit", "--local", "--strict"], repo)
            run("web-audit", [npm, "audit", "--audit-level=high"], web)
        if mode == "rollback":
            run("rollback", ["node", "web/scripts/rollback.mjs", str(args.previous.resolve()),
                             str(args.candidate.resolve()), str(out)], ROOT)
        if mode in CHECKS and mode not in ("mutation", "data-quality"):
            run(mode, [python, "-m", "scripts.quality_checks", mode], repo)
        elif mode not in ("security", "performance", "offline", "rollback"):
            if not run("npm-ci", [npm, "ci", "--no-audit", "--no-fund"], web):
                return 1
            if mode == "mutation":
                run(mode, [python, "-m", "scripts.quality_checks", mode], repo)
            elif mode == "data-quality" or mode in SITE:
                if not run("data", [python, *(["-m", "src.export_web"] if CPBL else ["run_all.py", "--mode", "sample"])], repo):
                    return 1
                if mode == "data-quality":
                    run(mode, [python, "-m", "scripts.quality_checks", mode], repo)
                elif run("build", [npm, "run", "build"], web):
                    previous = ["--previous", str(args.previous.resolve())] if args.previous else []
                    run(mode, ["node", "scripts/site-check.mjs", mode, "--out", str(out), "--seconds", str(args.seconds), *previous],
                        web, args.seconds + 1800)
            elif complete or mode in ("correctness", "ui", "engines", "workflows"):
                export = ["-m", "src.export_web"] if CPBL else ["run_all.py", "--mode", "sample"]
                if not run("data", [python, *export], repo):
                    return 1
                for task in ("typecheck", "lint", "coverage", "build", "size"):
                    if not run(task, [npm, "run", task], web) and task == "build":
                        return 1
                extra = [] if CPBL else ["--", "--grep-invert", "正式公開"]
                if mode == "workflows":
                    extra = ["--", "shortlist.spec.ts", "feature-workflow.spec.ts"]
                if mode == "engines":
                    extra = ["--", "--config", "playwright.engines.config.ts"]
                run("browser", [npm, "run", "e2e", *extra], web)
                for name in ("test-results", "playwright-report"):
                    if (web / name).is_dir():
                        shutil.copytree(web / name, out / name)
            else:
                run("transfer", [npm, "test", "--", "transfer.test.ts", "data-boundaries.test.ts"], web)
        if CPBL and complete:
            runtime = ROOT / "decision-lab/.venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
            run("decision-lab", [str(runtime), "scripts/run_ci.py", "--require-no-raw"], repo / "decision-lab")
    failed = any(item["exit"] for item in results)
    if not failed:
        summary = out / "summary.json"
        report = json.loads(summary.read_text(encoding="utf-8"))
        report["status"] = "passed"
        summary.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
