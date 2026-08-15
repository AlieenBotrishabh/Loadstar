"""Guards against committing credentials.

`.env.example` is a tracked file that sits one careless `git add -A` away from
holding a real password — filling it in directly, instead of copying it to
`.env` first, is an easy mistake to make and a hard one to notice. It happened
once while building this, so it is checked here rather than trusted to
discipline.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
TRACKED_ENV_TEMPLATES = [
    REPO_ROOT / "backend" / ".env.example",
    REPO_ROOT / "frontend" / ".env.example",
]

# A value is a placeholder if it is empty, or wrapped in <angle brackets>, or is
# one of the handful of non-secret defaults the templates legitimately carry.
SAFE_VALUES = {
    "",
    "cognodb",
    "neo4j",
    "development",
    "production",
    "15",
    "http://localhost:5173,http://127.0.0.1:5173",
}

SECRET_KEYS = ("PASSWORD", "SECRET", "TOKEN", "KEY", "URI")


@pytest.mark.parametrize("template", TRACKED_ENV_TEMPLATES, ids=lambda p: p.parent.name)
def test_env_templates_contain_no_real_values(template: Path):
    if not template.exists():
        pytest.skip(f"{template} does not exist")

    for number, line in enumerate(template.read_text(encoding="utf-8").splitlines(), start=1):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue

        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip()
        if not any(marker in key.upper() for marker in SECRET_KEYS):
            continue
        if value in SAFE_VALUES or ("<" in value and ">" in value):
            continue

        pytest.fail(
            f"{template.name}:{number} sets {key} to what looks like a real value.\n"
            f"Put real credentials in .env (gitignored), not in the tracked template."
        )


def test_no_bolt_credentials_anywhere_in_tracked_source():
    """A provisioned CognoDB host should never appear outside .env."""
    # A real instance id, as opposed to the documented <instance-id> placeholder.
    provisioned_host = re.compile(r"bolt\+s://(?!<)[a-z0-9][a-z0-9-]{6,}\.databases\.cognodb\.")

    offenders: list[str] = []
    for path in REPO_ROOT.rglob("*"):
        if not path.is_file():
            continue
        parts = set(path.parts)
        if parts & {".git", "node_modules", "dist", ".venv", "__pycache__", ".pytest_cache"}:
            continue
        if path.name == ".env" or path.suffix in {".png", ".jpg", ".ico", ".webp", ".mp4"}:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError, PermissionError):
            continue
        if provisioned_host.search(text):
            offenders.append(str(path.relative_to(REPO_ROOT)))

    assert not offenders, f"A provisioned CognoDB host appears in: {', '.join(offenders)}"
