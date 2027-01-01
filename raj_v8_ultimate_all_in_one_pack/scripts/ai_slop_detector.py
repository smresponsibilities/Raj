#!/usr/bin/env python3
"""
AI Slop Visual Forensics Detector for My Name Is Raj 3D / 2D Assets.

Detects measurable AI-slop signatures that diverge from real Phoebus Animation
and Swooper Animation frames:
  1. Heavy uniform pure-black coloring-book outline ratio (vs lineless/tinted cel)
  2. Warm beige/parchment AI-sheet background cast
  3. Muddy pillow-gradient entropy (vs clean 2-tone flat cel blocks)
  4. Hex palette drift against verified show frame colors
"""
import argparse
import json
import math
import os
import sys
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageFilter


def hex_to_rgb(h: str) -> Tuple[int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def analyze_image(path: str, expected_hex: List[str] = None) -> Dict:
    img = Image.open(path).convert("RGBA")
    arr = np.array(img, dtype=np.float32)
    rgb = arr[:, :, :3]
    alpha = arr[:, :, 3]

    # Sample border corners for parchment/beige cast detection
    h, w, _ = rgb.shape
    pad = max(8, min(h, w) // 25)
    corners = np.concatenate([
        rgb[:pad, :pad].reshape(-1, 3),
        rgb[:pad, -pad:].reshape(-1, 3),
        rgb[-pad:, :pad].reshape(-1, 3),
        rgb[-pad:, -pad:].reshape(-1, 3),
    ], axis=0)
    bg_rgb = corners.mean(axis=0)
    # Classic AI sheet tint: bright background with R > B + 6 and G > B + 4
    is_bright_bg = bool(bg_rgb.mean() > 210)
    warm_parchment_delta = float(((bg_rgb[0] + bg_rgb[1]) * 0.5) - bg_rgb[2])
    parchment_cast_flag = bool(is_bright_bg and warm_parchment_delta > 4.5)

    # Foreground mask: either alpha > 20 or significantly different from corner bg
    if (alpha < 250).mean() > 0.05:
        fg_mask = alpha > 20
    else:
        bg_dist = np.linalg.norm(rgb - bg_rgb[None, None, :], axis=2)
        fg_mask = bg_dist > 22.0

    fg_count = int(fg_mask.sum())
    if fg_count < 100:
        return {
            "path": path,
            "status": "FAIL",
            "reasons": ["EMPTY_OR_BLANK_IMAGE"],
            "metrics": {"fg_pixels": fg_count},
        }

    fg_rgb = rgb[fg_mask]

    # 1. Pure-black outline / hatching ratio inside foreground
    # Pure black ink: R,G,B < 32
    pure_black = ((fg_rgb[:, 0] < 32) & (fg_rgb[:, 1] < 32) & (fg_rgb[:, 2] < 32)).mean()
    # Edge-localized dark pixels (coloring-book lines)
    gray = np.array(img.convert("L"), dtype=np.float32)
    edges = np.array(img.convert("L").filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(3)), dtype=np.float32)
    strong_edges = (edges > 45) & fg_mask
    dark_on_edges = float(((gray < 48) & strong_edges).sum() / max(1, strong_edges.sum()))

    # 2. Color flatness / cel-step ratio:
    # Quantize RGB into 16-step bins and measure how concentrated top-12 colors are.
    # Clean Phoebus flat cel art has high concentration (>0.55); muddy painterly/pillow AI shading is low (<0.38).
    q = (fg_rgb // 16).astype(np.int32)
    keys = q[:, 0] * 256 + q[:, 1] * 16 + q[:, 2]
    _, counts = np.unique(keys, return_counts=True)
    counts_sorted = np.sort(counts)[::-1]
    top12_flatness = float(counts_sorted[:12].sum() / max(1, fg_count))

    # 3. Palette match score (optional expected hex list)
    palette_match = None
    if expected_hex:
        sample = fg_rgb[:: max(1, len(fg_rgb) // 4000)]
        hits = []
        for hx in expected_hex:
            target = np.array(hex_to_rgb(hx), dtype=np.float32)
            dists = np.linalg.norm(sample - target[None, :], axis=1)
            # Fraction of foreground within Euclidean RGB distance 55
            hits.append(float((dists < 55.0).mean()))
        matched_colors = sum(1 for v in hits if v >= 0.015)
        palette_match = {
            "matched_count": matched_colors,
            "total_expected": len(expected_hex),
            "per_color_coverage": {hx: round(v, 4) for hx, v in zip(expected_hex, hits)},
        }

    reasons = []
    if dark_on_edges > 0.35 and pure_black > 0.06:
        reasons.append(f"HEAVY_BLACK_OUTLINE_SLOP (dark_on_edges={dark_on_edges:.2f}, pure_black={pure_black:.2f})")
    if parchment_cast_flag:
        reasons.append(f"WARM_PARCHMENT_AI_CAST (bg_rgb={bg_rgb.round(1).tolist()}, delta={warm_parchment_delta:.1f})")
    if top12_flatness < 0.36:
        reasons.append(f"PAINTERLY_PILLOW_SHADING_SLOP (top12_flatness={top12_flatness:.2f} < 0.36)")
    if palette_match and palette_match["matched_count"] < max(2, len(expected_hex) // 2):
        reasons.append(f"PALETTE_DRIFT ({palette_match['matched_count']}/{palette_match['total_expected']} show colors present)")

    return {
        "path": path,
        "status": "PASS" if not reasons else "FAIL_AI_SLOP",
        "reasons": reasons,
        "metrics": {
            "fg_pixels": fg_count,
            "bg_rgb": [round(float(x), 1) for x in bg_rgb],
            "warm_parchment_delta": round(warm_parchment_delta, 2),
            "pure_black_fg_ratio": round(float(pure_black), 4),
            "dark_on_edges_ratio": round(dark_on_edges, 4),
            "top12_cel_flatness": round(top12_flatness, 4),
            "palette_match": palette_match,
        },
    }


def main():
    ap = argparse.ArgumentParser(description="Detect AI slop signatures vs Phoebus Animation flat cel style")
    ap.add_argument("images", nargs="+", help="PNG/JPG image path(s)")
    ap.add_argument("--spec", default=None, help="Path to SIDE_BY_SIDE_VERIFICATION_MATRIX.json")
    ap.add_argument("--asset-id", default=None, help="Asset ID for palette check")
    args = ap.parse_args()

    expected_hex = None
    if args.spec and args.asset_id and os.path.exists(args.spec):
        with open(args.spec, "r", encoding="utf-8") as f:
            data = json.load(f)
        for c in data.get("characters", []):
            if c["asset_id"] == args.asset_id:
                expected_hex = c["real_show_visual_spec"].get("palette_hex")
                break

    results = [analyze_image(p, expected_hex=expected_hex) for p in args.images]
    print(json.dumps(results, indent=2))
    if any(r["status"] != "PASS" for r in results):
        sys.exit(1)


if __name__ == "__main__":
    main()
