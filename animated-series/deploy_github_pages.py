#!/usr/bin/env python3
"""
Deploy the studio page to a GitHub Pages repo — hardened version of the
spec's Python snippet.

Safety rules enforced here:
  * The token is read ONLY from the GITHUB_TOKEN environment variable.
    Never hard-code a token in this file or commit one to git.
  * Prefer a fine-grained token scoped to ONE repo with "Contents: write".
  * Placeholder tokens are rejected before any network call.

Usage:
    export GITHUB_TOKEN=...            # your token, in your shell only
    python deploy_github_pages.py --repo YOUR_USERNAME/cosmic-archivist-studio
    python deploy_github_pages.py --repo owner/repo --enable-pages
    python deploy_github_pages.py --repo owner/repo --dry-run   # no network
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
API = "https://api.github.com"


def _request(method: str, url: str, token: str, payload: dict | None = None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:  # noqa: S310 (fixed github host)
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode(errors="replace")
        return exc.code, {"error": body}


def deploy(repo: str, source: Path, branch: str, file_path: str, token: str, enable_pages: bool) -> int:
    if "YOUR_" in token or len(token) < 20:
        print("ERROR: GITHUB_TOKEN looks like a placeholder. Set a real token in your environment.", file=sys.stderr)
        return 2

    html_code = source.read_text(encoding="utf-8")
    url = f"{API}/repos/{repo}/contents/{file_path}"
    status, current = _request("GET", f"{url}?ref={branch}", token)
    sha = current.get("sha") if status == 200 else None
    if status not in (200, 404):
        print(f"ERROR looking up {file_path} (HTTP {status}): {current}", file=sys.stderr)
        return 3

    payload = {
        "message": "Auto-deploy animated series studio",
        "content": base64.b64encode(html_code.encode()).decode(),
        "branch": branch,
    }
    if sha:
        payload["sha"] = sha
    status, result = _request("PUT", url, token, payload)
    if status not in (200, 201):
        print(f"ERROR deploying (HTTP {status}): {result}", file=sys.stderr)
        return 3
    print(f"DEPLOYED: {file_path} -> {repo}@{branch}")

    owner = repo.split("/", 1)[0]
    repo_name = repo.split("/", 1)[1]
    pages_url = f"https://{owner}.github.io/{repo_name}/"
    if enable_pages:
        p_status, p_result = _request(
            "POST",
            f"{API}/repos/{repo}/pages",
            token,
            {"source": {"branch": branch, "path": "/"}},
        )
        if p_status in (200, 201):
            print(f"GitHub Pages enabled: {pages_url}")
        else:
            print(f"Pages enable returned HTTP {p_status} (may already be enabled). "
                  f"If the site is blank: repo Settings -> Pages -> Deploy from branch '{branch}', path '/'.")
            print(p_result)
    else:
        print(f"Live preview (once Pages is enabled): {pages_url}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Deploy animated-series/index.html to GitHub Pages (token via env only).")
    parser.add_argument("--repo", required=True, help="owner/name of the target repo, e.g. yourname/cosmic-archivist-studio")
    parser.add_argument("--source", type=Path, default=HERE / "index.html")
    parser.add_argument("--branch", default="main")
    parser.add_argument("--path", default="index.html", help="file path inside the target repo")
    parser.add_argument("--enable-pages", action="store_true", help="also enable GitHub Pages for the repo")
    parser.add_argument("--dry-run", action="store_true", help="validate inputs, print the plan, make no network calls")
    args = parser.parse_args(argv)

    if "/" not in args.repo or args.repo.count("/") != 1:
        print("ERROR: --repo must be owner/name", file=sys.stderr)
        return 2
    if not args.source.exists():
        print(f"ERROR: source file not found: {args.source}", file=sys.stderr)
        return 2

    token = os.environ.get("GITHUB_TOKEN", "")
    if args.dry_run:
        print(f"DRY RUN: would deploy {args.source} -> {args.repo} (path={args.path}, branch={args.branch})")
        print(f"Token in env: {'set' if token and 'YOUR_' not in token else 'NOT SET (needed for real run)'}")
        return 0
    if not token:
        print("ERROR: GITHUB_TOKEN is not set in your environment. Never paste tokens into code or this chat.", file=sys.stderr)
        return 2
    return deploy(args.repo, args.source, args.branch, args.path, token, args.enable_pages)


if __name__ == "__main__":
    raise SystemExit(main())
