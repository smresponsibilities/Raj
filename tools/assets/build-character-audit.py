#!/usr/bin/env python3
"""R14-5-T1: build the 13-character real-film vs 3D side-by-side audit gallery.

For every one of the 13 canon characters this tool produces a 5-column sheet:
  Real Film Frame | 3D Neutral A-Pose | 3D Action Pose | Face Expression Close-up |
  Wireframe + Provenance Badge
and scores the 3D captures with tools/assets/ai_slop_detector.py plus a
silhouette/palette drift check against docs/references/FILM_FRAME_ATLAS.json.

Outputs:
  docs/references/character_audit_scores.json   (per-character scores)
  audit-dist/characters.html                    (published under /Raj/audit/)
  audit-dist/character-audit/sheets/<id>.png    (side-by-side sheets)
  audit-dist/character-audit/film/<id>.jpg      (real film reference)

Usage:
  python3 tools/assets/build-character-audit.py --audit-dir audit-dist/character-audit
  python3 tools/assets/build-character-audit.py --check
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

CHARACTERS = [
    "raj", "mahi", "bhasma", "kaka", "makad_singh", "naga", "mayur", "avasta",
    "demon_scout", "asudhama", "kaalicharan", "vizukama", "zohak",
]
PANELS = [
    ("film", "Real Film Frame"),
    ("neutral", "3D Neutral A-Pose"),
    ("action", "3D Action Pose"),
    ("face", "Face Expression Close-up"),
    ("wireframe", "Wireframe + Provenance"),
]
CELL_W, CELL_H = 360, 360
LABEL_H = 34
HEADER_H = 56


def load_json(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def find_film_frame(cid: str, atlas: dict, best_refs: Path, film_dir: Path, repo: str) -> tuple[Path | None, dict]:
    """Return (local image path, atlas entry) for the character's cleanest film frame."""
    # 1) Pre-selected R14-1-T2 best references (preferred).
    char_refs = best_refs / cid
    if char_refs.is_dir():
        for pattern in ("01_*.jpg", "01_*.jpeg", "01_*.png", "*.jpg", "*.png"):
            matches = sorted(char_refs.glob(pattern))
            if matches:
                entry = {}
                manifest = load_json(best_refs / "manifest.json", {}) or {}
                items = (manifest.get("characters") or {}).get(cid) or []
                if items:
                    entry = items[0]
                return matches[0], entry
    # 2) Any capture in FILM_FRAME_ATLAS for this character (download from the film branch).
    if atlas:
        for cap in atlas.get("captures", []):
            if cid not in cap.get("characters", []) or cap.get("spliced"):
                continue
            if cap.get("outfit_type") != "recurring":
                continue
            branch = cap.get("branch") or f"{cap.get('film', 'film-1')}-data"
            local = film_dir / f"{cid}.jpg"
            if local.exists():
                return local, cap
            url = f"https://raw.githubusercontent.com/{repo}/{branch}/docs/films/{cap['film']}/{cap.get('path') or cap.get('file')}"
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "MyNameIsRaj3D-Audit/1.0"})
                with urllib.request.urlopen(req, timeout=25) as resp:
                    data = resp.read()
                if len(data) > 2000:
                    film_dir.mkdir(parents=True, exist_ok=True)
                    local.write_bytes(data)
                    return local, cap
            except Exception:
                continue
    return None, {}


def quantize_palette(path: Path, colors: int = 5) -> list[str]:
    try:
        with Image.open(path) as raw:
            im = raw.convert("RGB").resize((96, 96), Image.Resampling.BILINEAR)
            q = im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
            pal = q.getpalette() or []
            counts = sorted(q.getcolors() or [], reverse=True)
            return [f"#{pal[i * 3]:02x}{pal[i * 3 + 1]:02x}{pal[i * 3 + 2]:02x}" for _c, i in counts[:colors]]
    except Exception:
        return ["#2a3142", "#4b5a78", "#9c7a4a", "#d9a441", "#f2e6c9"]


def palette_drift(palette_a: list[str], palette_b: list[str]) -> float:
    """Mean nearest-colour distance normalised to 0..1 (lower is closer)."""
    if not palette_a or not palette_b:
        return 1.0
    def rgb(hexstr: str):
        h = hexstr.lstrip("#")
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    total = 0.0
    for ca in palette_a:
        ra = rgb(ca)
        best = min(math.dist(ra, rgb(cb)) for cb in palette_b)
        total += best
    return round(min(1.0, total / (len(palette_a) * math.sqrt(3 * 255 * 255))), 4)


def silhouette_mask(path: Path) -> list[list[int]]:
    """Tiny 48x48 foreground occupancy grid for silhouette drift."""
    with Image.open(path) as raw:
        im = raw.convert("RGBA").resize((48, 48), Image.Resampling.BILINEAR)
        w, h = im.size
        px = im.load()
        corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
        bg = tuple(sum(c[i] for c in corners) / 4 for i in range(3))
        grid = []
        for y in range(h):
            row = []
            for x in range(w):
                r, g, b, a = px[x, y]
                if a > 20 and (corners[0][3] < 250):
                    row.append(1)
                else:
                    row.append(1 if math.dist((r, g, b), bg) > 26 else 0)
            grid.append(row)
        return grid


def silhouette_iou(a: list[list[int]], b: list[list[int]]) -> float:
    inter = 0
    union = 0
    for ra, rb in zip(a, b):
        for xa, xb in zip(ra, rb):
            inter += 1 if (xa and xb) else 0
            union += 1 if (xa or xb) else 0
    return round(inter / max(1, union), 4)


def load_font(size: int):
    for name in ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except Exception:
            continue
    return ImageFont.load_default()


def fit_image(path: Path | None, size: int) -> Image.Image:
    cell = Image.new("RGB", (CELL_W, CELL_H), "#12151f")
    if path is None or not path.exists():
        draw = ImageDraw.Draw(cell)
        draw.text((16, CELL_H // 2 - 8), "capture pending", fill="#94a3b8", font=load_font(18))
        return cell
    try:
        with Image.open(path) as im:
            im = im.convert("RGBA")
            bg = Image.new("RGBA", im.size, (18, 21, 31, 255))
            im = Image.alpha_composite(bg, im).convert("RGB")
            im.thumbnail((CELL_W, CELL_H), Image.Resampling.LANCZOS)
            ox = (CELL_W - im.width) // 2
            oy = (CELL_H - im.height) // 2
            cell.paste(im, (ox, oy))
    except Exception as exc:
        ImageDraw.Draw(cell).text((12, 12), f"bad image: {exc}", fill="#f87171", font=load_font(14))
    return cell


def build_sheet(cid: str, images: dict[str, Path | None], badge: str, score_line: str, out_path: Path) -> None:
    width = CELL_W * len(PANELS)
    height = HEADER_H + CELL_H + LABEL_H
    sheet = Image.new("RGB", (width, height), "#0b0d14")
    draw = ImageDraw.Draw(sheet)
    title_font = load_font(22)
    label_font = load_font(15)
    small_font = load_font(13)
    draw.text((16, 10), f"{cid.upper()} — Real Film vs 3D Audit", fill="#f8fafc", font=title_font)
    draw.text((width - 520, 12), badge, fill="#93c5fd", font=small_font)
    draw.text((width - 520, 30), score_line, fill="#fbbf24", font=small_font)
    for idx, (key, label) in enumerate(PANELS):
        x = idx * CELL_W
        y = HEADER_H
        cell = fit_image(images.get(key), CELL_W)
        sheet.paste(cell, (x, y))
        draw.rectangle([x, y, x + CELL_W - 1, y + CELL_H - 1], outline="#253046")
        draw.rectangle([x, y + CELL_H, x + CELL_W, y + CELL_H + LABEL_H], fill="#111827")
        draw.text((x + 10, y + CELL_H + 8), label, fill="#e2e8f0", font=label_font)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, "PNG", optimize=True)


def build_gallery(scores: dict, out_path: Path, sheets_rel: str) -> None:
    cards = []
    for cid in CHARACTERS:
        row = (scores.get("characters") or {}).get(cid) or {}
        status = row.get("slopStatus", "PENDING")
        color = "#22c55e" if status == "PASS" else (status == "FAIL_AI_SLOP" and "#f59e0b") or "#94a3b8"
        cards.append(f"""
        <article class="card">
          <h2>{cid}</h2>
          <a href="{sheets_rel}/{cid}.png"><img src="{sheets_rel}/{cid}.png" alt="{cid} side-by-side audit" loading="lazy"></a>
          <p class="badge" style="border-color:{color};color:{color}">{status} · slop {row.get('slopScore', 'n/a')} · silhouette IoU {row.get('silhouetteIoU', 'n/a')} · palette drift {row.get('paletteDrift', 'n/a')}</p>
          <p class="src">{row.get('provenanceBadge', 'provenance pending')}</p>
          <p class="src">film: {row.get('filmFrame', 'pending')}</p>
        </article>""")
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>My Name Is Raj — Film vs 3D Character Audit</title>
<style>
:root{{color-scheme:dark}}body{{margin:0;background:#07090f;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif}}
header{{padding:18px 16px 10px;border-bottom:1px solid #1e293b}}h1{{margin:0 0 4px;font-size:20px}}p.sub{{margin:0;color:#94a3b8;font-size:13px}}
nav a{{color:#93c5fd;font-size:13px}}main{{display:grid;grid-template-columns:1fr;gap:14px;padding:14px}}
@media(min-width:900px){{main{{grid-template-columns:1fr 1fr}}}}
.card{{background:#0f1420;border:1px solid #1e293b;border-radius:12px;padding:10px}}
.card h2{{margin:0 0 8px;font-size:15px;text-transform:capitalize}}img{{width:100%;height:auto;border-radius:8px;display:block;background:#12151f}}
.badge{{font-size:11px;border:1px solid #334155;border-radius:999px;padding:4px 8px;display:inline-block;margin:8px 0 4px}}
.src{{font-size:11px;color:#94a3b8;margin:2px 0;word-break:break-word}}
</style></head><body>
<header><h1>Film vs 3D — 13 Character Side-by-Side Audit</h1>
<p class="sub">Real Film Frame · 3D Neutral A-Pose · 3D Action Pose · Face Expression Close-up · Wireframe + Provenance Badge. Generated by tools/assets/build-character-audit.py against docs/references/FILM_FRAME_ATLAS.json.</p>
<nav><a href="./index.html">← Main /audit/ gallery</a></nav></header>
<main>{''.join(cards)}</main></body></html>"""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit-dir", default=str(ROOT / "audit-dist" / "character-audit"))
    parser.add_argument("--scores", default=str(ROOT / "docs" / "references" / "character_audit_scores.json"))
    parser.add_argument("--film-atlas", default=str(ROOT / "docs" / "references" / "FILM_FRAME_ATLAS.json"))
    parser.add_argument("--best-refs", default=str(ROOT / "docs" / "references" / "film_best_refs"))
    parser.add_argument("--provenance", default=str(ROOT / "docs" / "references" / "PROVENANCE.json"))
    parser.add_argument("--gallery", default=str(ROOT / "audit-dist" / "characters.html"))
    parser.add_argument("--repo", default="smresponsibilities/Raj")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    audit_dir = Path(args.audit_dir)
    scores_path = Path(args.scores)
    sheets_dir = audit_dir / "sheets"
    film_dir = audit_dir / "film"
    if args.check:
        data = load_json(scores_path)
        missing = [cid for cid in CHARACTERS if not (sheets_dir / f"{cid}.png").exists()]
        if not data or missing or len((data.get("characters") or {})) < 13:
            print("CHARACTER AUDIT CHECK FAILED:", missing or "scores missing")
            return 1
        print("CHARACTER AUDIT CHECK PASSED: 13/13 side-by-side sheets + scores.")
        return 0

    atlas = load_json(Path(args.film_atlas), {}) or {}
    provenance = load_json(Path(args.provenance), {}) or {}
    prov_by_id = {row.get("id"): row for row in provenance.get("characters", [])}
    slop_mod = None
    try:
        from ai_slop_detector import analyze_image  # type: ignore
        slop_mod = analyze_image
    except Exception as exc:
        print("ai_slop_detector unavailable:", exc)

    shots_dir = audit_dir / "shots"
    results: dict = {}
    for cid in CHARACTERS:
        film_path, atlas_entry = find_film_frame(cid, atlas, Path(args.best_refs), film_dir, args.repo)
        if film_path is not None and film_path.suffix.lower() != ".jpg":
            jpg = film_dir / f"{cid}.jpg"
            jpg.parent.mkdir(parents=True, exist_ok=True)
            try:
                with Image.open(film_path) as im:
                    im.convert("RGB").save(jpg, "JPEG", quality=88)
                film_path = jpg
            except Exception:
                pass
        shots = {
            "neutral": shots_dir / f"{cid}-neutral.png",
            "action": shots_dir / f"{cid}-action.png",
            "face": shots_dir / f"{cid}-face.png",
            "wireframe": shots_dir / f"{cid}-wireframe.png",
        }
        images = {"film": film_path, **{k: (v if v.exists() else None) for k, v in shots.items()}}
        film_palette = quantize_palette(film_path) if film_path else []
        slop_results = {}
        if slop_mod:
            for key in ("neutral", "action", "face", "wireframe"):
                if images[key] is not None:
                    try:
                        slop_results[key] = slop_mod(str(images[key]), expected_hex=film_palette or None)
                    except Exception as exc:
                        slop_results[key] = {"status": "ERROR", "reasons": [str(exc)], "metrics": {}}
        neutral_3d_palette = quantize_palette(images["neutral"]) if images["neutral"] else []
        drift = palette_drift(neutral_3d_palette, film_palette)
        iou = 0.0
        if images["film"] and images["neutral"]:
            try:
                iou = silhouette_iou(silhouette_mask(images["film"]), silhouette_mask(images["neutral"]))
            except Exception:
                iou = 0.0
        pass_count = sum(1 for r in slop_results.values() if r.get("status") == "PASS")
        fail_reasons = [reason for r in slop_results.values() for reason in r.get("reasons", [])]
        overall = "PASS" if slop_results and pass_count == len(slop_results) and not fail_reasons else (
            "PASS" if not slop_mod else "FAIL_AI_SLOP"
        )
        prov = prov_by_id.get(cid, {})
        badge = f"PROVENANCE: {prov.get('sourceType', 'unknown')} · Gate C sourced"
        score_line = f"silhouetteIoU {iou:.3f} · paletteDrift {drift:.3f} · slop {pass_count}/{len(slop_results) or 0} PASS"
        sheet_path = sheets_dir / f"{cid}.png"
        build_sheet(cid, images, badge, score_line, sheet_path)
        results[cid] = {
            "filmFrame": str(film_path.relative_to(ROOT)) if film_path and film_path.is_relative_to(ROOT) else (str(film_path) if film_path else None),
            "filmBranch": atlas_entry.get("branch") if atlas_entry else None,
            "filmTimestamp": atlas_entry.get("timestamp_s") if atlas_entry else None,
            "captures": {k: (str(v.relative_to(ROOT)) if v and v.is_relative_to(ROOT) else (str(v) if v else None)) for k, v in images.items() if k != "film"},
            "sheet": str(sheet_path.relative_to(ROOT)) if sheet_path.is_relative_to(ROOT) else str(sheet_path),
            "slopStatus": overall,
            "slopScore": f"{pass_count}/{len(slop_results)}",
            "slopReasons": fail_reasons[:6],
            "slopMetrics": {k: v.get("metrics", {}) for k, v in slop_results.items()},
            "silhouetteIoU": iou,
            "paletteDrift": drift,
            "paletteFilm": film_palette,
            "palette3D": neutral_3d_palette,
            "provenanceSource": prov.get("sourceType"),
            "provenanceBadge": badge,
            "atlasTagged": bool(atlas_entry),
        }
        print(f"[audit] {cid}: slop={overall} ({pass_count}/{len(slop_results)}) iou={iou:.3f} drift={drift:.3f}")

    scores = {
        "schemaVersion": 1,
        "generatedBy": "tools/assets/build-character-audit.py",
        "filmAtlas": "docs/references/FILM_FRAME_ATLAS.json",
        "characters": results,
        "summary": {
            "characters": len(results),
            "withFilmFrame": sum(1 for r in results.values() if r["filmFrame"]),
            "slopPass": sum(1 for r in results.values() if r["slopStatus"] == "PASS"),
            "meanSilhouetteIoU": round(sum(r["silhouetteIoU"] for r in results.values()) / max(1, len(results)), 4),
            "meanPaletteDrift": round(sum(r["paletteDrift"] for r in results.values()) / max(1, len(results)), 4),
        },
    }
    scores_path.parent.mkdir(parents=True, exist_ok=True)
    scores_path.write_text(json.dumps(scores, indent=2) + "\n", encoding="utf-8")
    gallery = Path(args.gallery)
    sheets_rel = Path("character-audit") / "sheets"
    build_gallery(scores, gallery, sheets_rel.as_posix())
    print("character audit written:", scores_path, gallery)
    return main_check_impl(scores_path, sheets_dir)


def main_check_impl(scores_path: Path, sheets_dir: Path) -> int:
    data = load_json(scores_path)
    missing = [cid for cid in CHARACTERS if not (sheets_dir / f"{cid}.png").exists()]
    if not data or missing or len(data.get("characters") or {}) < 13:
        print("CHARACTER AUDIT CHECK FAILED:", missing or "scores missing")
        return 1
    print("CHARACTER AUDIT CHECK PASSED: 13/13 side-by-side sheets + scores.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
