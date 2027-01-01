#!/usr/bin/env python3
"""
Extract 100% REAL original My Name Is Raj cartoon frames from verified YouTube clips/movies
and automatically build Side-by-Side Comparison Boards against your Blender/Three.js renders.

Zero AI-generated turnarounds. Run on Windows PC (no datacenter YouTube bot blocks)
or CI with YOUTUBE_COOKIES.

Requirements:
  pip install yt-dlp pillow numpy
  ffmpeg on PATH
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def check_deps():
    for exe in ("yt-dlp", "ffmpeg"):
        if shutil.which(exe) is None:
            print(f"[FATAL] Missing dependency '{exe}' on PATH.", file=sys.stderr)
            sys.exit(2)


def resolve_stream_url(video_url: str, cookies: Optional[str] = None) -> str:
    cmd = [
        "yt-dlp",
        "-g",
        "-f", "bestvideo[vcodec^=avc1][height<=1080]/best[vcodec^=avc1]/best[height<=1080]/best",
        "--no-playlist",
    ]
    if cookies and os.path.exists(cookies):
        cmd += ["--cookies", cookies]
    cmd.append(video_url)
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
    if res.returncode != 0 or not res.stdout.strip():
        raise RuntimeError(f"yt-dlp failed for {video_url}: {res.stderr.strip()[:300]}")
    return res.stdout.strip().splitlines()[0]


def frame_sharpness_and_validity(img_path: str) -> Tuple[bool, float]:
    im = Image.open(img_path).convert("RGB")
    arr = np.array(im, dtype=np.float32)
    mean_luma = arr.mean()
    std_luma = arr.std()
    # Reject solid black/white flash transition cuts
    if mean_luma < 14 or mean_luma > 245 or std_luma < 12:
        return False, 0.0
    edges = np.array(im.convert("L").filter(ImageFilter.FIND_EDGES), dtype=np.float32)
    return True, float(edges.var())


def grab_best_burst_frame(stream_url: str, ts: float, out_path: str) -> Optional[Dict]:
    offsets = [-0.35, 0.0, 0.35]
    best = None
    with tempfile.TemporaryDirectory() as td:
        for idx, off in enumerate(offsets):
            seek = max(0.0, ts + off)
            cand = os.path.join(td, f"c_{idx}.png")
            cmd = [
                "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5",
                "-ss", f"{seek:.2f}",
                "-i", stream_url,
                "-frames:v", "1",
                "-q:v", "2",
                cand,
            ]
            try:
                subprocess.run(cmd, timeout=35, check=True)
            except Exception:
                continue
            if os.path.exists(cand):
                ok, score = frame_sharpness_and_validity(cand)
                if ok and (best is None or score > best["score"]):
                    best = {"path": cand, "score": score, "seek": seek}
        if best:
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            shutil.copy2(best["path"], out_path)
            return {"file": out_path, "seek_s": round(best["seek"], 2), "sharpness": round(best["score"], 1)}
    return None


def build_side_by_side_board(asset_id: str, real_frames: List[str], render_sheet: Optional[str], out_png: str):
    tiles = []
    for p in real_frames[:4]:
        im = Image.open(p).convert("RGB").resize((480, 270), Image.Resampling.LANCZOS)
        tiles.append((f"REAL SHOW: {os.path.basename(p)}", im))
    if render_sheet and os.path.exists(render_sheet):
        rm = Image.open(render_sheet).convert("RGB").resize((480, 270), Image.Resampling.LANCZOS)
        tiles.append(("CURRENT 3D RENDER", rm))
    if not tiles:
        return
    cols = 2
    rows = (len(tiles) + 1) // 2
    board = Image.new("RGB", (cols * 490 + 10, rows * 305 + 45), (20, 22, 26))
    draw = ImageDraw.Draw(board)
    draw.text((14, 12), f"SIDE-BY-SIDE VERIFICATION: {asset_id.upper()}", fill=(245, 200, 60))
    for i, (label, im) in enumerate(tiles):
        r, c = divmod(i, cols)
        x, y = 10 + c * 490, 42 + r * 305
        board.paste(im, (x, y))
        draw.rectangle([x, y + 270, x + 480, y + 296], fill=(35, 38, 46))
        draw.text((x + 8, y + 276), label, fill=(235, 240, 245))
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    board.save(out_png)


def main():
    ap = argparse.ArgumentParser(description="Extract real My Name Is Raj frames & build side-by-side verification boards")
    ap.add_argument("--targets", default="specs/REAL_SHOW_FRAME_TARGETS.json")
    ap.add_argument("--out", default="real_refs")
    ap.add_argument("--renders-dir", default="artifacts/asset-sheets", help="Optional Blender/Three.js sheets dir for side-by-side boards")
    ap.add_argument("--cookies", default=os.environ.get("YOUTUBE_COOKIES_FILE"))
    args = ap.parse_args()

    check_deps()
    with open(args.targets, "r", encoding="utf-8") as f:
        cfg = json.load(f)

    report = {"extracted": {}, "errors": []}
    for clip in cfg["fast_verified_clips"]:
        print(f"[INFO] Resolving {clip['id']} ({clip['title']})...")
        try:
            stream = resolve_stream_url(clip["url"], cookies=args.cookies)
        except Exception as e:
            report["errors"].append({"clip": clip["id"], "error": str(e)})
            print(f"[WARN] {e}")
            continue
        for asset_id, timestamps in clip["targets"].items():
            report["extracted"].setdefault(asset_id, [])
            for ts in timestamps:
                out_file = os.path.join(args.out, asset_id, f"{clip['id']}_{int(ts):04d}s.png")
                info = grab_best_burst_frame(stream, float(ts), out_file)
                if info:
                    report["extracted"][asset_id].append(info)
                    print(f"  [OK] {asset_id} @ {ts}s -> {out_file} (sharp={info['sharpness']})")

    for asset_id, items in report["extracted"].items():
        real_paths = [x["file"] for x in sorted(items, key=lambda d: -d["sharpness"])]
        render_sheet = os.path.join(args.renders_dir, f"{asset_id}.png")
        board_out = os.path.join(args.out, "_side_by_side_boards", f"{asset_id}_compare.png")
        build_side_by_side_board(asset_id, real_paths, render_sheet, board_out)

    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "harvest_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"[DONE] Report written to {os.path.join(args.out, 'harvest_report.json')}")


if __name__ == "__main__":
    main()
