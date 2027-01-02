#!/usr/bin/env python3
"""R14-1-T2: build the structured 5-film visual atlas and best-frame references.

Reads every film branch's harvested metadata (`docs/films/film-N/film.json`, plus
`frames-catalog.json` for Film 4's dense 3 s grid) and writes:

  docs/references/FILM_FRAME_ATLAS.json
      One entry per capture across all five films, tagged with:
        film, file, branch, timestamp_s, characters[], outfit_type
        (recurring|temporary), angle (front|3q|side|back|action), vfx_type,
        arena, spliced, topic

  docs/references/film_best_refs/
      Top 3 clean reference frames per character (13 canon characters) scored
      with `cutout_qa.score_frame()` (interior sharpness, symmetry, zero
      edge-clipping) + top 5 environment / lighting palettes per film
      (`palettes-film-N.json` + `palette-film-N.png` swatch strip) +
      `manifest.json` with every score and provenance.

Run from the repo root with all five film branches checked out under one
directory (e.g. `.film-data/film-1 ... .film-data/film-5`), or point
`--film-root` at `docs/films` when the metadata is present locally.

Usage:
  python3 tools/assets/build-film-atlas.py --film-root .film-data
  python3 tools/assets/build-film-atlas.py --check   # validate committed atlas
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from cutout_qa import score_frame  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FILM_IDS = ["film-1", "film-2", "film-3", "film-4", "film-5"]
BRANCHES = {f"film-{n}": f"film-{n}-data" for n in range(1, 6)}
CANON_IDS = [
    "raj", "mahi", "bhasma", "kaka", "makad_singh", "naga", "mayur", "avasta",
    "demon_scout", "asudhama", "kaalicharan", "vizukama", "zohak",
]
SUPPORTING_IDS = {
    "meera", "bala", "roshan", "rishi_satya_vachan", "bakra", "aflatoon",
    "gypsy_sorceress", "nidrasur", "netran", "maara", "yakshi", "jackal_guard",
    "corrupted_shadow_avatar", "ret_danav", "blood_imp", "arena_ogre",
    "ghoul_crone", "giant_ogre", "stone_guardian", "sea_demon", "sea_serpent",
    "dragon", "demon_riders", "sukhi", "dukhi", "guru", "dr_jung", "kanika",
}
CHARACTER_ALIASES = {
    "roshan_dad": "roshan",
    "white_coat_scientist": "dr_jung",
    "clay_demons": "ret_danav",
    "clay_demon": "ret_danav",
    "demon_riders": "demon_riders",
    "corrupted_shadow_avatar": "corrupted_shadow_avatar",
    "jackal_guard": "jackal_guard",
    "sea_demon": "sea_demon",
    "sea_serpent": "sea_serpent",
    "maharshi_sage": "rishi_satya_vachan",
    "maharshi_sage_white": "rishi_satya_vachan",
    "rishi": "rishi_satya_vachan",
    "gypsy_sorceress": "gypsy_sorceress",
    "aflatoon": "aflatoon",
    "ghoul_crone": "ghoul_crone",
    "arena_ogre": "arena_ogre",
    "giant_ogre": "giant_ogre",
    "stone_guardian": "stone_guardian",
    "village_headman": "roshan",
    "villagers": "villagers",
}
TEMPORARY_CHARACTERS = {
    "meera", "bala", "roshan", "rishi_satya_vachan", "bakra", "aflatoon",
    "gypsy_sorceress", "nidrasur", "netran", "maara", "yakshi", "jackal_guard",
    "corrupted_shadow_avatar", "ret_danav", "blood_imp", "arena_ogre",
    "ghoul_crone", "giant_ogre", "stone_guardian", "sea_demon", "sea_serpent",
    "dragon", "demon_riders", "sukhi", "dukhi", "guru", "dr_jung", "kanika",
    "villagers",
}
TEMPORARY_KEYWORDS = [
    "disguise", "old woman", "granny", "rower", "human raj", "civilian",
    "street clothes", "delivery man", "title montage", "credits",
]
SPLICE_WINDOW_FILM_3 = (25 * 60 + 52, 45 * 60 + 15)
SPLICE_ORIGINAL_HINTS = ["original snippet", "not foreign", "original-film"]
NOT_SPLICED_HINTS = ["resume", "spliced-foreign", "foreign"]

VFX_RULES = [
    ("transformation", ["yantra", "transform", "wheel", "wipe", "silhouette", "emblem", "crest buckle"]),
    ("petrify", ["petrif", "stone statue", "turns grey", "stone-grey"]),
    ("blood", ["blood", "blood-imp", "blood imp"]),
    ("fire", ["fire", "flame", "ember", "burn", "molten", "eruption", "volcanic"]),
    ("beam", ["beam", "hyper beam", "purifying", "laser", "staff blast"]),
    ("lightning", ["lightning", "thunder", "electric"]),
    ("crystal", ["crystal", "sanctum", "monolith", "faceted"]),
    ("portal", ["portal", "vortex", "spiral", "sleep-flute", "sleep spell", "nightmare portal"]),
    ("smoke", ["smoke", "mist", "fog", "shadow claw", "shadow smoke"]),
    ("water", ["water", "ocean", "lake", "sea", "underwater", "backwater", "rain"]),
    ("web", ["web", "cocoon"]),
    ("feather", ["feather", "plume", "fan tail", "peacock"]),
    ("impact", ["explosion", "impact", "shockwave", "clash", "punch", "slash", "burst"]),
    ("energy", ["glow", "aura", "energy", "magic", "orb", "radiant"]),
]
ANGLE_RULES = [
    ("back", ["back view", "from behind", "back-to", "back to", "behind", "back of"]),
    ("side", ["profile", "side view", "side-on", "in profile"]),
    ("action", [
        "action", "punch", "dash", "leap", "leaping", "attack", "fight", "battle",
        "flying", "flight", "dive", "diving", "running", "run", "strike", "striking",
        "blast", "charge", "charging", "beam", "jump", "landing", "swing", "kick",
        "throw", "throwing", "clash", "grapple", "roar", "spin", "swirl", "flies",
    ]),
    ("front", [
        "front", "frontal", "close-up", "closeup", "face", "portrait", "head",
        "eyes", "reveal", "facing", "bust", "title card", "logo", "mugshot",
    ]),
    ("3q", ["three-quarter", "3/4", "3q", "two-shot", "over-the-shoulder", "ots", "turn", "angle"]),
]
ARENA_RULES = [
    ("pali_nagar_mela", ["funfair", "mela", "circus", "fairground", "ferris", "magic-show", "pavilion", "tent"]),
    ("asudhama_cave_shrine", ["cave", "shrine niche", "throne hall", "hexagonal"]),
    ("pali_nagar_home", ["bedroom", "home", "living room", "apartment", "sofa", "doorway", "street"]),
    ("desert_oasis", ["desert", "oasis", "dune", "sand"]),
    ("kerala_backwaters", ["backwater", "kerala", "lagoon", "houseboat", "shikara"]),
    ("karna_kavach_temple", ["kavach", "karna", "temple", "spire"]),
    ("divine_belt_arena", ["divine belt", "game arena", "colosseum", "arcade", "corridor", "dungeon", "furnace", "portal hall", "game menu", "laptop screen"]),
    ("nightmare_realm", ["nightmare", "sleep spiral", "sleep vortex", "dream", "twisted forest", "spire plain"]),
    ("vizzukama_fortress", ["vizzukama fortress", "fortress", "citadel", "colonnade", "pink palace", "lake", "pillar above lake", "island"]),
    ("mystic_forest", ["canyon", "mystic forest", "forest", "glade", "autumn", "jungle"]),
    ("nimti_fort", ["nimti", "pyramid", "egyptian", "throne room", "golden fort", "golden temple", "fort"]),
    ("crystal_astral_sanctum", ["crystal astral", "crystal sanctum", "crystal hall", "crystal cavern", "crystal-lit", "crystal blue", "blue crystal"]),
    ("kaalicharan_lava_realm", ["lava", "kaalicharan", "demon realm", "red demon"]),
    ("demon_fortress", ["mansion", "demon fortress", "cauldron", "feast", "dungeon cage", "ruined tower"]),
    ("ocean_lake_voyage", ["ocean", "lake", "boat", "sea demon", "misty lake", "island fortress", "coast", "voyage"]),
]


def parse_time(value) -> float | None:
    if isinstance(value, (int, float)):
        return float(value)
    if not isinstance(value, str):
        return None
    s = value.strip()
    if not s:
        return None
    parts = s.split(":")
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
        if len(parts) == 2:
            return int(parts[0]) * 60 + float(parts[1])
        return float(s)
    except ValueError:
        return None


def norm_characters(raw) -> list[str]:
    out: list[str] = []
    for item in raw or []:
        if not isinstance(item, str):
            continue
        key = item.strip().lower().replace(" ", "_")
        key = CHARACTER_ALIASES.get(key, key)
        if key not in out:
            out.append(key)
    return out


def classify_angle(text: str) -> str:
    lower = text.lower()
    for angle, words in ANGLE_RULES:
        if any(w in lower for w in words):
            return angle
    return "3q"


def classify_vfx(text: str) -> str:
    lower = text.lower()
    for vfx, words in VFX_RULES:
        if any(w in lower for w in words):
            return vfx
    return "none"


def classify_arena(film: str, text: str) -> str:
    lower = text.lower()
    for arena, words in ARENA_RULES:
        if any(w in lower for w in words):
            return arena
    return f"{film}-arena"


def classify_outfit(characters: list[str], text: str) -> str:
    lower = text.lower()
    if any(w in lower for w in TEMPORARY_KEYWORDS):
        return "temporary"
    if any(c in TEMPORARY_CHARACTERS for c in characters):
        return "temporary"
    return "recurring"


def is_spliced(film: str, timestamp: float, raw: dict) -> bool:
    if raw.get("spliced") is True:
        return True
    topic = str(raw.get("topic") or raw.get("action") or "").lower()
    if "spliced foreign" in topic or "foreign cartoon" in topic:
        return True
    if film == "film-3":
        start, end = SPLICE_WINDOW_FILM_3
        if start <= timestamp <= end:
            if any(h in topic for h in SPLICE_ORIGINAL_HINTS):
                return False
            return True
    return False


def frame_file_name(path_value: str) -> str:
    return str(path_value or "").replace("\\", "/").split("/")[-1]


def load_film_frames(film_dir: Path, film: str) -> tuple[list[dict], dict]:
    meta_path = film_dir / "film.json"
    if not meta_path.exists():
        return [], {}
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    rows: list[dict] = []
    seen: set[str] = set()
    moments = meta.get("moments") or []
    frames = meta.get("frames") or []
    # Curated frames carry characters + topic.
    for fr in frames:
        if not isinstance(fr, dict):
            continue
        fname = frame_file_name(fr.get("file") or fr.get("frameFile") or "")
        if not fname or fname in seen:
            continue
        t = parse_time(fr.get("time", fr.get("timestamp")))
        if t is None:
            continue
        seen.add(fname)
        rows.append({
            "film": film,
            "file": fr.get("file") or f"frames/{fname}",
            "branch": BRANCHES.get(film, film),
            "timestamp_s": round(t, 2),
            "time_label": fr.get("timeLabel") or fr.get("time_label"),
            "characters": norm_characters(fr.get("characters")),
            "topic": str(fr.get("topic") or ""),
            "spliced": bool(fr.get("spliced", False)),
            "source": "curated",
        })
    # Moments add action text and sometimes a frame not listed in frames[].
    for mo in moments:
        if not isinstance(mo, dict):
            continue
        fname = frame_file_name(mo.get("frameFile") or mo.get("frame") or "")
        t = parse_time(mo.get("time"))
        if t is None:
            continue
        action = str(mo.get("action") or "")
        note = str(mo.get("animationNote") or mo.get("animation_note") or "")
        text = (action + " " + note).strip()
        existing = next((r for r in rows if frame_file_name(r["file"]) == fname), None) if fname else None
        if existing:
            if text:
                existing["topic"] = (existing["topic"] + " | " + text).strip(" |")[:320]
            chars = norm_characters(mo.get("characters"))
            for c in chars:
                if c not in existing["characters"]:
                    existing["characters"].append(c)
        elif fname:
            seen.add(fname)
            rows.append({
                "film": film,
                "file": f"frames/{fname}",
                "branch": BRANCHES.get(film, film),
                "timestamp_s": round(t, 2),
                "time_label": mo.get("timeLabel") or mo.get("time_label"),
                "characters": norm_characters(mo.get("characters")),
                "topic": text[:320],
                "spliced": bool(mo.get("spliced", False)),
                "source": "moment",
            })
    # Film 4 dense catalog (1,664 frames): inherit tags from the nearest curated
    # frame within 12 s, otherwise takethe topic from the catalog slug.
    catalog_path = film_dir / "frames-catalog.json"
    if catalog_path.exists():
        try:
            catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            catalog = {}
        cat_frames = catalog.get("frames") if isinstance(catalog, dict) else catalog
        tagged = sorted(rows, key=lambda r: r["timestamp_s"])
        for fr in cat_frames or []:
            if not isinstance(fr, dict):
                continue
            fname = frame_file_name(fr.get("file") or "")
            if not fname or fname in seen:
                continue
            t = parse_time(fr.get("time"))
            if t is None:
                continue
            seen.add(fname)
            nearest = None
            best = 13.0
            for r in tagged:
                d = abs(r["timestamp_s"] - t)
                if d < best:
                    best = d
                    nearest = r
            slug = str(fr.get("slug") or fname.replace(".jpg", "").replace("-", " ").replace("_", " "))
            base = nearest if nearest else {"characters": [], "topic": ""}
            rows.append({
                "film": film,
                "file": str(fr.get("file") or f"frames/{fname}"),
                "branch": BRANCHES.get(film, film),
                "timestamp_s": round(t, 2),
                "time_label": fr.get("timeLabel") or fr.get("time_label"),
                "characters": list(base.get("characters") or []),
                "topic": (slug + ((" | " + base["topic"]) if base.get("topic") else ""))[:320],
                "spliced": False,
                "source": "catalog",
            })
    return rows, meta


def make_entry(row: dict, film_meta: dict) -> dict:
    text = f"{row.get('topic', '')} {row.get('file', '')}".strip()
    chars = norm_characters(row.get("characters"))
    if not chars:
        # Infer characters from topic names.
        lower = text.lower().replace("-", " ").replace("_", " ")
        for cid in CANON_IDS + sorted(SUPPORTING_IDS):
            readable = cid.replace("_", " ")
            if readable in lower and cid not in chars:
                chars.append(cid)
    t = float(row.get("timestamp_s") or 0.0)
    return {
        "film": row["film"],
        "file": frame_file_name(row.get("file", "")),
        "path": row.get("file", ""),
        "branch": row.get("branch") or BRANCHES.get(row["film"], row["film"]),
        "timestamp_s": round(t, 2),
        "time_label": row.get("time_label") or "",
        "characters": chars,
        "outfit_type": classify_outfit(chars, text),
        "angle": classify_angle(text),
        "vfx_type": classify_vfx(text),
        "arena": classify_arena(row["film"], text + " " + (film_meta.get("title") or "")),
        "spliced": is_spliced(row["film"], t, row),
        "topic": str(row.get("topic") or "")[:280],
    }


def metadata_score(entry: dict) -> float:
    score = 40.0
    if not entry["spliced"]:
        score += 14.0
    if entry["angle"] in ("front", "3q"):
        score += 14.0
    elif entry["angle"] in ("side", "back"):
        score += 6.0
    if entry["outfit_type"] == "recurring":
        score += 8.0
    if entry["characters"] and all(c in CANON_IDS for c in entry["characters"]):
        score += 4.0
    topic = entry["topic"].lower()
    if any(w in topic for w in ("close-up", "closeup", "portrait", "front", "full-body", "full body", "reveal")):
        score += 8.0
    if any(w in topic for w in ("spliced", "overlay", "watermark", "credits", "title")):
        score -= 8.0
    return max(0.0, min(100.0, score))


def find_frame_path(film_root: Path, entry: dict) -> Path | None:
    branch_dir = film_root / entry["film"]
    candidates = [
        branch_dir / "frames" / entry["file"],
        branch_dir / "docs" / "films" / entry["film"] / "frames" / entry["file"],
        branch_dir / "docs" / "films" / entry["film"] / entry["path"],
        branch_dir / entry["path"],
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return None


def pick_best_refs(entries: list[dict], film_root: Path, refs_out: Path, max_per_char: int) -> dict:
    by_char: dict[str, list[tuple[float, dict, dict | None]]] = {cid: [] for cid in CANON_IDS}
    for entry in entries:
        if entry["spliced"]:
            continue
        for cid in entry["characters"]:
            if cid not in by_char:
                continue
            path = find_frame_path(film_root, entry)
            frame_score = None
            metrics = None
            if path is not None:
                try:
                    result = score_frame(path)
                    frame_score = result["score"]
                    metrics = result["metrics"]
                except Exception as exc:  # pragma: no cover - corrupt image guard
                    metrics = {"error": str(exc)}
            meta = metadata_score(entry)
            score = (0.65 * frame_score + 0.35 * meta) if frame_score is not None else meta
            # Prefer recurring outfits, clean front/3q and single-character frames.
            if entry["outfit_type"] == "recurring":
                score += 4.0
            if len(entry["characters"]) == 1:
                score += 3.0
            if any(w in entry["topic"].lower() for w in ("close-up", "closeup", "portrait")):
                score += 3.0
            by_char[cid].append((round(score, 2), entry, metrics))
    refs_manifest: dict = {"generatedBy": "tools/assets/build-film-atlas.py", "characters": {}, "palettes": {}}
    refs_out.mkdir(parents=True, exist_ok=True)
    for cid in CANON_IDS:
        ranked = sorted(by_char[cid], key=lambda item: (-item[0], item[1]["timestamp_s"]))
        chosen = []
        used_films: dict[str, int] = {}
        for score, entry, metrics in ranked:
            # At most one frame per film first, so a character's 3 refs span
            # different films whenever possible; then allow fill-ups.
            if used_films.get(entry["film"], 0) >= 1 and len(chosen) < max_per_char:
                if sum(1 for f, n in used_films.items() if n == 0) > 0:
                    continue
            chosen.append((score, entry, metrics))
            used_films[entry["film"]] = used_films.get(entry["film"], 0) + 1
            if len(chosen) >= max_per_char:
                break
        out_dir = refs_out / cid
        out_dir.mkdir(parents=True, exist_ok=True)
        items = []
        for rank, (score, entry, metrics) in enumerate(chosen, start=1):
            src = find_frame_path(film_root, entry)
            dest_name = f"{rank:02d}_{entry['film']}_{entry['time_label'].replace(':', '-') or int(entry['timestamp_s'])}_{Path(entry['file']).stem}.jpg"
            dest_rel = f"{cid}/{dest_name}"
            copied = False
            if src is not None:
                dest = refs_out / dest_rel
                shutil.copyfile(src, dest)
                with Image.open(dest) as im:
                    im.convert("RGB").save(dest, "JPEG", quality=86, optimize=True)
                copied = True
            items.append({
                "rank": rank,
                "score": score,
                "film": entry["film"],
                "timestamp_s": entry["timestamp_s"],
                "time_label": entry["time_label"],
                "file": entry["file"],
                "branch": entry["branch"],
                "path": f"docs/films/{entry['film']}/{entry['path']}" if not entry["path"].startswith("docs/") else entry["path"],
                "reference": dest_rel if copied else None,
                "copied": copied,
                "angle": entry["angle"],
                "outfit_type": entry["outfit_type"],
                "vfx_type": entry["vfx_type"],
                "arena": entry["arena"],
                "metrics": metrics,
                "topic": entry["topic"][:160],
            })
        refs_manifest["characters"][cid] = items
    return refs_manifest


def dominant_palette(path: Path, colors: int = 5) -> list[str] | None:
    try:
        with Image.open(path) as raw:
            im = raw.convert("RGB").resize((96, 54), Image.Resampling.BILINEAR)
            quant = im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
            pal = quant.getpalette() or []
            counts = sorted(quant.getcolors() or [], reverse=True)
            out = []
            for _count, idx in counts[:colors]:
                r, g, b = pal[idx * 3: idx * 3 + 3]
                out.append(f"#{r:02x}{g:02x}{b:02x}")
            return out
    except Exception:
        return None


def pick_palettes(entries: list[dict], film_root: Path, refs_out: Path, per_film: int) -> dict:
    result: dict = {}
    for film in FILM_IDS:
        scene_entries = [
            e for e in entries
            if e["film"] == film and not e["spliced"] and (
                not e["characters"]
                or any(w in e["topic"].lower() for w in ("establishing", "aerial", "wide", "landscape", "sky", "sunset", "temple", "fort", "cave", "palace", "arena", "cavern", "sanctum", "forest", "mountain", "night"))
            )
        ]
        if len(scene_entries) < per_film:
            scene_entries = [e for e in entries if e["film"] == film and not e["spliced"]]
        ranked: list[tuple[float, dict, list[str] | None]] = []
        for entry in scene_entries:
            path = find_frame_path(film_root, entry)
            palette = dominant_palette(path) if path is not None else None
            score = metadata_score(entry) + (12.0 if palette else 0.0)
            if palette:
                # Reward colour variety so the five palettes are distinct.
                if len(set(palette)) >= 4:
                    score += 8.0
            ranked.append((round(score, 2), entry, palette))
        ranked.sort(key=lambda item: (-item[0], item[1]["timestamp_s"]))
        chosen: list[tuple[float, dict, list[str] | None]] = []
        seen_hues: list[list[str]] = []
        for score, entry, palette in ranked:
            if len(chosen) >= per_film:
                break
            # Simple diversity guard: skip near-identical palettes.
            if palette and any(
                sum(1 for c in palette if c in other) >= 4 for other in seen_hues
            ):
                continue
            chosen.append((score, entry, palette))
            if palette:
                seen_hues.append(palette)
        if len(chosen) < per_film:
            for item in ranked:
                if len(chosen) >= per_film:
                    break
                if item not in chosen:
                    chosen.append(item)
        film_palettes = []
        strip = Image.new("RGB", (5 * 64, max(1, len(chosen)) * 48), "#10131c")
        for idx, (score, entry, palette) in enumerate(chosen):
            colors = palette or ["#2a3142", "#4b5a78", "#9c7a4a", "#d9a441", "#f2e6c9"]
            film_palettes.append({
                "rank": idx + 1,
                "film": film,
                "timestamp_s": entry["timestamp_s"],
                "time_label": entry["time_label"],
                "file": entry["file"],
                "branch": entry["branch"],
                "arena": entry["arena"],
                "palette": colors,
                "lighting": "night" if any(w in entry["topic"].lower() for w in ("night", "moon", "dark", "eclipse")) else (
                    "sunset" if any(w in entry["topic"].lower() for w in ("sunset", "dusk", "golden", "orange")) else "day"
                ),
                "score": score,
                "topic": entry["topic"][:160],
            })
            for ci, color in enumerate(colors[:5]):
                r = int(color[1:3], 16)
                g = int(color[3:5], 16)
                b = int(color[5:7], 16)
                for yy in range(idx * 48, idx * 48 + 48):
                    for xx in range(ci * 64, ci * 64 + 64):
                        if xx < strip.width and yy < strip.height:
                            strip.putpixel((xx, yy), (r, g, b))
        (refs_out / f"palettes-{film}.json").write_text(
            json.dumps({"film": film, "paletteCount": len(film_palettes), "palettes": film_palettes}, indent=2) + "\n",
            encoding="utf-8",
        )
        strip.save(refs_out / f"palette-{film}.png")
        result[film] = film_palettes
    return result


def build(film_root: Path, out_path: Path, refs_out: Path, max_per_char: int, per_film_palettes: int) -> dict:
    entries: list[dict] = []
    film_meta: dict[str, dict] = {}
    for film in FILM_IDS:
        film_dir = film_root / film
        if not (film_dir / "film.json").exists() and (film_dir / "docs" / "films" / film / "film.json").exists():
            film_dir = film_dir / "docs" / "films" / film
        rows, meta = load_film_frames(film_dir, film)
        film_meta[film] = meta
        for row in rows:
            entries.append(make_entry(row, meta))
    entries.sort(key=lambda e: (FILM_IDS.index(e["film"]) if e["film"] in FILM_IDS else 99, e["timestamp_s"], e["file"]))
    summary: dict = {
        "films": {},
        "characters": {cid: 0 for cid in CANON_IDS},
        "outfitTypes": {"recurring": 0, "temporary": 0},
        "angles": {"front": 0, "3q": 0, "side": 0, "back": 0, "action": 0},
        "vfx": {},
        "spliced": 0,
        "totalCaptures": len(entries),
    }
    for e in entries:
        film_stats = summary["films"].setdefault(e["film"], {"captures": 0, "spliced": 0, "characters": {}, "arenas": {}})
        film_stats["captures"] += 1
        if e["spliced"]:
            summary["spliced"] += 1
            film_stats["spliced"] += 1
        summary["outfitTypes"][e["outfit_type"]] += 1
        summary["angles"][e["angle"]] += 1
        summary["vfx"][e["vfx_type"]] = summary["vfx"].get(e["vfx_type"], 0) + 1
        film_stats["arenas"][e["arena"]] = film_stats["arenas"].get(e["arena"], 0) + 1
        for cid in e["characters"]:
            if cid in summary["characters"]:
                summary["characters"][cid] += 1
                film_stats["characters"][cid] = film_stats["characters"].get(cid, 0) + 1
    atlas = {
        "schemaVersion": 1,
        "generatedBy": "tools/assets/build-film-atlas.py",
        "description": "Structured 5-film visual index. Every capture across the five film-data branches with character, outfit, angle, VFX and arena tags for reference selection and the R14-5 side-by-side audit.",
        "films": {
            film: {
                "title": film_meta.get(film, {}).get("title"),
                "sourceVideoId": film_meta.get(film, {}).get("sourceVideoId"),
                "branch": BRANCHES.get(film, film),
                "captures": summary["films"].get(film, {}).get("captures", 0),
            }
            for film in FILM_IDS
        },
        "tagVocabulary": {
            "outfit_type": ["recurring", "temporary"],
            "angle": ["front", "3q", "side", "back", "action"],
            "vfx_type": sorted({v for v, _ in VFX_RULES} | {"none"}),
            "arenas": sorted({a for a, _ in ARENA_RULES} | {f"{f}-arena" for f in FILM_IDS}),
        },
        "summary": summary,
        "captures": entries,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(atlas, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")

    refs_manifest = pick_best_refs(entries, film_root, refs_out, max_per_char)
    refs_manifest["palettes"] = pick_palettes(entries, film_root, refs_out, per_film_palettes)
    refs_manifest["sourceAtlas"] = str(out_path.relative_to(ROOT)) if out_path.is_relative_to(ROOT) else str(out_path)
    refs_manifest["totalCaptures"] = len(entries)
    (refs_out / "manifest.json").write_text(json.dumps(refs_manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    readme = [
        "# Film best references (R14-1-T2)",
        "",
        "Generated by `tools/assets/build-film-atlas.py` from the five film-data branches.",
        "Top 3 clean references per character are scored with `tools/assets/cutout_qa.py`",
        "(interior sharpness, symmetry, zero edge-clipping), excluding spliced footage and",
        "preferring recurring outfits. Top 5 environment/lighting palettes per film are stored",
        "as `palettes-film-N.json` plus `palette-film-N.png` swatches.",
        "",
        f"Atlas captures indexed: **{len(entries)}**.",
        "",
    ]
    (refs_out / "README.md").write_text("\n".join(readme), encoding="utf-8")
    return atlas


def validate_atlas(atlas_path: Path, refs_out: Path) -> int:
    if not atlas_path.exists():
        print(f"FAIL: missing atlas {atlas_path}")
        return 1
    atlas = json.loads(atlas_path.read_text(encoding="utf-8"))
    captures = atlas.get("captures") or []
    errors: list[str] = []
    for film in FILM_IDS:
        if not any(e.get("film") == film for e in captures):
            errors.append(f"no captures indexed for {film}")
    required = ("film", "timestamp_s", "characters", "outfit_type", "angle", "vfx_type", "arena")
    allowed_angles = {"front", "3q", "side", "back", "action"}
    allowed_outfits = {"recurring", "temporary"}
    for e in captures:
        for key in required:
            if key not in e:
                errors.append(f"capture {e.get('film')}:{e.get('file')} missing {key}")
                break
        if e.get("angle") not in allowed_angles:
            errors.append(f"{e.get('film')}:{e.get('file')} bad angle {e.get('angle')}")
        if e.get("outfit_type") not in allowed_outfits:
            errors.append(f"{e.get('film')}:{e.get('file')} bad outfit_type {e.get('outfit_type')}")
        if not isinstance(e.get("characters"), list):
            errors.append(f"{e.get('film')}:{e.get('file')} characters not a list")
    if len(errors) > 40:
        errors = errors[:40] + [f"... {len(errors) - 40} more"]
    refs_manifest = refs_out / "manifest.json"
    if not refs_manifest.exists():
        errors.append(f"missing {refs_manifest}")
    else:
        manifest = json.loads(refs_manifest.read_text(encoding="utf-8"))
        for cid in CANON_IDS:
            items = manifest.get("characters", {}).get(cid, [])
            if len(items) < 3:
                errors.append(f"{cid}: only {len(items)} best references (< 3)")
        for film in FILM_IDS:
            if len(manifest.get("palettes", {}).get(film, [])) < 5:
                errors.append(f"{film}: fewer than 5 lighting palettes")
    if errors:
        print("FILM ATLAS CHECK FAILED:")
        for err in errors:
            print(" -", err)
        return 1
    print(f"FILM ATLAS CHECK PASSED: {len(captures)} captures across {len(FILM_IDS)} films, "
          f"13/13 characters have 3+ best refs, 5/5 films have 5 palettes.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--film-root", default=str(ROOT / "docs" / "films"))
    parser.add_argument("--out", default=str(ROOT / "docs" / "references" / "FILM_FRAME_ATLAS.json"))
    parser.add_argument("--refs-out", default=str(ROOT / "docs" / "references" / "film_best_refs"))
    parser.add_argument("--max-per-char", type=int, default=3)
    parser.add_argument("--palettes-per-film", type=int, default=5)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    out_path = Path(args.out)
    refs_out = Path(args.refs_out)
    if args.check:
        return validate_atlas(out_path, refs_out)
    atlas = build(Path(args.film_root), out_path, refs_out, args.max_per_char, args.palettes_per_film)
    print(f"atlas written: {out_path} ({atlas['summary']['totalCaptures']} captures)")
    print("summary:", json.dumps(atlas["summary"], indent=1)[:1400])
    return validate_atlas(out_path, refs_out)


if __name__ == "__main__":
    raise SystemExit(main())
