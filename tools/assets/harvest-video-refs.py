"""Collect silent, timestamped Hindi movie reference sheets for visual review."""
import argparse
import html
import json
from pathlib import Path
import re
import subprocess
import tempfile

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "docs/references/VIDEO_SOURCES.json"
WATCH = "https://www.youtube.com/watch?v="
IDENTITY = {
    1: r"as[hu]+d|असुध|अशुध",
    2: r"chunauti|chunoti|chunati|चुनौत",
    3: r"attack (?:by |of )?(?:the )?demons",
    4: r"vi[sz]+[hu]*u?kama|विजुकामा",
    5: r"zoha[kc]|जोहाक",
}
EXCLUDE = r"\b(?:shorts?|trailer|recap|explained|explanation|reaction|review|edit|amv|compilation|transformations?|promo|part|teaser|gameplay|fanmade|summary)\b|सारांश"


def check(movie, info):
    title = re.sub(r"[^\w]+|_", " ", info.get("title", "").lower())
    number = movie["film"]
    if not re.fullmatch(r"[\w-]{11}", info.get("id") or "", re.ASCII):
        return "invalid video id"
    if re.search(EXCLUDE, title) or not re.search(r"\braj\b|राज", title):
        return "unrelated or edited upload"
    if not 2100 <= (info.get("duration") or 0) <= 7200:
        return "duration outside 35–120 minutes"
    if not (re.search(IDENTITY[number], title) or
            re.search(rf"(?:raj|movie|film)\s*0?{number}\b", title)):
        return "film identity uncertain"
    # Metadata cannot establish what a speaker actually says.
    languages = {str(f.get("language") or "").lower().split("-")[0]
                 for f in info.get("formats", []) if f.get("acodec") not in (None, "none")}
    languages -= {"", "und"}
    if languages:
        return None if languages & {"hi", "hin"} else "Hindi track absent"
    if re.search(r"\bhindi\b|हिंदी|हिन्दी", title):
        return None
    return "Hindi unconfirmed"


def yt(*args, timeout=80):
    result = subprocess.run(["yt-dlp", "--no-playlist", "--no-progress",
                             "--socket-timeout", "12", "--retries", "1",
                             "--extractor-retries", "1", *args],
                            capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError("YouTube access denied (403)" if "403" in result.stderr
                           else "yt-dlp failed or no matching format")
    return result.stdout


def candidates(movie, log):
    seen = set()
    for entry in movie["videos"]:
        ids = [entry["videoId"]] if entry.get("videoId") else []
        for search in (False, True):
            if search:
                try:
                    query = entry["searchQuery"] + " Hindi full movie"
                    ids = yt("--flat-playlist", "--print", "id", "ytsearch5:" + query).splitlines()
                except (RuntimeError, subprocess.TimeoutExpired) as exc:
                    log.append({"search": query, "error": str(exc)})
                    continue
            for vid in ids:
                if vid in seen or not re.fullmatch(r"[\w-]{11}", vid, re.ASCII):
                    continue
                seen.add(vid)
                try:
                    info = json.loads(yt("--skip-download", "-J", WATCH + vid))
                    reason = check(movie, info)
                    log.append({"id": vid, "title": info.get("title"), "reason": reason})
                    if not reason:
                        yield info
                except (RuntimeError, ValueError, subprocess.TimeoutExpired) as exc:
                    log.append({"id": vid, "error": str(exc)})


def sheets(video, folder, interval, duration=None):
    folder.mkdir(parents=True, exist_ok=True)
    samples = []
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(video),
                        "-an", "-vf", f"fps=1/{interval}:start_time=0:round=up,"
                        "scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2",
                        "-q:v", "3", tmp + "/%06d.jpg"], check=True, timeout=900)
        files = sorted(Path(tmp).glob("*.jpg"))
        if not files or (duration and len(files)*interval < duration-interval):
            raise ValueError("missing or truncated footage")
        for start in range(0, len(files), 20):
            page = Image.new("RGB", (1280, 1020), "#111827")
            draw = ImageDraw.Draw(page)
            name = f"sheet-{start//20+1:03}.jpg"
            for slot, path in enumerate(files[start:start+20]):
                t = (start+slot)*interval
                x, y = slot % 4 * 320, slot // 4 * 204
                with Image.open(path) as frame:
                    page.paste(frame, (x, y))
                draw.text((x+8, y+184), f"{t//3600:02}:{t//60%60:02}:{t%60:02}", fill="white")
                samples.append({"seconds": t, "sheet": name, "tile": slot+1})
            page.save(folder/name, quality=89)
    return samples


def harvest(movie, out, interval, local):
    number = movie["film"]
    record = dict(film=number, title=movie["title"], attempts=[], samples=[], status="missing")
    if local:
        file = local / f"{number}.mp4"
        if file.exists():
            record.update(source=file.name, samples=sheets(file, out/str(number), interval),
                          status="local, verify language and identity")
        return record
    for info in candidates(movie, record["attempts"]):
        url = WATCH + info["id"]
        try:
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "film.mkv"
                yt("-f", "bestvideo[height<=720][acodec=none]", "-o", str(path),
                   "--abort-on-unavailable-fragments", url, timeout=1200)
                samples = sheets(path, out/str(number), interval, info["duration"])
            for sample in samples:
                sample["url"] = url + "&t=" + str(sample["seconds"]) + "s"
            record.update(source=url, uploadTitle=info["title"], channel=info.get("channel"),
                          duration=info["duration"], samples=samples,
                          status="candidate, verify Hindi and film identity")
            break
        except (RuntimeError, ValueError, subprocess.SubprocessError) as exc:
            record["attempts"][-1]["error"] = str(exc)
    return record


def report(out, records):
    (out/"status.json").write_text(json.dumps(records, ensure_ascii=False, indent=2))
    page = ['<!doctype html><meta charset=utf-8><title>Hindi film references</title>',
            '<style>body{background:#111827;color:white;font:17px system-ui;margin:3%}a{color:#ffc768}img{width:100%}</style>',
            '<h1>My Name Is Raj · Hindi film review</h1>',
            '<p>Verify the upload, language and identities before labeling. Times are sample positions. Tiles read left to right.</p>']
    for r in records:
        page.append(f'<h2>{html.escape(r["title"])}</h2><p>{html.escape(r["status"])} · {len(r["samples"])} samples</p>')
        if r.get("source"):
            page.append(html.escape(r.get("uploadTitle", r["source"])))
        for i, sample in enumerate(r["samples"]):
            if i % 20 == 0:
                page.append(f'<img loading="lazy" src="{r["film"]}/{sample["sheet"]}" alt="Timestamped film sheet">')
            if "url" in sample:
                page.append(f'<a href="{html.escape(sample["url"])}">{sample["tile"]}</a> ')
    (out/"index.html").write_text("\n".join(page))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", type=Path, help="directory of authorized 1.mp4 through 5.mp4")
    parser.add_argument("--out", type=Path, default=ROOT/"artifacts/ref-harvest")
    parser.add_argument("--interval", type=int, default=10)
    parser.add_argument("--film", type=int, choices=range(1, 6))
    args = parser.parse_args()
    if args.interval < 1:
        parser.error("interval must be positive")
    args.out.mkdir(parents=True, exist_ok=True)
    records = []
    for movie in json.loads(CATALOG.read_text())["movies"]:
        if args.film and args.film != movie["film"]:
            continue
        try:
            r = harvest(movie, args.out, args.interval, args.local)
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            r = dict(film=movie["film"], title=movie["title"], status=str(exc), samples=[])
        records.append(r)
        print(r["title"], r["status"], len(r["samples"]), flush=True)
        report(args.out, records)
    return 0 if records and all(r["samples"] for r in records) else 1


if __name__ == "__main__":
    raise SystemExit(main())
