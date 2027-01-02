#!/usr/bin/env python3
"""Harvest Film 3 reference frames from the Mr. Dream upload (rQZVwv5OL_4).

Driven by docs/films/film-3/_job.json (or --mode):
  {"mode": "scan"}    2 s sampling -> labelled 5x5 contact sheets in docs/films/film-3/_scan/
  {"mode": "window", "windows": [{"label": "a", "start": 0, "end": 60, "step": 1}]}
                       dense sampling of chosen time windows -> _scan/win-<label>-NN.jpg
  {"mode": "extract", "picks": [{"time": "01:23:45", "slug": "yantra-wheel"}]}
                       exact frames at 480 px wide -> docs/films/film-3/frames/HH-MM-SS_<slug>.jpg
  {"mode": "process"}  crop browser screenshots in docs/films/film-3/_raw/ to 480x270 frames
  {"mode": "noop"}     do nothing
"""
import argparse
import json
import math
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
FILM_DIR = ROOT / "docs/films/film-3"
SCAN_DIR = FILM_DIR / "_scan"
FRAMES_DIR = FILM_DIR / "frames"
RAW_DIR = FILM_DIR / "_raw"
JOB_FILE = FILM_DIR / "_job.json"
PICKS_FILE = FILM_DIR / "_picks.json"
VIDEO_ID = "rQZVwv5OL_4"
VIDEO_URL = f"https://www.youtube.com/watch?v={VIDEO_ID}"
FILM_MP4 = ROOT / "artifacts/film-3/film.mp4"
CELL_W, CELL_H = 160, 90
GRID = 5
SCAN_STEP = 2


def run(cmd, timeout=3600):
    return subprocess.run(cmd, check=True, text=True, capture_output=True, timeout=timeout)


def probe_duration(path):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
               "-of", "default=nw=1:nk=1", str(path)]).stdout
    return float(out.strip())


def fmt_time(t):
    t = int(round(t))
    return f"{t // 60:02d}:{t % 60:02d}"


def file_time(t):
    t = int(round(t))
    return f"{t // 3600:02d}-{t % 3600 // 60:02d}-{t % 60:02d}"


def parse_time(value):
    if isinstance(value, (int, float)):
        return float(value)
    parts = [p for p in str(value).strip().split(":") if p != ""]
    if not 1 <= len(parts) <= 3:
        raise ValueError(f"bad time: {value!r}")
    seconds = 0.0
    for part in parts:
        seconds = seconds * 60 + float(part)
    return seconds


PIPED_INSTANCES = [
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.adminforge.de",
    "https://api.piped.private.coffee",
]
INVIDIOUS_INSTANCES = [
    "https://inv.nadeko.net",
    "https://invidious.nerdvpn.de",
    "https://yewtu.be",
    "https://invidious.f5.si",
]


def curl_json(url, timeout=40):
    r = subprocess.run(["curl", "-fsSL", "--max-time", str(timeout), url],
                       text=True, capture_output=True, timeout=timeout + 15)
    if r.returncode:
        raise RuntimeError(r.stderr.strip()[:200])
    return json.loads(r.stdout)


def curl_file(url, dest, timeout=2400):
    part = Path(str(dest) + ".part")
    r = subprocess.run(["curl", "-fSL", "--max-time", str(timeout), "-o", str(part), url],
                       text=True, capture_output=True, timeout=timeout + 60)
    if r.returncode or not part.exists() or part.stat().st_size < 1_000_000:
        if part.exists():
            part.unlink()
        raise RuntimeError((r.stderr or "download failed").strip()[:200])
    part.replace(dest)


def download_via_piped(errors):
    for base in PIPED_INSTANCES:
        try:
            data = curl_json(f"{base}/streams/{VIDEO_ID}")
            streams = [v for v in data.get("videoStreams", [])
                       if not v.get("videoOnly") and isinstance(v.get("url"), str)]
            streams = [v for v in streams if (v.get("height") or 0) <= 480]
            streams.sort(key=lambda v: v.get("height") or 0, reverse=True)
            if not streams:
                errors.append(f"{base}: no muxed stream")
                continue
            curl_file(streams[0]["url"], FILM_MP4)
            print("downloaded via Piped", base, streams[0].get("height"))
            return True
        except (RuntimeError, ValueError, KeyError, subprocess.TimeoutExpired) as exc:
            errors.append(f"{base}: {exc}")
            print("piped failed", base, exc, flush=True)
    return False


def download_via_invidious(errors):
    for base in INVIDIOUS_INSTANCES:
        try:
            data = curl_json(f"{base}/api/v1/videos/{VIDEO_ID}")
            streams = [v for v in data.get("formatStreams", [])
                       if isinstance(v.get("url"), str) and v.get("container", "mp4") == "mp4"]
            streams = [v for v in streams if (v.get("height") or 0) <= 480] or streams
            streams.sort(key=lambda v: v.get("height") or 0, reverse=True)
            if not streams:
                errors.append(f"{base}: no formatStreams")
                continue
            curl_file(streams[0]["url"], FILM_MP4)
            print("downloaded via Invidious", base, streams[0].get("qualityLabel"))
            return True
        except (RuntimeError, ValueError, KeyError, subprocess.TimeoutExpired) as exc:
            errors.append(f"{base}: {exc}")
            print("invidious failed", base, exc, flush=True)
    return False


def download():
    FILM_MP4.parent.mkdir(parents=True, exist_ok=True)
    if FILM_MP4.exists() and FILM_MP4.stat().st_size > 5_000_000:
        print("using cached video", FILM_MP4.stat().st_size)
        return
    base = ["yt-dlp", "--no-playlist", "--no-progress", "--socket-timeout", "20",
            "--retries", "3", "--fragment-retries", "5", "--merge-output-format", "mp4",
            "-f", "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/"
                  "bestvideo[height<=480]+bestaudio/best[height<=480]/best",
            "-o", str(FILM_MP4)]
    clients = ["tv_simply", "web_embedded", "mweb", "android_vr", "ios"]
    attempts = [["--extractor-args", f"youtube:player_client={c}"] for c in clients] + [[]]
    errors = []
    for extra in attempts:
        try:
            r = subprocess.run([*base, *extra, VIDEO_URL], text=True,
                               capture_output=True, timeout=3000)
            if r.returncode == 0 and FILM_MP4.exists() and FILM_MP4.stat().st_size > 1_000_000:
                print("downloaded via yt-dlp", extra, r.stdout[-600:])
                return
            tail = (r.stderr or r.stdout or "").strip().splitlines()[-3:]
            print("yt-dlp attempt failed", extra, "::", " | ".join(tail), flush=True)
            errors.append((r.stderr or r.stdout)[-1500:])
        except subprocess.TimeoutExpired:
            errors.append("timeout")
    if download_via_piped(errors):
        return
    if download_via_invidious(errors):
        return
    raise SystemExit("video download failed:\n" + "\n---\n".join(errors))


def make_sheet(items, out_path):
    """items: list of (jpeg path, timestamp seconds, caption)."""
    cols = GRID
    rows = max(1, math.ceil(len(items) / cols))
    pad = 16
    sheet = Image.new("RGB", (cols * CELL_W, rows * (CELL_H + pad)), "#111827")
    draw = ImageDraw.Draw(sheet)
    for i, (path, t, caption) in enumerate(items):
        x, y = (i % cols) * CELL_W, (i // cols) * (CELL_H + pad)
        with Image.open(path) as im:
            sheet.paste(im.convert("RGB"), (x, y))
        draw.text((x + 3, y + CELL_H + 2), f"{fmt_time(t)} {caption}".strip(), fill="#f8fafc")
    sheet.save(out_path, quality=68)


def extract_frames(tmp_dir, start, end, step):
    cmd = ["ffmpeg", "-nostdin", "-v", "error"]
    if start > 0:
        cmd += ["-ss", f"{start:.3f}"]
    if end is not None:
        cmd += ["-t", f"{end - start:.3f}"]
    cmd += ["-i", str(FILM_MP4), "-an",
            "-vf", f"fps=1/{step}:round=down,scale={CELL_W}:{CELL_H}",
            "-q:v", "4", str(Path(tmp_dir) / "%06d.jpg")]
    run(cmd, timeout=3600)
    return sorted(Path(tmp_dir).glob("*.jpg"))


def scene_cuts():
    tmp = tempfile.mkdtemp(prefix="film3-scenes-")
    try:
        r = subprocess.run(
            ["ffmpeg", "-nostdin", "-v", "error", "-i", str(FILM_MP4), "-an",
             "-vf", "select='gt(scene,0.30)',metadata=print:file=-", "-f", "null", "-"],
            text=True, capture_output=True, timeout=3600)
        blob = (r.stdout or "") + "\n" + (r.stderr or "")
        times = sorted({round(float(m.group(1)), 2)
                        for m in re.finditer(r"pts_time:([0-9.]+)", blob)})
        lines = [fmt_time(t) for t in times]
        (SCAN_DIR / "scenes.txt").write_text(
            f"# scene cuts (ffmpeg scene>0.30), {len(times)} cuts, {VIDEO_ID}\n"
            + "\n".join(lines) + "\n")
        (SCAN_DIR / "scenes.json").write_text(json.dumps(times))
        print("scene cuts:", len(times))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def do_scan(step=SCAN_STEP):
    SCAN_DIR.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="film3-scan-")
    try:
        files = extract_frames(tmp, 0.0, None, step)
        print("scan frames:", len(files), "duration:", probe_duration(FILM_MP4))
        per_sheet = GRID * GRID
        for start in range(0, len(files), per_sheet):
            items = []
            for slot, path in enumerate(files[start:start + per_sheet]):
                t = (start + slot) * step
                items.append((path, t, f"f{int(t // 10)}"))
            name = f"sheet-{start // per_sheet:03d}.jpg"
            make_sheet(items, SCAN_DIR / name)
        scene_cuts()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def do_windows(windows):
    SCAN_DIR.mkdir(parents=True, exist_ok=True)
    for w in windows:
        label = w["label"]
        start = parse_time(w["start"])
        end = parse_time(w["end"])
        step = float(w.get("step", 1))
        tmp = tempfile.mkdtemp(prefix="film3-win-")
        try:
            files = extract_frames(tmp, start, end, step)
            per_sheet = GRID * GRID
            for n, offset in enumerate(range(0, len(files), per_sheet)):
                items = []
                for slot, path in enumerate(files[offset:offset + per_sheet]):
                    t = start + (offset + slot) * step
                    items.append((path, t, ""))
                make_sheet(items, SCAN_DIR / f"win-{label}-{n:02d}.jpg")
            print(f"window {label}: {len(files)} frames")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


def do_extract(picks):
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    report = []
    for pick in picks:
        t = parse_time(pick["time"])
        slug = pick["slug"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise SystemExit(f"bad slug: {slug!r}")
        name = f"{file_time(t)}_{slug}.jpg"
        out = FRAMES_DIR / name
        run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t:.2f}", "-i", str(FILM_MP4),
             "-frames:v", "1", "-vf", "scale=480:-2:flags=lanczos", "-q:v", "5", "-y", str(out)])
        if not out.exists() or out.stat().st_size < 1000:
            raise SystemExit(f"ffmpeg produced no frame for {pick!r}")
        report.append({"time": round(t, 2), "timeLabel": fmt_time(t),
                       "file": name, "bytes": out.stat().st_size})
        print("frame", name, out.stat().st_size)
    (FRAMES_DIR / "_extracted.json").write_text(json.dumps(report, indent=2))
    total = sum(r["bytes"] for r in report)
    print(f"extracted {len(report)} frames, {total / 1024:.0f} KB")


def do_process():
    """Crop browser screenshots of the 16:9 video canvas down to 480x270 frames."""
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    raw_files = sorted(RAW_DIR.glob("*.jpg")) if RAW_DIR.exists() else []
    if not raw_files:
        print("no raw screenshots to process")
        return
    report = []
    for raw in raw_files:
        with Image.open(raw) as im:
            im = im.convert("RGB")
            w, h = im.size
            frame_h = round(w * 9 / 16)
            if h < frame_h:
                raise SystemExit(f"{raw.name}: {w}x{h} is shorter than a 16:9 band")
            top = (h - frame_h) // 2
            frame = im.crop((0, top, w, top + frame_h))
            frame = frame.resize((480, 270), Image.LANCZOS)
        out = FRAMES_DIR / raw.name
        frame.save(out, quality=80, optimize=True)
        report.append({"file": raw.name, "bytes": out.stat().st_size})
        raw.unlink()
    try:
        RAW_DIR.rmdir()
    except OSError:
        pass
    (FRAMES_DIR / "_processed.json").write_text(json.dumps(report, indent=2))
    print(f"processed {len(report)} frames, {sum(r['bytes'] for r in report) / 1024:.0f} KB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", help="override _job.json mode")
    args = parser.parse_args()
    job = {}
    if JOB_FILE.exists():
        job = json.loads(JOB_FILE.read_text())
    mode = args.mode or job.get("mode", "noop")
    print("mode:", mode)
    if mode == "noop":
        return 0
    if mode == "process":
        do_process()
        return 0
    if mode == "extract":
        picks = job.get("picks")
        if not picks and PICKS_FILE.exists():
            picks = json.loads(PICKS_FILE.read_text()).get("picks", [])
        if not picks:
            raise SystemExit("no picks to extract")
        download()
        do_extract(picks)
        return 0
    if mode == "window":
        download()
        do_windows(job.get("windows", []))
        return 0
    if mode == "scan":
        download()
        do_scan(int(job.get("step", SCAN_STEP)))
        return 0
    raise SystemExit(f"unknown mode: {mode}")


if __name__ == "__main__":
    raise SystemExit(main())
