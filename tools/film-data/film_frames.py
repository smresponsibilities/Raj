"""Harvest timestamped reference frames and review contact sheets from a film video.

Driven by a per-film plan JSON (docs/films/film-N/harvest-plan.json) so each film
chat can re-run extraction without editing code. Needs ffmpeg on PATH and Pillow.

Plan shape (times are seconds or "mm:ss" / "hh:mm:ss"):

    {
      "width": 480,
      "quality": 80,
      "clearScans": false,
      "clearCheck": false,
      "checkSheets": false,
      "frames":   [{"time": "46:02", "slug": "raj-yantra-wheel"}],
      "scans":    [{"id": "belt-transform", "start": "45:58", "end": "47:42",
                    "step": 1, "cols": 6, "rows": 6, "cellWidth": 200}],
      "sceneCuts": {"threshold": 0.32}
    }

`frames` are written to docs/films/film-N/frames/HH-MM-SS_slug.jpg (downscaled).
`scans` are written to docs/films/film-N/_scan/<id>-NN.jpg with burned-in timestamps
plus a scan-index.json mapping every cell back to its time; `sceneCuts` writes
_scan/scene-cuts.json (all cuts) and _scan/scene-cuts-top.json (highest scores);
`checkSheets` lays the picked frames out in _check/final-NN.jpg for review.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]


def parse_time(value):
    if isinstance(value, (int, float)):
        return float(value)
    seconds = 0.0
    for part in str(value).strip().split(":"):
        seconds = seconds * 60 + float(part)
    return seconds


def file_label(seconds):
    s = int(round(seconds))
    return f"{s // 3600:02d}-{s // 60 % 60:02d}-{s % 60:02d}"


def clock_label(seconds):
    s = int(round(seconds))
    return f"{s // 60:02d}:{s % 60:02d}"


def run(cmd, timeout=1800):
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"{' '.join(map(str, cmd))}\n{result.stderr[-2000:]}")
    return result


def grab_frame(video, t, out_png):
    run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t:.3f}", "-i", str(video),
         "-frames:v", "1", "-y", str(out_png)], timeout=120)
    if not out_png.exists() or out_png.stat().st_size == 0:
        raise RuntimeError(f"no frame decoded at {t:.3f}s")


def save_downscaled(png, dest, width, quality):
    with Image.open(png) as im:
        height = max(1, round(im.height * width / im.width))
        im.resize((width, height), Image.LANCZOS).convert("RGB").save(
            dest, "JPEG", quality=quality, optimize=True)


def extract_frames(video, specs, frames_dir, width, quality):
    frames_dir.mkdir(parents=True, exist_ok=True)
    written = []
    with tempfile.TemporaryDirectory() as tmp:
        png = Path(tmp) / "frame.png"
        for spec in specs:
            t = parse_time(spec["time"])
            slug = re.sub(r"[^a-z0-9]+", "-", spec["slug"].lower()).strip("-")
            dest = frames_dir / f"{file_label(t)}_{slug}.jpg"
            grab_frame(video, t, png)
            save_downscaled(png, dest, int(spec.get("width", width)), int(spec.get("quality", quality)))
            written.append({"file": dest.name, "time": round(t, 2), "label": clock_label(t),
                            "slug": slug, "bytes": dest.stat().st_size})
    return written


def build_check_sheets(frames_dir, written, check_dir, cols=6, rows=6, cell_w=200):
    cell_h = round(cell_w * 9 / 16)
    bar = 16
    per = cols * rows
    font = ImageFont.load_default()
    sheets = []
    for index in range(0, len(written), per):
        chunk = written[index:index + per]
        sheet_path = check_dir / f"final-{index // per + 1:02d}.jpg"
        page = Image.new("RGB", (cols * cell_w, rows * (cell_h + bar)), "#111827")
        draw = ImageDraw.Draw(page)
        for slot, item in enumerate(chunk):
            x, y = slot % cols * cell_w, slot // cols * (cell_h + bar)
            with Image.open(frames_dir / item["file"]) as frame:
                page.paste(frame.convert("RGB").resize((cell_w, cell_h), Image.LANCZOS), (x, y))
            draw.text((x + 3, y + cell_h + 2),
                      f'{index + slot} {item["label"]} {item["slug"][:18]}', fill="white", font=font)
        page.save(sheet_path, "JPEG", quality=80, optimize=True)
        sheets.append(sheet_path.name)
    return sheets


def extract_scan(video, scan, scan_dir):
    start, end = parse_time(scan["start"]), parse_time(scan["end"])
    step = float(scan["step"])
    cols = int(scan.get("cols", 6))
    rows = int(scan.get("rows", 6))
    cell_w = int(scan.get("cellWidth", 200))
    cell_h = round(cell_w * 9 / 16)
    bar = 16
    per_sheet = cols * rows
    scan_id = re.sub(r"[^a-z0-9]+", "-", scan["id"].lower()).strip("-")
    sheets = []
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{end - start + step:.3f}",
             "-i", str(video), "-an", "-vf", f"fps=1/{step},scale={cell_w}:{cell_h}:flags=lanczos",
             "-strict", "unofficial", "-q:v", "3", str(tmp / "%05d.jpg")])
        files = sorted(tmp.glob("*.jpg"))
        if not files:
            raise RuntimeError(f"scan {scan_id}: no frames in {start}-{end}")
        for index in range(0, len(files), per_sheet):
            chunk = files[index:index + per_sheet]
            sheet_no = index // per_sheet + 1
            sheet_path = scan_dir / f"{scan_id}-{sheet_no:02d}.jpg"
            page = Image.new("RGB", (cols * cell_w, rows * (cell_h + bar)), "#111827")
            draw = ImageDraw.Draw(page)
            font = ImageFont.load_default()
            cells = []
            for slot, path in enumerate(chunk):
                t = start + (index + slot) * step
                x, y = slot % cols * cell_w, slot // cols * (cell_h + bar)
                with Image.open(path) as frame:
                    page.paste(frame.convert("RGB").resize((cell_w, cell_h)), (x, y))
                draw.text((x + 4, y + cell_h + 2), f"{clock_label(t)} ({slot})", fill="white", font=font)
                cells.append({"cell": slot, "time": round(t, 2), "label": clock_label(t)})
            page.save(sheet_path, "JPEG", quality=82, optimize=True)
            sheets.append({"sheet": sheet_path.name, "cells": cells})
    return {"id": scan_id, "start": round(start, 2), "end": round(end, 2), "step": step,
            "cols": cols, "rows": rows, "sheets": sheets}


def scene_cuts(video, threshold):
    result = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "info", "-i", str(video), "-an",
         "-vf", f"scale=320:-2,select='gt(scene,{threshold})',metadata=print:file=-",
         "-f", "null", "-"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        timeout=3600)
    cuts, pending = [], None
    for line in result.stdout.splitlines():
        m = re.search(r"pts_time:([0-9.]+)", line)
        if m:
            pending = float(m.group(1))
        m2 = re.search(r"lavfi\.scene_score=([0-9.]+)", line)
        if m2 and pending is not None:
            cuts.append({"time": round(pending, 2), "label": clock_label(pending),
                         "score": round(float(m2.group(1)), 3)})
            pending = None
    return cuts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, required=True)
    parser.add_argument("--plan", type=Path, required=True)
    args = parser.parse_args()

    plan = json.loads(args.plan.read_text())
    film_dir = args.plan.parent
    frames_dir = film_dir / "frames"
    scan_dir = film_dir / "_scan"
    width = int(plan.get("width", 480))
    quality = int(plan.get("quality", 80))

    if plan.get("clearScans") and scan_dir.exists():
        shutil.rmtree(scan_dir)
    if plan.get("clearCheck") and (film_dir / "_check").exists():
        shutil.rmtree(film_dir / "_check")

    summary = {"frames": [], "scans": [], "sceneCuts": None}
    if plan.get("frames"):
        summary["frames"] = extract_frames(args.video, plan["frames"], frames_dir, width, quality)
        total = sum(f["bytes"] for f in summary["frames"])
        print(f"frames: wrote {len(summary['frames'])} into {frames_dir} ({total / 1024:.0f} KiB)")
        if plan.get("pruneFrames"):
            keep = {f["file"] for f in summary["frames"]}
            removed = 0
            for old in sorted(frames_dir.glob("*.jpg")):
                if old.name not in keep:
                    old.unlink()
                    removed += 1
            print(f"pruned {removed} stale frame files")
        if plan.get("checkSheets"):
            check_dir = film_dir / "_check"
            if check_dir.exists():
                shutil.rmtree(check_dir)
            check_dir.mkdir(parents=True, exist_ok=True)
            sheets = build_check_sheets(frames_dir, summary["frames"], check_dir)
            print(f"check sheets: {len(sheets)}")
    if plan.get("scans"):
        scan_dir.mkdir(parents=True, exist_ok=True)
        index = []
        failed = []
        for scan in plan["scans"]:
            try:
                entry = extract_scan(args.video, scan, scan_dir)
            except RuntimeError as exc:
                failed.append({"id": scan["id"], "error": str(exc)[-400:]})
                print(f"scan {scan['id']} FAILED: {exc}")
                continue
            index.append(entry)
            summary["scans"].append({"id": entry["id"], "sheets": [s["sheet"] for s in entry["sheets"]]})
            print(f"scan {entry['id']}: {len(entry['sheets'])} sheets")
        if failed:
            (scan_dir / "failed-scans.json").write_text(json.dumps(failed, indent=1))
        (scan_dir / "scan-index.json").write_text(json.dumps(index, indent=1))
    cuts_plan = plan.get("sceneCuts")
    if cuts_plan:
        scan_dir.mkdir(parents=True, exist_ok=True)
        cuts = scene_cuts(args.video, float(cuts_plan.get("threshold", 0.32)))
        (scan_dir / "scene-cuts.json").write_text(json.dumps(cuts, indent=0))
        ranked = sorted(cuts, key=lambda c: -c["score"])[: int(cuts_plan.get("top", 80))]
        (scan_dir / "scene-cuts-top.json").write_text(json.dumps(ranked, indent=1))
        summary["sceneCuts"] = {"count": len(cuts), "top": len(ranked)}
        print(f"scene cuts: {len(cuts)} above {cuts_plan.get('threshold', 0.32)}")
    print(json.dumps({"frames": len(summary["frames"]),
                      "sheets": sum(len(s["sheets"]) for s in summary["scans"]),
                      "sceneCuts": summary["sceneCuts"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
