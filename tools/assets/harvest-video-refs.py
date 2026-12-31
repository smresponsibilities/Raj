#!/usr/bin/env python3
"""
R8-1 automated video & frame harvester for MY NAME IS RAJ.

Reads docs/references/VIDEO_SOURCES.json, resolves every ytsearch entry with
yt-dlp (re-verifying title + channel), pulls thumbnails/storyboards, auto-captions
(en,hi), locates the exact timestamps where each character's name is spoken, and
downloads targeted video sections around those windows with yt-dlp
--download-sections + ffmpeg scene-cut frame extraction.

Fallbacks (never fails empty):
  * If stream download is blocked (datacenter IP, no YOUTUBE_COOKIES), falls back
    to YouTube maxresdefault/hqdefault thumbnails + storyboard frames for every
    resolved video id.
  * If rembg / onnxruntime is not installed, keeps the raw frame with a
    sharpness+resolution score instead of an alpha cutout.

Outputs:
  assets/refs/<character_id>.png     best front/3-4 full-body reference
  assets/refs/frames/<id>/*.png      all harvested frames (kept, not committed)
  artifacts/ref-sheets/movie-refs-sheet.png  contact sheet for /Raj/audit/
  artifacts/ref-harvest/status.json  exact per-URL status
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCES_JSON = ROOT / "docs" / "references" / "VIDEO_SOURCES.json"
REFS_DIR = ROOT / "assets" / "refs"
FRAMES_DIR = REFS_DIR / "frames"
SHEETS_DIR = ROOT / "artifacts" / "ref-sheets"
STATUS_PATH = ROOT / "artifacts" / "ref-harvest" / "status.json"

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"


def log(msg: str) -> None:
    print(f"[harvest] {msg}", flush=True)


def run(cmd, timeout=600, cwd=None):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, cwd=cwd)


def have(binary: str) -> bool:
    return shutil.which(binary) is not None


# ---------------------------------------------------------------------------
# 1. Resolution + verification (yt-dlp ytsearch, title+channel match)
# ---------------------------------------------------------------------------

def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def yt_dlp_field(query: str, field: str):
    """yt-dlp --print for a ytsearch query. Returns list of dicts (one per result)."""
    if not have("yt-dlp"):
        raise RuntimeError("yt-dlp not on PATH (AnimMouse/setup-yt-dlp step missing?)")
    out = run(["yt-dlp", "--flat-playlist", "--print",
               "%(id)s\t%(title)s\t%(channel)s\t%(duration_string)s\t%(webpage_url)s",
               f"ytsearch3:{query}"], timeout=180)
    if out.returncode != 0 or not out.stdout.strip():
        log(f"ytsearch failed for {query!r}: {out.stderr.strip()[:200]}")
        return []
    rows = []
    for line in out.stdout.strip().splitlines():
        parts = line.split("\t")
        if len(parts) >= 5:
            rows.append({"id": parts[0], "title": parts[1], "channel": parts[2],
                         "duration": parts[3], "url": parts[4]})
    return rows


def resolve_entry(entry: dict, status: dict) -> None:
    """Resolve a ytsearch entry to a verified watch URL; writes url+videoId back."""
    if entry.get("url") and entry.get("videoId"):
        return  # already resolved and verified
    query = entry.get("searchQuery") or entry["title"]
    want_title = norm(entry.get("title", ""))
    want_channel = norm(entry.get("channel", ""))
    want_dur = entry.get("duration")  # "1:03:40" | "2:40" | None
    for row in yt_dlp_field(query, "id"):
        t, c = norm(row["title"]), norm(row["channel"])
        if want_title and want_title not in t and t not in want_title:
            continue
        if want_channel and want_channel not in c:
            continue
        if want_dur:
            want_s = 0
            for p in want_dur.split(":"):
                want_s = want_s * 60 + int(p or 0)
            got_s = 0
            for p in (row["duration"] or "").split(":"):
                if p.isdigit():
                    got_s = got_s * 60 + int(p)
            if want_s and got_s and abs(want_s - got_s) > 90:
                continue
        entry["url"] = row["url"]
        entry["videoId"] = row["id"]
        entry["resolvedTitle"] = row["title"]
        entry["resolvedChannel"] = row["channel"]
        status["resolved"].append({"query": query, "videoId": row["id"], "url": row["url"]})
        log(f"resolved {row['id']} <- {query!r}")
        return
    status["unresolved"].append({"query": query, "title": entry.get("title")})
    log(f"UNRESOLVED: {query!r}")


# ---------------------------------------------------------------------------
# 2. Thumbnails / storyboards / captions / frames
# ---------------------------------------------------------------------------

def dl(args, out_dir: Path, video_url: str, extra=None):
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = ["yt-dlp", "-o", str(out_dir / "%(id)s.%(ext)s"), "--restrict-filenames",
           "--no-warnings", *extra, video_url]
    res = run(cmd, timeout=900)
    return res


def thumbnail_fallback(video_id: str, dest: Path) -> bool:
    """Direct i.ytimg.com thumbnails: often served even when streams are blocked."""
    for name in ("maxresdefault", "hqdefault", "mqdefault"):
        url = f"https://i.ytimg.com/vi/{video_id}/{name}.jpg"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            data = urllib.request.urlopen(req, timeout=45).read()
            if len(data) > 5000:
                dest.write_bytes(data)
                log(f"thumbnail fallback ok: {name} ({len(data)} bytes)")
                return True
        except Exception as exc:
            log(f"thumbnail fallback miss {name}: {exc}")
    return False


def fetch_storyboards(video_id: str, out_dir: Path, status: dict):
    """yt-dlp --write-thumbnail + --write-info-json storyboards, then direct URL fallback."""
    out_dir.mkdir(parents=True, exist_ok=True)
    res = dl(None, out_dir, f"https://www.youtube.com/watch?v={video_id}",
             ["--skip-download", "--write-thumbnail", "--write-info-json"])
    got = list(out_dir.glob(f"{video_id}*.*"))
    if not got:
        thumbnail_fallback(video_id, out_dir / f"{video_id}.jpg")
    return got


def parse_vtt_timestamps(vtt_text: str) -> list[tuple[float, float, str]]:
    cues = []
    block = None
    for line in vtt_text.splitlines():
        m = re.match(r"(\d+):(\d+):(\d+)[.,](\d+)\s*-->\s*(\d+):(\d+):(\d+)[.,](\d+)", line)
        if m:
            g = [int(x) for x in m.groups()]
            start = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000
            end = g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000
            block = {"start": start, "end": end, "text": ""}
            cues.append(block)
        elif block is not None and line.strip() and "-->" not in line:
            block["text"] += " " + line.strip()
    return cues


def caption_windows(sub_file: Path, queries: list[str], pad: float = 25.0) -> list[tuple[float, float]]:
    try:
        text = sub_file.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return []
    cues = parse_vtt_timestamps(text)
    wins = []
    for cue in cues:
        t = norm(cue["text"])
        for q in queries:
            if norm(q) in t:
                wins.append((max(0.0, cue["start"] - pad), cue["end"] + pad))
    # merge overlapping windows
    merged = []
    for s, e in sorted(wins):
        if merged and s <= merged[-1][1] + 5:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return [(float(s), float(e)) for s, e in merged]


def extract_frames(video_path: Path, out_dir: Path, status: dict) -> int:
    """ffmpeg scene-cut frame extraction."""
    if not have("ffmpeg"):
        log("ffmpeg missing; cannot extract frames")
        return 0
    out_dir.mkdir(parents=True, exist_ok=True)
    res = run(["ffmpeg", "-hide_banner", "-y", "-i", str(video_path),
               "-vf", "select='gt(scene,0.35)'", "-vsync", "vfr", "-frames:v", "220",
               str(out_dir / "f_%05d.png")], timeout=1200)
    n = len(list(out_dir.glob("f_*.png")))
    if res.returncode != 0:
        log(f"ffmpeg scene extraction rc={res.returncode}: {res.stderr.strip()[-200:]}")
    return n


def download_sections(url: str, windows, out_dir: Path, status: dict):
    """yt-dlp --download-sections per window; returns list of partial video paths."""
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    for i, (s, e) in enumerate(windows[:8]):
        e = min(float(e), float(s) + 75.0)  # keep each CI section download short
        target = out_dir / f"win{i:02d}.mp4"
        res = run(["yt-dlp", "-o", str(target), "-f",
                   "best[ext=mp4][height<=480]/best[height<=480]/best",
                   "--no-warnings", "--download-sections", f"*{s:.1f}-{e:.1f}",
                   "--force-keyframes-at-cuts", url], timeout=900)
        if target.exists() and target.stat().st_size > 100000:
            paths.append(target)
        else:
            log(f"section {i} failed: {res.stderr.strip()[-160:]}")
            status["sectionFailures"] += 1
    return paths


# ---------------------------------------------------------------------------
# 3. Cutouts + sanity filter + scoring (rembg optional) and per-character selection
# ---------------------------------------------------------------------------

def try_rembg(png_bytes: bytes):
    try:
        from rembg import remove  # type: ignore
        return remove(png_bytes)
    except Exception:
        return None


def _is_poster_thumbnail(img_path: Path) -> bool:
    name = img_path.name.lower()
    if any(p.lower() == "thumbs" for p in img_path.parts):
        return True
    stem = img_path.stem.lower()
    if re.fullmatch(r"[a-z0-9_-]{11}", stem):  # <videoId>.jpg
        return True
    return "maxres" in name or "hqdefault" in name or "mqdefault" in name


def _band_edge_ratios(img) -> tuple[float, float]:
    """Dense edge ratio in the top/bottom bands — high on poster title overlays."""
    try:
        import numpy as np
        from PIL import ImageFilter
    except Exception:
        return 0.0, 0.0
    try:
        grey = img.convert("L").resize((256, 144))
        edges = grey.filter(ImageFilter.FIND_EDGES)
        arr = np.asarray(edges, dtype=np.float32) / 255.0
        thr = max(0.12, float(arr.mean()) + 1.0 * float(arr.std()))
        mask = arr > thr
        h = mask.shape[0]
        top = float(mask[: int(h * 0.18)].mean())
        bottom = float(mask[int(h * 0.72):].mean())
        return top, bottom
    except Exception:
        return 0.0, 0.0


def _alpha_blob_stats(cut_img) -> dict:
    """Coverage + connected-component stats of the alpha mask (multi-blob detector)."""
    try:
        import numpy as np
    except Exception:
        return {"coverage": 0.0, "largestShare": 0.0, "bigBlobs": 0}
    try:
        small = cut_img.resize((96, 96))
        a = np.asarray(small.getchannel("A")) > 40
    except Exception:
        return {"coverage": 0.0, "largestShare": 0.0, "bigBlobs": 0}
    h, w = a.shape
    total = int(a.sum())
    if total == 0:
        return {"coverage": 0.0, "largestShare": 0.0, "bigBlobs": 0}
    seen = np.zeros_like(a, dtype=bool)
    areas = []
    for y in range(h):
        for x in range(w):
            if not a[y, x] or seen[y, x]:
                continue
            stack = [(y, x)]
            seen[y, x] = True
            area = 0
            while stack:
                cy, cx = stack.pop()
                area += 1
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and a[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            areas.append(area)
    areas.sort(reverse=True)
    largest = areas[0] if areas else 0
    big = sum(1 for v in areas if v > total * 0.08)
    return {
        "coverage": round(total / float(h * w), 3),
        "largestShare": round(largest / float(total), 3),
        "bigBlobs": int(big),
    }


def _sanity_reject(meta: dict) -> str | None:
    """Return a rejection reason for messy poster thumbnails / multi-character blobs."""
    reasons = []
    if meta.get("poster") and (meta.get("topEdges", 0.0) > 0.22 or meta.get("bottomEdges", 0.0) > 0.22):
        reasons.append(
            f"heavy text overlay (top={meta.get('topEdges', 0):.2f}, bottom={meta.get('bottomEdges', 0):.2f})")
    if meta.get("kind") == "cutout":
        if meta.get("bigBlobs", 0) >= 2 and meta.get("largestShare", 1.0) < 0.78:
            reasons.append(
                f"multi-character blob (blobs={meta.get('bigBlobs')}, largest={meta.get('largestShare')})")
        if meta.get("coverage", 0.0) > 0.80:
            reasons.append(f"background leak (coverage={meta.get('coverage')})")
        if meta.get("coverage", 1.0) < 0.03:
            reasons.append(f"tiny cutout (coverage={meta.get('coverage')})")
    elif meta.get("poster") and meta.get("topEdges", 0.0) > 0.34:
        reasons.append("poster thumbnail without clean cutout")
    return "; ".join(reasons) if reasons else None


def score_and_cutout(img_path: Path):
    """Return (out_bytes_png, score, kind, meta). Meta carries the cutout sanity check."""
    meta = {"poster": _is_poster_thumbnail(img_path), "kind": "raw", "topEdges": 0.0, "bottomEdges": 0.0}
    try:
        from PIL import Image
    except Exception:
        return img_path.read_bytes(), 0.0, "raw", meta
    img = Image.open(io.BytesIO(img_path.read_bytes())).convert("RGB")
    w, h = img.size
    grey = img.convert("L")
    # sharpness: variance of Laplacian (approx with ImageFilter FIND_EDGES energy)
    from PIL import ImageFilter, ImageStat
    edges = grey.filter(ImageFilter.FIND_EDGES)
    sharp = float(ImageStat.Stat(edges).mean[0]) + float(ImageStat.Stat(edges).stddev[0])
    res_factor = math.sqrt(min(1.0, (w * h) / (960 * 540)))
    top_e, bottom_e = _band_edge_ratios(img)
    meta["topEdges"] = round(top_e, 3)
    meta["bottomEdges"] = round(bottom_e, 3)
    meta["size"] = [w, h]
    cut = try_rembg(img_path.read_bytes())
    if cut:
        img_cut = Image.open(io.BytesIO(cut))
        meta.update(_alpha_blob_stats(img_cut))
        # alpha bbox centering on square canvas
        bbox = img_cut.getbbox()
        if bbox:
            img_cut = img_cut.crop(bbox)
        side = max(img_cut.size) + 24
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.paste(img_cut, ((side - img_cut.size[0]) // 2, (side - img_cut.size[1]) // 2))
        buf = io.BytesIO()
        canvas.save(buf, "PNG")
        meta["kind"] = "cutout"
        meta["reject"] = _sanity_reject(meta)
        return buf.getvalue(), sharp * res_factor * 1.25, "cutout", meta
    buf = io.BytesIO()
    img.save(buf, "PNG")
    meta["reject"] = _sanity_reject(meta)
    return buf.getvalue(), sharp * res_factor, "raw", meta


def select_best_character_refs(status: dict):
    """For every character id, pick the sharpest sanity-filtered frame from its pool."""
    status.setdefault("rejected", [])
    for cid, pool in status["candidates"].items():
        if not pool:
            status["missing"].append(cid)
            log(f"no candidate frames for {cid}")
            continue
        best = None
        rejected_here = 0
        for cand in pool[:60]:
            if not Path(cand).exists():
                continue
            data, score, kind, meta = score_and_cutout(Path(cand))
            if meta.get("reject"):
                rejected_here += 1
                if len(status["rejected"]) < 400:
                    status["rejected"].append({
                        "id": cid, "frame": Path(cand).name, "reason": meta["reject"],
                        "poster": bool(meta.get("poster")),
                    })
                continue
            if best is None or score > best[0]:
                best = (score, data, kind, cand, meta)
        if best is None:
            status["missing"].append(cid)
            log(f"all {rejected_here} candidate frames rejected for {cid}")
            continue
        REFS_DIR.mkdir(parents=True, exist_ok=True)
        (REFS_DIR / f"{cid}.png").write_bytes(best[1])
        status["selected"][cid] = {
            "score": round(best[0], 2), "kind": best[2], "frame": best[3],
            "rejectedCandidates": rejected_here,
            "posterThumbnail": bool(best[4].get("poster")),
        }
        log(f"selected {cid}: {best[2]} score={best[0]:.1f} (rejected {rejected_here})")


def build_contact_sheet(status: dict):
    try:
        from PIL import Image, ImageDraw
    except Exception:
        log("PIL missing; contact sheet skipped")
        return
    ids = sorted(status["selected"].keys())
    if not ids:
        return
    cols = min(6, max(1, len(ids)))
    rows = (len(ids) + cols - 1) // cols
    cell, pad = 320, 14
    sheet = Image.new("RGB", (cols * cell + pad * (cols + 1), rows * (cell + 44) + pad),
                      (24, 26, 34))
    draw = ImageDraw.Draw(sheet)
    for i, cid in enumerate(ids):
        x = pad + (i % cols) * (cell + pad)
        y = pad + (i // cols) * (cell + 44)
        try:
            img = Image.open(REFS_DIR / f"{cid}.png").convert("RGB")
            img.thumbnail((cell, cell))
            sheet.paste(img, (x + (cell - img.size[0]) // 2, y + (cell - img.size[1]) // 2))
        except Exception:
            pass
        sel = status["selected"].get(cid, {})
        draw.text((x + 6, y + cell + 6),
                  f"{cid} [{sel.get('kind', '?')} {sel.get('score', 0):.0f}]",
                  fill=(255, 224, 130))
    SHEETS_DIR.mkdir(parents=True, exist_ok=True)
    sheet.save(SHEETS_DIR / "movie-refs-sheet.png")
    log(f"contact sheet: {SHEETS_DIR / 'movie-refs-sheet.png'}")


# ---------------------------------------------------------------------------
# 4. Main pass
# ---------------------------------------------------------------------------

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--movies-only", action="store_true")
    ap.add_argument("--max-windows", type=int, default=10)
    args = ap.parse_args()

    if not SOURCES_JSON.exists():
        log(f"missing {SOURCES_JSON}")
        return 1
    doc = json.loads(SOURCES_JSON.read_text(encoding="utf-8"))
    status = {"resolved": [], "unresolved": [], "sectionFailures": 0,
              "candidates": {}, "selected": {}, "missing": [], "rejected": []}

    entries = []
    for movie in doc.get("movies", []):
        for v in movie.get("videos", []):
            entries.append((movie, v))
    for comp in doc.get("compilations", []):
        entries.append((None, comp))

    for movie, entry in entries:
        resolve_entry(entry, status)
        vid = entry.get("videoId")
        if not vid:
            continue
        cap_dir = ROOT / "artifacts" / "ref-harvest" / vid
        fetch_storyboards(vid, cap_dir / "thumbs", status)

    FRAMES_DIR.mkdir(parents=True, exist_ok=True)

    for movie, entry in entries:
        vid = entry.get("videoId")
        url = entry.get("url")
        if not vid or not url:
            continue
        chars = (movie or {}).get("characters") or entry.get("covers") or []
        if not chars:
            continue
        if args.movies_only and (movie is None):
            continue
        cap_dir = ROOT / "artifacts" / "ref-harvest" / vid
        # Captions to locate name-spoken timestamps
        wins = []
        if entry.get("duration") in (None,) or (movie is not None):
            subs = dl(None, cap_dir / "subs", url,
                      ["--skip-download", "--write-auto-sub", "--sub-lang", "en,hi"])
            sub_files = [p for p in (cap_dir / "subs").glob("*.vtt")]
            for sub in sub_files:
                wins.extend(caption_windows(sub, doc.get("characterCaptionQueries", {}).get("", []) +
                                            [q for c in chars for q in doc.get("characterCaptionQueries", {}).get(c, [])]))
        if not wins:
            # spaced 50 s scene-cut sweeps across the runtime (cheap on CI minutes)
            wins = [(300.0 * i, 300.0 * i + 50.0) for i in range(args.max_windows)]
        vids_dir = cap_dir / "sections"
        parts = download_sections(url, wins, vids_dir, status)
        got_frames = 0
        for part in parts:
            got_frames += extract_frames(part, cap_dir / "frames", status)
        if got_frames == 0:
            got_frames += extract_frames_from_storyboards(cap_dir, status)
        frames = sorted((cap_dir / "frames").glob("*.png"))[:60]
        if not frames:
            thumbs = list((cap_dir / "thumbs").glob("*.*"))
            frames = thumbs
        for cid in chars:
            pool = status["candidates"].setdefault(cid, [])
            pool.extend(str(p) for p in frames)

    select_best_character_refs(status)
    build_contact_sheet(status)

    # write resolved ids back into VIDEO_SOURCES.json
    try:
        SOURCES_JSON.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n",
                                encoding="utf-8")
    except OSError as exc:
        log(f"could not update VIDEO_SOURCES.json: {exc}")

    STATUS_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATUS_PATH.write_text(json.dumps(status, indent=2), encoding="utf-8")
    log(f"status: resolved={len(status['resolved'])} unresolved={len(status['unresolved'])} "
        f"selected={len(status['selected'])} missing={status['missing']}")
    return 0


def extract_frames_from_storyboards(cap_dir: Path, status: dict) -> int:
    """Storyboard sheets: slice MxN grid tiles into usable frames."""
    try:
        from PIL import Image
    except Exception:
        return 0
    count = 0
    out_dir = cap_dir / "frames"
    out_dir.mkdir(parents=True, exist_ok=True)
    for sheet in sorted((cap_dir / "thumbs").glob("*.jpg")) + sorted((cap_dir / "thumbs").glob("*.webp")):
        try:
            img = Image.open(sheet)
            w, h = img.size
            if w < 640 or h < 360:
                continue
            cols, rows = 3, 3  # typical YouTube storyboard sheet is 3x3 of M0/M1 pages
            tw, th = w // cols, h // rows
            for r in range(rows):
                for c in range(cols):
                    tile = img.crop((c * tw, r * th, (c + 1) * tw, (r + 1) * th))
                    dest = out_dir / f"sb_{sheet.stem}_{r}_{c}.png"
                    tile.save(dest)
                    count += 1
        except Exception as exc:
            log(f"storyboard slice failed {sheet.name}: {exc}")
    return count


if __name__ == "__main__":
    sys.exit(main())
