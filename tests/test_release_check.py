from __future__ import annotations

from scripts.verify_release import run_checks


def test_release_checks_pass_for_public_repository_boundary() -> None:
    assert run_checks() == []


def test_env_files_are_caught_anywhere_but_the_template_is_allowed() -> None:
    from scripts.verify_release import is_env_file

    for path in [".env", ".env.local", "web/.env", "web/.env.production", "deploy/.env.staging"]:
        assert is_env_file(path), path
    for path in [".env.example", "web/.env.example", "docs/env.md", "src/environment.py", ".envrc.md"]:
        assert not is_env_file(path), path
