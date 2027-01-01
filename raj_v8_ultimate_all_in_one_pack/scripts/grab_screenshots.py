#!/usr/bin/env python3
"""
Blind-Audited HD Screenshot Harvester for My Name Is Raj (v4).
Fixes every v3 failure mode:
  - Preflight checks for `yt-dlp` and `ffmpeg` on PATH
  - Prefers H.264 (`avc1`) over AV1 so ffmpeg never stalls/fails decoding
  - Adds HTTP `-reconnect` flags + hard subprocess timeouts (never hangs)
  - Samples a 3-frame burst around each target second (`t-0.4, t, t+0.4`) and
    keeps the sharpest, best-exposed frame (avoids motion-blur / flash cuts)
  - Groups outputs directly by the 13 immutable canonical `asset_id`s
    (`assets/refs_raw/characters/<asset_id>/`) + writes `harvest_report.json`
  - Supports `--mode fast` (7 clips, all 13 characters) or `--mode full` (+5 movies)

Usage:
    pip install yt-dlp pillow
    python grab_screenshots.py --mode fast
    python grab_screenshots.py --mode full --cookies cookies.txt
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
SOURCES_FILE = ROOT / "VIDEO_SOURCES.json"
OUT_DIR = ROOT / "assets" / "refs_raw"


def check_dependencies() -> None:
    missing = [tool for tool in ("yt-dlp", "ffmpeg") if shutil.which(tool) is None]
    if missing:
        raise RuntimeError(
            f"Missing required CLI tools on PATH: {', '.join(missing)}. "
            "Install yt-dlp (`pip install yt-dlp`) and ffmpeg before running."
        )


def resolve_stream_url(youtube_url: str, cookies_file: str | None = None) -> str:
    cmd = [
        "yt-dlp",
        "-f",
        "bestvideo[height<=1080][vcodec^=avc1]/bestvideo[height<=1080][ext=mp4]/best[height<=1080]",
        "-g",
        "--no-playlist",
        "--no-warnings",
    ]
    if cookies_file and Path(cookies_file).exists():
        cmd += ["--cookies", cookies_file]
    cmd.append(youtube_url)
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45, check=True)
    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    if not lines:
        raise RuntimeError(f"yt-dlp returned empty stream URL for {youtube_url}")
    return lines[0]


def score_image_sharpness(img_path: Path) -> float:
    """Pure-Pillow edge-variance + exposure sanity score (zero OpenCV/NumPy dependency)."""
    try:
        from PIL import Image, ImageFilter, ImageStat
    except ImportError:
        return 1.0

    with Image.open(img_path) as im:
        gray = im.convert("L").resize((320, 180))
        luma = ImageStat.Stat(gray).mean[0]
        # Heavily penalize near-black fadeouts or pure-white transformation flashes
        if luma < 14.0 or luma > 242.0:
            return 0.01
        edges = gray.filter(ImageFilter.FIND_EDGES)
        edge_var = ImageStat.Stat(edges).var[0]
        return float(edge_var)


def grab_best_burst_frame(
    stream_url: str,
    center_sec: float,
    out_path: Path,
    burst: bool = True,
) -> tuple[bool, float, str]:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    offsets = [-0.4, 0.0, 0.4] if burst else [0.0]

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_root = Path(tmp_dir)
        candidates: list[tuple[float, Path]] = []
        last_err = ""

        for idx, offset in enumerate(offsets):
            ts = max(0.0, center_sec + offset)
            cand_path = tmp_root / f"cand_{idx}.png"
            cmd = [
                "ffmpeg",
                "-hide_banner",
                "-loglevel", "error",
                "-reconnect", "1",
                "-reconnect_streamed", "1",
                "-reconnect_delay_max", "4",
                "-ss", f"{ts:.2f}",
                "-i", stream_url,
                "-frames:v", "1",
                "-y",
                str(cand_path),
            ]
            try:
                subprocess.run(cmd, capture_output=True, text=True, timeout=30, check=True)
                if cand_path.exists() and cand_path.stat().st_size > 2048:
                    score = score_image_sharpness(cand_path)
                    candidates.append((score, cand_path))
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
                last_err = str(exc)

        if not candidates:
            return False, 0.0, last_err or "no valid candidate frames"

        best_score, best_path = max(candidates, key=lambda item: item[0])
        shutil.copy2(best_path, out_path)
        return True, best_score, ""


def build_contact_sheets() -> None:
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        print("[i] Pillow not installed; skipping contact sheets (`pip install pillow`).")
        return

    char_root = OUT_DIR / "characters"
    sheet_dir = OUT_DIR / "_contact_sheets"
    sheet_dir.mkdir(parents=True, exist_ok=True)
    thumb_w, thumb_h = 384, 216

    if not char_root.exists():
        return

    for folder in sorted(char_root.iterdir()):
        if not folder.is_dir():
            continue
        pngs = sorted(folder.glob("*.png"))
        if not pngs:
            continue
        cols = min(4, len(pngs))
        rows = math.ceil(len(pngs) / cols)
        sheet = Image.new("RGB", (cols * thumb_w, rows * thumb_h), (18, 20, 26))
        draw = ImageDraw.Draw(sheet)
        for idx, img_path in enumerate(pngs):
            r, c = divmod(idx, cols)
            with Image.open(img_path) as im:
                im = im.convert("RGB")
                im.thumbnail((thumb_w, thumb_h))
                x = c * thumb_w + (thumb_w - im.width) // 2
                y = r * thumb_h + (thumb_h - im.height) // 2
                sheet.paste(im, (x, y))
            draw.rectangle([c * thumb_w, r * thumb_h, c * thumb_w + 300, r * thumb_h + 22], fill=(0, 0, 0))
            draw.text((c * thumb_w + 6, r * thumb_h + 4), img_path.name[:38], fill=(255, 230, 120))
        out_sheet = sheet_dir / f"{folder.name}.png"
        sheet.save(out_sheet)
        print(f"    sheet -> {out_sheet.relative_to(ROOT)}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["fast", "full"], default="fast")
    parser.add_argument("--cookies", default=None)
    parser.add_argument("--no-burst", action="store_true", help="Single frame per timestamp (faster)")
    parser.add_argument("--include-env", action="store_true", help="Also grab arena/VFX frames")
    args = parser.parse_args()

    check_dependencies()
    data = json.loads(SOURCES_FILE.read_text(encoding="utf-8"))
    canon_ids: list[str] = data["canonical_character_ids"]

    entries: list[dict[str, Any]] = list(data["fast_reference_clips"])
    if args.mode == "full":
        entries += list(data["full_movies"])

    report: dict[str, Any] = {
        "mode": args.mode,
        "burst": not args.no_burst,
        "timestamp_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "characters": {cid: {"saved": 0, "failed": 0, "files": []} for cid in canon_ids},
        "source_errors": [],
    }

    for entry in entries:
        cid = entry["id"]
        urls = [(entry["url"], 0)]
        if entry.get("backup_url"):
            urls.append((entry["backup_url"], int(entry.get("backup_offset_s", 0))))

        stream_url = None
        active_offset = 0
        for u, off in urls:
            print(f"[+] Resolving {cid}: {u}")
            try:
                stream_url = resolve_stream_url(u, args.cookies)
                active_offset = off
                break
            except Exception as exc:
                report["source_errors"].append({"id": cid, "url": u, "error": str(exc)[:220]})
                print(f"    [!] Resolve failed on {u}: {str(exc)[:140]}")

        if not stream_url:
            continue

        # Character targets (strictly grouped by the 13 immutable asset_ids)
        for asset_id, timestamps in entry.get("character_targets", {}).items():
            for sec in timestamps:
                adj_sec = max(0, int(sec) + active_offset)
                out_png = OUT_DIR / "characters" / asset_id / f"{cid}_{adj_sec:04d}s.png"
                if out_png.exists():
                    report["characters"][asset_id]["saved"] += 1
                    report["characters"][asset_id]["files"].append(str(out_png.relative_to(ROOT)))
                    continue
                ok, score, err = grab_best_burst_frame(stream_url, float(adj_sec), out_png, burst=not args.no_burst)
                if ok:
                    report["characters"][asset_id]["saved"] += 1
                    report["characters"][asset_id]["files"].append(str(out_png.relative_to(ROOT)))
                    print(f"    [OK] {asset_id:12s} {adj_sec:4d}s (sharp={score:.1f})")
                else:
                    report["characters"][asset_id]["failed"] += 1
                    print(f"    [ERR] {asset_id:12s} {adj_sec:4d}s: {err[:120]}")

        # Optional environment / VFX targets
        if args.include_env:
            for env_label, timestamps in entry.get("env_vfx_targets", {}).items():
                for sec in timestamps:
                    adj_sec = max(0, int(sec) + active_offset)
                    out_png = OUT_DIR / "env_vfx" / env_label / f"{cid}_{adj_sec:04d}s.png"
                    if not out_png.exists():
                        grab_best_burst_frame(stream_url, float(adj_sec), out_png, burst=False)

    build_contact_sheets()
    report_path = OUT_DIR / "harvest_report.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    missing_chars = [c for c, st in report["characters"].items() if st["saved"] == 0]
    print(f"\nReport written: {report_path}")
    print("Coverage summary:", {c: st["saved"] for c, st in report["characters"].items()})
    if missing_chars:
        print(f"[!] WARNING: Zero frames harvested for: {', '.join(missing_chars)}")
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
