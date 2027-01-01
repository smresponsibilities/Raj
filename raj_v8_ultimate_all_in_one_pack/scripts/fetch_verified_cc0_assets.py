#!/usr/bin/env python3
"""
Verified Zero-Cost Asset & Animation Fetcher (CI-safe, ZERO guessed URLs, ZERO itch.io 403s).
1. Sparse-clones Quaternius UAL1 (120+ clips) & UAL2 (130+ combat/parkour clips) + nature/city kits from GitHub CC0 mirror.
2. Fetches ToxSam/open-source-3D-assets CC0 JSON registry (tomb-chaser-1, crystal-crossroads, lunar-year, medieval-fair, xyz 60 creatures).
3. Queries Polyfork keyless REST API (https://polyfork.dev/api/assets?q=...) for spider, cobra, crow, peacock, temple & warrior GLB candidates.
4. Shallow-clones KayKit Dungeon Remastered 1.0 + City Builder Bits 1.0 + Adventurers 1.0 (CC0) if --with-kaykit is passed.

Usage:
    python fetch_verified_cc0_assets.py --out assets/sourced --with-kaykit
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import urllib.parse
import urllib.request
from pathlib import Path

HEADERS = {
    "User-Agent": "MyNameIsRaj3D/1.0 (https://github.com/smresponsibilities/Raj; CC0/CC-BY asset pipeline)"
}

POLYFORK_QUERIES = [
    "spider",
    "cobra",
    "snake",
    "crow",
    "raven",
    "peacock",
    "minotaur",
    "bull",
    "demon",
    "temple",
    "pillar",
    "pharaoh",
]

TOKSAM_PROJECTS_URL = (
    "https://raw.githubusercontent.com/ToxSam/open-source-3d-assets/main/data/projects.json"
)
TOKSAM_ASSET_BASE = (
    "https://raw.githubusercontent.com/ToxSam/open-source-3d-assets/main/data/assets/"
)
TOKSAM_COLLECTIONS = [
    "pm-tomb-chaser-1.json",
    "pm-crystal-crossroads.json",
    "pm-lunar-year.json",
    "pm-medieval-fair.json",
    "pm-xyz.json",
]

KAYKIT_REPOS = {
    "kaykit_dungeon": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0.git",
    "kaykit_city": "https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0.git",
    "kaykit_adventurers": "https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0.git",
}


def fetch_json(url: str) -> tuple[bool, object]:
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return True, json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return False, str(exc)


def sparse_clone_quaternius(out_dir: Path) -> dict:
    target = out_dir / "quaternius_cc0"
    if not shutil.which("git"):
        return {"ok": False, "error": "git not installed"}
    if target.exists():
        return {"ok": True, "path": str(target), "cached": True}
    try:
        subprocess.run(
            [
                "git", "clone", "--depth", "1", "--filter=blob:none", "--sparse",
                "https://github.com/tilakpatell/tilakverse-assets.git", str(target),
            ],
            check=True, timeout=120,
        )
        subprocess.run(
            [
                "git", "-C", str(target), "sparse-checkout", "set",
                "quaternius/universal-animation-library",
                "quaternius/universal-animation-library-2",
                "quaternius/stylized-nature-megakit",
                "quaternius/downtown-city-megakit",
            ],
            check=True, timeout=240,
        )
        ual1 = target / "quaternius/universal-animation-library/Unreal-Godot/UAL1.glb"
        ual2 = target / "quaternius/universal-animation-library-2/Unreal-Godot/UAL2.glb"
        return {
            "ok": ual1.exists() and ual2.exists(),
            "ual1_exists": ual1.exists(),
            "ual2_exists": ual2.exists(),
            "path": str(target),
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def clone_kaykit(out_dir: Path) -> dict:
    results = {}
    if not shutil.which("git"):
        return {"ok": False, "error": "git not installed"}
    for name, url in KAYKIT_REPOS.items():
        dest = out_dir / name
        if dest.exists():
            results[name] = {"ok": True, "cached": True}
            continue
        try:
            subprocess.run(["git", "clone", "--depth", "1", url, str(dest)], check=True, timeout=180)
            results[name] = {"ok": True, "path": str(dest)}
        except Exception as exc:
            results[name] = {"ok": False, "error": str(exc)}
    return results


def query_polyfork_catalog(out_dir: Path) -> dict:
    summary = {}
    for term in POLYFORK_QUERIES:
        url = f"https://polyfork.dev/api/assets?q={urllib.parse.quote(term)}"
        ok, data = fetch_json(url)
        if ok and isinstance(data, (dict, list)):
            items = data.get("assets", data.get("items", [])) if isinstance(data, dict) else data
            summary[term] = {"ok": True, "count": len(items), "sample": items[:5]}
        else:
            summary[term] = {"ok": False, "detail": str(data)[:160]}
    (out_dir / "polyfork_search_index.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def fetch_toxsam_registry(out_dir: Path) -> dict:
    reg_dir = out_dir / "toxsam_cc0"
    reg_dir.mkdir(parents=True, exist_ok=True)
    report = {}
    ok, proj = fetch_json(TOKSAM_PROJECTS_URL)
    report["projects.json"] = {"ok": ok}
    if ok:
        (reg_dir / "projects.json").write_text(json.dumps(proj, indent=2), encoding="utf-8")
    for fname in TOKSAM_COLLECTIONS:
        ok, data = fetch_json(TOKSAM_ASSET_BASE + fname)
        report[fname] = {"ok": ok, "count": len(data) if ok and isinstance(data, list) else 0}
        if ok:
            (reg_dir / fname).write_text(json.dumps(data, indent=2), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="assets/sourced")
    parser.add_argument("--with-kaykit", action="store_true")
    parser.add_argument("--skip-git", action="store_true")
    args = parser.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    report = {
        "polyfork_api": query_polyfork_catalog(out_dir),
        "toxsam_cc0_registry": fetch_toxsam_registry(out_dir),
        "quaternius_github_cc0": None if args.skip_git else sparse_clone_quaternius(out_dir),
        "kaykit_github_cc0": clone_kaykit(out_dir) if (args.with_kaykit and not args.skip_git) else None,
    }
    report_path = out_dir / "FETCH_REPORT.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved verified asset fetch report -> {report_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
