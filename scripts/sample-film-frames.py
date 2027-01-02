"""Seeded contact sheets from the five pinned film branches. No manual frame picks."""

import argparse, io, json, random, re, subprocess, tarfile
from pathlib import Path
from PIL import Image, ImageDraw

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--seed", type=int, default=29147)
args = parser.parse_args()
args.output.mkdir(exist_ok=True, parents=True)
rng = random.Random(args.seed)
films = json.loads(Path("docs/film-frame-audit.json").read_text())
images = {}
for film in films:
    n = film["film"]
    archive = subprocess.check_output(
        ["git", "archive", film["commit"], f"docs/films/film-{n}/frames"]
    )
    excluded = set(film["excludedFromReference"]) | {
        pair[0] for pair in film["identicalPixels"]
    }
    with tarfile.open(fileobj=io.BytesIO(archive)) as ar:
        for entry in ar:
            name = Path(entry.name).name
            if not name.endswith(".jpg") or name in excluded:
                continue
            h, m, s = map(int, name[:8].split("-"))
            images[n, 3600 * h + 60 * m + s, name] = ar.extractfile(entry).read()


def fingerprint(data):
    # Luma difference hash catches re-encoded title shots with changed overlays.
    with Image.open(io.BytesIO(data)) as src:
        pixels = list(
            src.convert("L").resize((17, 12), Image.Resampling.LANCZOS).tobytes()
        )
    return sum(
        1 << i
        for i in range(len(pixels) - 1)
        if i % 17 != 16 and pixels[i] > pixels[i + 1]
    )


manifest = {}
seen = []
for subject in ["blind", "raj", "mahi", "kaka", "makad", "avasta"]:
    selected = []
    for film in range(1, 6):
        pool = [
            key
            for key in sorted(images)
            if key[0] == film
            and (
                subject == "blind"
                or re.search(r"(?<![a-z])" + subject + r"(?![a-z])", key[2])
            )
        ]
        rng.shuffle(pool)
        chosen = []
        for entry in pool:
            if any(abs(old[1] - entry[1]) < 40 for old in chosen):
                continue
            signature = fingerprint(images[entry])
            if any((signature ^ old).bit_count() <= 20 for old in seen):
                continue
            seen.append(signature)
            chosen.append(entry)
            if len(chosen) == (8 if subject == "blind" else 5):
                break
        selected.extend(sorted(chosen))
    if not selected:
        continue
    manifest[subject] = selected
    sheet = Image.new("RGB", (1000, 162 * ((len(selected) + 3) // 4)), "#12192a")
    draw = ImageDraw.Draw(sheet)
    for i, key in enumerate(selected):
        n, t, name = key
        x, y = (i % 4) * 250, (i // 4) * 162
        with Image.open(io.BytesIO(images[key])) as src:
            sheet.paste(src.resize((248, 139), Image.Resampling.LANCZOS), (x, y))
        draw.text(
            (x + 4, y + 141),
            f"{i+1:02}    Film {n}    {t//60:02}:{t%60:02}",
            fill="#ffdc83",
        )
    sheet.save(args.output / (subject + ".jpg"), quality=93)
    print(subject, len(selected))
(args.output / "samples.json").write_text(
    json.dumps(
        dict(seed=args.seed, films=[f["commit"] for f in films], groups=manifest),
        indent=2,
    )
    + "\n"
)
