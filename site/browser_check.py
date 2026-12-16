#!/usr/bin/env python3
"""Run the local offline browser QA suite through Node Playwright.

The actual checks live in ``site/browser_check.mjs``. Python is only the
launcher: it resolves Node and the Playwright package, sets NODE_PATH, and
propagates the child exit code. No third-party Python packages are required.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

DEFAULT_URL = "http://127.0.0.1:4173"
FALLBACK_NODE_MODULES = "/home/rahman/.cache/baton-pr125-cta/node_modules"
SITE_DIR = Path(__file__).resolve().parent
ROOT_DIR = SITE_DIR.parent
NODE_SCRIPT = SITE_DIR / "browser_check.mjs"


def _url_from_args() -> str:
    args = sys.argv[1:]
    for i, arg in enumerate(args):
        if arg == "--url" and i + 1 < len(args):
            return args[i + 1]
        if arg.startswith("--url="):
            return arg.split("=", 1)[1]
    positional = [a for a in args if not a.startswith("-")]
    if positional:
        return positional[0]
    value = os.environ.get("PREVIEW_URL", "").strip()
    return value or DEFAULT_URL


def _playwright_root(candidate: str) -> Path | None:
    """Return a directory suitable for NODE_PATH, or None if not usable."""
    if not candidate:
        return None
    base = Path(candidate).expanduser()
    try:
        base = base.resolve()
    except OSError:
        return None
    if not base.exists():
        return None

    # PLAYWRIGHT_NODE_PATH may point at node_modules, the package itself, or
    # the parent of node_modules.
    for root in (base, base.parent, base / "node_modules"):
        pkg = root / "playwright" / "package.json"
        if pkg.is_file():
            return root
    pkg = base / "package.json"
    if pkg.is_file():
        try:
            import json

            data = json.loads(pkg.read_text(encoding="utf8"))
            if str(data.get("name", "")).startswith("playwright"):
                return base.parent
        except Exception:
            pass
    return None


def _resolve_playwright() -> tuple[Path, list[str]]:
    candidates: list[str] = []
    for env_name in ("PLAYWRIGHT_NODE_PATH", "NODE_PATH"):
        value = os.environ.get(env_name, "")
        if value:
            candidates.extend(p for p in value.split(os.pathsep) if p)
    candidates.extend(
        [
            str(SITE_DIR / "node_modules"),
            str(ROOT_DIR / "node_modules"),
            FALLBACK_NODE_MODULES,
        ]
    )

    seen: set[str] = set()
    checked: list[str] = []
    for candidate in candidates:
        root = _playwright_root(candidate)
        checked.append(candidate)
        if root is not None and str(root) not in seen:
            seen.add(str(root))
            return root, checked
    return None, checked  # type: ignore[return-value]


def _resolve_node() -> str | None:
    node = os.environ.get("NODE", "").strip() or "node"
    return shutil.which(node)


def main() -> int:
    url = _url_from_args()
    node = _resolve_node()
    if not node:
        print(
            "[browser_check] Node.js was not found in PATH. Install Node or set NODE.",
            file=sys.stderr,
        )
        return 2
    if not NODE_SCRIPT.is_file():
        print(f"[browser_check] Missing browser script: {NODE_SCRIPT}", file=sys.stderr)
        return 2
    root, checked = _resolve_playwright()
    if root is None:
        print(
            "[browser_check] Playwright module not found. Set PLAYWRIGHT_NODE_PATH "
            "or NODE_PATH to a node_modules directory containing playwright. "
            f"Checked: {', '.join(checked)}",
            file=sys.stderr,
        )
        return 2

    env = os.environ.copy()
    existing_node_path = env.get("NODE_PATH", "")
    parts = [str(root)]
    if existing_node_path:
        parts.extend(p for p in existing_node_path.split(os.pathsep) if p)
    env["NODE_PATH"] = os.pathsep.join(dict.fromkeys(parts))
    env["PREVIEW_URL"] = url
    env.setdefault("PLAYWRIGHT_NODE_PATH", str(root))

    print(
        f"[browser_check] node={node} playwright={root} preview={url}",
        flush=True,
    )
    try:
        proc = subprocess.run(
            [node, str(NODE_SCRIPT), url],
            cwd=str(ROOT_DIR),
            env=env,
        )
    except OSError as exc:
        print(f"[browser_check] Failed to launch Node: {exc}", file=sys.stderr)
        return 2
    return int(proc.returncode)


if __name__ == "__main__":
    raise SystemExit(main())
