#!/usr/bin/env python3
import ast, json, os, sys

REQUIRED_IDS = {
    "raj", "mahi", "bhasma", "kaka", "makad_singh", "naga", "mayur", "avasta",
    "demon_scout", "asudhama", "kaalicharan", "vizukama", "zohak"
}

def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(root, "specs/SIDE_BY_SIDE_VERIFICATION_MATRIX.json"), "r", encoding="utf-8") as f:
        sbs = json.load(f)
    ids = {c["asset_id"] for c in sbs["characters"]}
    missing = REQUIRED_IDS - ids
    assert not missing, f"Missing IDs in side-by-side matrix: {missing}"
    assert len(sbs["named_allies_and_14_villains_verified"]["ranked_villains_from_XbGqn1pntM4"]) == 14

    with open(os.path.join(root, "specs/REAL_SHOW_FRAME_TARGETS.json"), "r", encoding="utf-8") as f:
        rft = json.load(f)
    covered = set()
    total_ts = 0
    for clip in rft["fast_verified_clips"]:
        for k, v in clip["targets"].items():
            covered.add(k)
            total_ts += len(v)
            for ts in v:
                assert 0 <= ts <= clip["duration_s"], f"Out-of-bounds ts {ts} in {clip['id']}"
    missing_ts = REQUIRED_IDS - covered
    assert not missing_ts, f"Missing frame targets for: {missing_ts}"
    assert len(rft["full_movies"]) == 5

    # Syntax-check all python scripts
    sdir = os.path.join(root, "scripts")
    for fn in os.listdir(sdir):
        if fn.endswith(".py"):
            with open(os.path.join(sdir, fn), "r", encoding="utf-8") as f:
                ast.parse(f.read(), filename=fn)

    assert os.path.exists(os.path.join(root, "audit/side_by_side_viewer.html"))
    print(f"PASS: 13/13 immutable IDs verified, 14/14 villains logged, 5/5 movies + {total_ts} real show timestamps in bounds, all scripts syntax-clean.")

if __name__ == "__main__":
    main()
