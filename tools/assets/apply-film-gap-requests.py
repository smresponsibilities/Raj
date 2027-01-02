#!/usr/bin/env python3
"""R14-1-T1: merge a gap-request file into a film-data branch's harvest config.

Supports the three config shapes used by the film harvesters:
  * Film 1: docs/films/film-1/harvest-plan.json   -> {"frames": [{time, slug, ...}]}
  * Film 3: docs/films/film-3/_job.json           -> {"mode": "extract", "picks": [...]}
  * Film 5: docs/films/film-5/harvest-config.json -> {"frames": [{time, slug, ...}]}

Existing picks/plans are preserved; only new slugs are appended and time strings
are normalised. Exits 0 with "no changes" when the branch already has all picks
so the atlas workflow can safely re-run.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def normalise_time(value) -> str:
    if isinstance(value, (int, float)):
        sec = float(value)
        return f"{int(sec // 60):02d}:{sec % 60:05.2f}".rstrip("0").rstrip(".")
    text = str(value).strip()
    if ":" not in text:
        sec = float(text)
        return f"{int(sec // 60):02d}:{sec % 60:05.2f}".rstrip("0").rstrip(".")
    parts = text.split(":")
    if len(parts) == 2:
        return text
    if len(parts) == 3:
        return f"{int(parts[0]) * 60 + int(parts[1]):02d}:{parts[2]}"
    return text


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--film-dir", required=True, help="path to docs/films/film-N in the film branch worktree")
    parser.add_argument("--requests", required=True, help="gap request JSON from this branch")
    args = parser.parse_args()

    film_dir = Path(args.film_dir)
    req = json.loads(Path(args.requests).read_text(encoding="utf-8"))
    fmt = req.get("format", "frames")
    picks = req.get("picks", [])
    if not picks:
        print("no picks in request", args.requests)
        return 0

    if fmt == "job":
        target = film_dir / "_job.json"
    elif fmt == "frames":
        name = req.get("target", "").split("/")[-1] or "harvest-config.json"
        target = film_dir / name
    else:
        print("unknown format", fmt, file=sys.stderr)
        return 2

    if target.exists():
        data = json.loads(target.read_text(encoding="utf-8"))
    else:
        data = {}

    if fmt == "job":
        existing = data.get("picks") or []
        # The branch harvester also reads _picks.json as a fallback.
        if not existing and (film_dir / "_picks.json").exists():
            existing = json.loads((film_dir / "_picks.json").read_text(encoding="utf-8")).get("picks", [])
        known = {str(p.get("slug")) for p in existing}
        added = []
        for pick in picks:
            if pick["slug"] in known:
                continue
            added.append({"time": normalise_time(pick["time"]), "slug": pick["slug"]})
        merged = existing + added
        data["mode"] = "extract"
        data["picks"] = merged
        data["gapRequest"] = {"source": "docs/films/gap-requests/film-3.json", "note": req.get("splice", {}).get("resolution", "")}
        data["splice"] = req.get("splice", {})
        (film_dir / "_picks.json").write_text(json.dumps({"picks": merged}, indent=2) + "\n", encoding="utf-8")
    else:
        key = "frames" if "frames" in data or fmt == "frames" else "picks"
        existing = data.get(key) or []
        known = {str(p.get("slug")) for p in existing}
        added = []
        for pick in picks:
            if pick["slug"] in known:
                continue
            added.append({"time": normalise_time(pick["time"]), "slug": pick["slug"]})
        data[key] = existing + added
        data.setdefault("gapRequest", {"source": f"docs/films/gap-requests/{req['film']}.json", "added": len(added)})
        if "splice" in req:
            data["splice"] = req["splice"]

    target.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    added_count = len(added)
    print(f"{req['film']}: merged {added_count} new picks into {target} (total {len(data.get('picks', data.get('frames', [])))})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
