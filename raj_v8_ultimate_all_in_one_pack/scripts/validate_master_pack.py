#!/usr/bin/env python3
import json, sys, ast
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED_IDS = [
    "raj", "mahi", "bhasma", "kaka", "makad_singh", "naga", "mayur", "avasta",
    "demon_scout", "asudhama", "kaalicharan", "vizukama", "zohak"
]

def main():
    errors = []
    roster = json.loads((ROOT / "specs/CANON_ROSTER_SPEC_V6.json").read_text(encoding="utf-8"))
    moves = json.loads((ROOT / "specs/MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json").read_text(encoding="utf-8"))
    sides = json.loads((ROOT / "specs/SIDE_CHARACTERS_AND_ALLIES_ALL_5_MOVIES.json").read_text(encoding="utf-8"))
    videos = json.loads((ROOT / "specs/VIDEO_SOURCES.json").read_text(encoding="utf-8"))
    cc0 = json.loads((ROOT / "specs/VERIFIED_CC0_ASSET_CATALOG.json").read_text(encoding="utf-8"))

    roster_ids = {c["asset_id"] for c in roster.get("characters", [])}
    for cid in REQUIRED_IDS:
        if cid not in roster_ids:
            errors.append(f"Missing {cid} in CANON_ROSTER_SPEC_V6.json")
    for hid in REQUIRED_IDS[:8]:
        if hid not in moves.get("playable_heroes", {}):
            errors.append(f"Missing playable hero {hid} in MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json")
    for bid in ["asudhama", "kaalicharan", "vizukama", "zohak"]:
        if bid not in moves.get("main_bosses", {}):
            errors.append(f"Missing boss {bid} in MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json")
    if len(moves.get("movies_covered", [])) != 5:
        errors.append("Expected exactly 5 movies in movies_covered")
    if len(moves["mystical_belt_system"]["yantra_transformation_circle"]["stages"]) != 5:
        errors.append("Expected 5 Yantra transformation stages")
    if len(sides.get("allies", [])) < 5 or len(sides.get("side_villains_and_minions", [])) < 10:
        errors.append("Incomplete side characters/minions catalog")
    if len(videos.get("full_movies", [])) != 5:
        errors.append("Expected 5 full movies in VIDEO_SOURCES.json")

    for pyf in (ROOT / "scripts").glob("*.py"):
        try:
            ast.parse(pyf.read_text(encoding="utf-8"))
        except SyntaxError as e:
            errors.append(f"SyntaxError in {pyf.name}: {e}")

    if errors:
        print("VALIDATION FAILED:", errors)
        sys.exit(1)
    print(f"PASS: 13/13 roster IDs, 8/8 hero kits, 4/4 bosses, 5/5 movies, {len(sides['allies'])} allies, {len(sides['side_villains_and_minions'])} side-villain groups, CC0 catalog ({len(cc0.get('verified_direct_github_cc0_repos', []))} GH repos), all Python scripts clean.")

if __name__ == "__main__":
    main()
