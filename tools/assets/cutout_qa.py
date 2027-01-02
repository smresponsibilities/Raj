#!/usr/bin/env python3
"""
Automated Cutout & Pose Sanity Gate BEFORE spending TRELLIS.2 ZeroGPU quota (v4.1).
Rejects:
  - Blurry / dark / blown-out interiors (uses eroded alpha mask so sharp alpha
    silhouettes CANNOT spoof sharpness on a blurry cartoon frame!)
  - Cropped limbs (opaque alpha pixels hugging top/bottom/side edges)
  - Tiny specks (< 8% area) or unremoved full-frame poster blobs (> 82% area)
  - Extremely asymmetric poses that will fail A-pose auto-rigging in Blender

R14-1-T2 adds `score_frame()` for opaque film captures (no alpha cutout): it
scores interior sharpness, left/right silhouette symmetry and zero edge-clipping
on the central subject crop so the atlas can rank every character frame and pick
the cleanest references per character without removing backgrounds.

Usage:
    python cutout_qa.py assets/refs/raj.png
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from PIL import Image, ImageFilter


def evaluate_cutout(png_path: Path) -> dict:
    with Image.open(png_path) as raw:
        rgba = raw.convert("RGBA")
        w, h = rgba.size
        alpha = rgba.getchannel("A")
        bbox = alpha.getbbox()
        if bbox is None:
            return {"pass": False, "reasons": ["completely transparent image"], "metrics": {}}

        x0, y0, x1, y1 = bbox
        bw, bh = x1 - x0, y1 - y0
        alpha_pixels = list(alpha.getdata())
        fg_count = sum(1 for a in alpha_pixels if a > 24)
        coverage = fg_count / float(w * h)

        # Edge-touch check (detects cropped head/feet/arms or unremoved background)
        top_touch = any(alpha.getpixel((x, 0)) > 128 for x in range(w))
        bottom_touch = any(alpha.getpixel((x, h - 1)) > 128 for x in range(w))
        left_touch = any(alpha.getpixel((0, y)) > 128 for y in range(h))
        right_touch = any(alpha.getpixel((w - 1, y)) > 128 for y in range(h))
        edges_touched = sum([top_touch, bottom_touch, left_touch, right_touch])

        # Left-right horizontal symmetry of foreground silhouette inside bbox
        crop_a = alpha.crop(bbox).resize((64, 64))
        flipped = crop_a.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        a_bytes = list(crop_a.getdata())
        f_bytes = list(flipped.getdata())
        inter = sum(1 for a, b in zip(a_bytes, f_bytes) if a > 64 and b > 64)
        union = sum(1 for a, b in zip(a_bytes, f_bytes) if a > 64 or b > 64)
        symmetry = inter / float(max(1, union))

        # Interior-only sharpness (erode alpha by 5px on 192x192 crop so silhouette edge is excluded)
        crop_rgba = rgba.crop(bbox).resize((192, 192))
        eroded_alpha = crop_rgba.getchannel("A").filter(ImageFilter.MinFilter(size=7))
        bg = Image.new("RGBA", (192, 192), (128, 128, 128, 255))
        comp = Image.alpha_composite(bg, crop_rgba).convert("L")
        edges = comp.filter(ImageFilter.FIND_EDGES)

        eroded_bytes = list(eroded_alpha.getdata())
        edge_bytes = list(edges.getdata())
        comp_bytes = list(comp.getdata())
        interior_edges = [e for e, a in zip(edge_bytes, eroded_bytes) if a > 200]
        interior_luma = [v for v, a in zip(comp_bytes, eroded_bytes) if a > 200]

        if len(interior_edges) < 50:
            edge_var = 0.0
            mean_luma = 0.0
        else:
            mean_e = sum(interior_edges) / len(interior_edges)
            edge_var = sum((e - mean_e) ** 2 for e in interior_edges) / len(interior_edges)
            mean_luma = sum(interior_luma) / len(interior_luma)

        metrics = {
            "width": w,
            "height": h,
            "bbox": [x0, y0, x1, y1],
            "aspect_wh": round(bw / float(max(1, bh)), 3),
            "coverage": round(coverage, 4),
            "edges_touched": edges_touched,
            "symmetry_iou": round(symmetry, 3),
            "interior_sharpness_var": round(edge_var, 2),
            "interior_mean_luma": round(mean_luma, 1),
        }

        reasons = []
        if min(w, h) < 256:
            reasons.append(f"resolution too low ({w}x{h} < 256)")
        if coverage < 0.08:
            reasons.append(f"foreground too tiny ({coverage:.2%})")
        if coverage > 0.82:
            reasons.append(f"background not removed / poster blob ({coverage:.2%})")
        if edges_touched >= 3:
            reasons.append(f"character touches {edges_touched} borders (likely uncropped background or multi-char frame)")
        if top_touch and bottom_touch and coverage > 0.60:
            reasons.append("head and feet both clipped at frame border")
        if symmetry < 0.42:
            reasons.append(f"pose too asymmetric for A-pose auto-rig (symmetry IoU={symmetry:.2f} < 0.42)")
        if mean_luma < 16.0 or mean_luma > 245.0:
            reasons.append(f"bad exposure (mean interior luma={mean_luma:.1f})")
        if edge_var < 55.0:
            reasons.append(f"interior too blurry/flat (sharpness={edge_var:.1f} < 55)")

        return {"pass": len(reasons) == 0, "reasons": reasons, "metrics": metrics}


def score_frame(image_path: Path) -> dict:
    """R14-1-T2 score for an opaque film frame (0-100, higher is cleaner).

    Uses the exact same three quality ideas as `evaluate_cutout` but on the
    central subject window of a full film frame, since film captures keep their
    background:
      * interior sharpness  (variance of FIND_EDGES on the centre crop)
      * symmetry            (mirrored-luma correlation of the centre crop)
      * edge clipping       (foreground-band energy touching frame borders)
    plus exposure sanity. Returns `score` (0-100) and `metrics` so the atlas can
    rank references and log every score.
    """
    with Image.open(image_path) as raw:
        rgb = raw.convert("RGB")
        w, h = rgb.size
        # Central 64% window approximates the character block in a 16:9 cartoon frame.
        cw, ch = int(w * 0.64), int(h * 0.86)
        cx0 = (w - cw) // 2
        cy0 = (h - ch) // 2
        crop = rgb.crop((cx0, cy0, cx0 + cw, cy0 + ch)).resize((160, 160), Image.Resampling.BILINEAR)
        luma = crop.convert("L")

        edges = luma.filter(ImageFilter.FIND_EDGES)
        edge_bytes = list(edges.getdata())
        mean_e = sum(edge_bytes) / len(edge_bytes)
        sharpness = sum((e - mean_e) ** 2 for e in edge_bytes) / len(edge_bytes)

        luma_bytes = list(luma.getdata())
        mean_luma = sum(luma_bytes) / len(luma_bytes)
        # Symmetry: mean absolute horizontal mirror difference of the luma crop.
        diff = 0
        count = 0
        for y in range(160):
            row = y * 160
            for x in range(80):
                diff += abs(luma_bytes[row + x] - luma_bytes[row + (159 - x)])
                count += 1
        symmetry = 1.0 - (diff / float(max(1, count))) / 255.0

        # Edge clipping: fraction of border pixels carrying high-energy subject edges.
        border = []
        for x in range(0, w, max(1, w // 64)):
            border.append(rgb.getpixel((x, 0)))
        border_luma = [0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] for p in border]
        border_var = sum((v - sum(border_luma) / len(border_luma)) ** 2 for v in border_luma) / max(1, len(border_luma))
        # A uniform border (sky, dark cave) has near-zero variance; busy clipped
        # subjects touching the border raise it.
        edge_clipping = 1.0 if border_var < 900 else max(0.0, 1.0 - (border_var - 900) / 2400.0)

        exposure = 1.0
        if mean_luma < 22 or mean_luma > 238:
            exposure = 0.35
        elif mean_luma < 40 or mean_luma > 225:
            exposure = 0.7

        sharp_term = min(1.0, sharpness / 900.0)
        score = 100.0 * (
            0.45 * sharp_term
            + 0.25 * symmetry
            + 0.20 * edge_clipping
            + 0.10 * exposure
        )

        metrics = {
            "width": w,
            "height": h,
            "interior_sharpness_var": round(sharpness, 2),
            "symmetry_iou": round(symmetry, 4),
            "edge_clipping": round(edge_clipping, 4),
            "border_variance": round(border_var, 1),
            "interior_mean_luma": round(mean_luma, 1),
            "exposure": round(exposure, 2),
        }
        return {"pass": score >= 52.0, "score": round(score, 2), "metrics": metrics}


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python cutout_qa.py <cutout.png> [...]")
        return 1
    failed = 0
    for arg in sys.argv[1:]:
        res = evaluate_cutout(Path(arg))
        print(f"{arg}: {'PASS' if res['pass'] else 'FAIL'} -> {json.dumps(res)}")
        if not res["pass"]:
            failed += 1
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
