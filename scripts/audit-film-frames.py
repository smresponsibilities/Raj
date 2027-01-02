"""Check uploaded references in Git without merging data branches. Requires Pillow."""
import hashlib
import io
import json
import re
import subprocess
import tarfile
from collections import Counter
from pathlib import Path

from PIL import Image

# Upload durations from film notes. Film 1 uses the captured alternate upload.
durations = [3677, 4078, 4207, 3697, 3820]
report = []
for number, duration in enumerate(durations, 1):
    ref = f'origin/film-{number}-data'
    sha = subprocess.check_output(['git','rev-parse',ref], text=True).strip()
    prefix = f'docs/films/film-{number}'
    command = ['git','archive',sha,prefix,f'docs/references/show_frames/movie-{number}']
    seen, times, invalid, duplicates, sizes, tiles, exclude = {}, [], [], [], Counter(), 0, []
    with subprocess.Popen(command, stdout=subprocess.PIPE) as process:
        with tarfile.open(fileobj=process.stdout, mode='r|') as archive:
            for entry in archive:
                if not entry.isfile() or not entry.name.lower().endswith(('.jpg','.jpeg','.png','.webp')):
                    continue
                tile = '/show_frames/' in entry.name
                if not tile and '/frames/' not in entry.name:
                    continue
                name = Path(entry.name).name
                data = archive.extractfile(entry).read()
                try:
                    with Image.open(io.BytesIO(data)) as im:
                        im.load()
                        if tile:
                            tiles += 1
                            continue
                        sizes[f'{im.width}x{im.height}'] += 1
                        digest = hashlib.sha256(im.tobytes()).hexdigest()
                except OSError:
                    invalid.append(entry.name)
                    continue
                match = re.match(r'(\d+)-(\d+)-(\d+)',name)
                if not match:
                    invalid.append(entry.name)
                    continue
                h,m,s = map(int,match.groups())
                t = 3600*h+60*m+s
                times.append(t)
                if digest in seen:
                    duplicates.append([name,seen[digest]])
                seen[digest] = name
                if number == 3 and (1552 <= t <= 2750 or 'splic' in name or 'foreign' in name):
                    exclude.append(name)
        if process.wait():
            raise SystemExit('Unable to read ' + ref)
    samples = sorted(set(times))
    boundaries = [0,*samples,duration]
    gaps = sorted(([b-a,a,b] for a,b in zip(boundaries,boundaries[1:]) if b-a>10), reverse=True)
    row = dict(film=number, commit=sha, decodedFrames=len(times), decodedStoryboardTiles=tiles,
               distinctSeconds=len(samples), dimensions=dict(sizes), invalid=invalid,
               identicalPixels=duplicates, gapsOver10s_LengthStartEnd=gaps, excludedFromReference=exclude)
    report.append(row)
    print(number, len(times), tiles, len(invalid), len(duplicates), len(gaps), gaps[:2], len(exclude), flush=True)
Path('docs/film-frame-audit.json').write_text(json.dumps(report,indent=2)+'\n')
