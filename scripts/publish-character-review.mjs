import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import spec from '../raj_v8_ultimate_all_in_one_pack/specs/CANON_ROSTER_SPEC_V6.json' with { type: 'json' };
const dir = process.env.REVIEW_DIR || 'artifacts/review';
const roster = spec.immutable_asset_ids;
const dest = 'public/audit/characters';
const modelName = (id) => spec.characters.find((row) => row.asset_id === id).display_name;
const capture = (id, suffix) => path.join(dir, id + suffix);
const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const svg = (width, height, body) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="DejaVu Sans,sans-serif">${body}</svg>`,
  );
const bg = '#111929';
const gold = '#ecbc65';
const white = '#f6f3eb';
const text = (x, y, size, label, fill = white, align = 'start') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="bold" fill="${fill}" text-anchor="${align}">${label}</text>`;
const hashes = {};
if (new Set(roster).size !== 13 || !roster.includes('vizukama') || !roster.includes('zohak'))
  throw Error('Expected all thirteen roster IDs');
for (const id of roster) {
  const current = digest('public/assets/models/characters/' + id + '.glb');
  if (current !== fs.readFileSync(capture(id, '.sha256'), 'utf8')) throw Error('Stale capture for ' + id);
  hashes[id] = current;
  for (const name of ['.png', '-poses.png']) {
    const { width, height } = await sharp(capture(id, name)).metadata();
    if (width !== 1600 || height !== 480) throw Error('Incomplete views for ' + id);
  }
}
fs.mkdirSync(dest, { recursive: true });
const grid = [];
const labels = ['FRONT', 'THREE-QUARTER', 'PROFILE', 'BACK', 'GUARD', 'ATTACK 1', 'SPECIAL', 'COUNTER'];
for (const [i, id] of roster.entries()) {
  const row = i < 4 ? 0 : i < 8 ? 1 : 2;
  const col = i - 4 * row;
  const x = 24 + col * 320 + (row === 2 ? 0 : 160),
    y = 118 + row * 426;
  const poses = capture(id, '-poses.png');
  const tile = await sharp(poses)
    .extract({ left: 400, top: 0, width: 400, height: 480 })
    .resize(312, 374)
    .png()
    .toBuffer();
  grid.push(
    { input: tile, left: x, top: y },
    { input: svg(312, 42, text(156, 27, 19, modelName(id), white, 'middle')), left: x, top: y + 374 },
  );
  const headers = svg(
    1600,
    1112,
    text(26, 44, 30, modelName(id)) +
      text(1570, 42, 19, 'MY NAME IS RAJ   /   CHARACTER STUDY', gold, 'end') +
      labels.map((name, i) => text(200 + 400 * (i % 4), i < 4 ? 577 : 1097, 16, name, gold, 'middle')).join(''),
  );
  const sheet = await sharp({ create: { width: 1600, height: 1112, channels: 3, background: bg } })
    .composite([
      { input: capture(id, '.png'), top: 64, left: 0 },
      { input: poses, top: 584, left: 0 },
      { input: headers, left: 0, top: 0 },
    ])
    .png()
    .toBuffer();
  fs.writeFileSync('public/audit-sheets/' + id + '.png', sheet);
  fs.writeFileSync('artifacts/asset-sheets/' + id + '.png', sheet);
  await sharp(sheet)
    .webp({ quality: 94 })
    .toFile(dest + '/' + id + '.webp');
}
const title = svg(
  1640,
  110,
  text(28, 47, 20, 'MY NAME IS RAJ     /     ANIMATION REVIEW', gold) +
    text(26, 89, 36, 'Attack contact') +
    text(1610, 81, 24, '13 / 13     •     ATTACK 1     /     180 ms', white, 'end'),
);
grid.push({ input: title, top: 0, left: 0 });
await sharp({ create: { width: 1640, height: 1400, channels: 3, background: bg } })
  .composite(grid)
  .png()
  .toFile(dest + '/roster.png');
fs.writeFileSync(dest + '/roster.json', JSON.stringify({ labels, hashes }, null, 2) + '\n');
const html = (
  prefix,
) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>My Name Is Raj · Character review</title>
<style>body{margin:auto;max-width:1240px;background:#111929;color:#fff;font:16px system-ui;padding:24px}a{color:#efc26d}img{display:block;width:100%}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,470px),1fr));gap:30px}section a{font-size:20px;text-decoration:none}h1{margin-bottom:0}p{color:#c5d3e4;line-height:1.6}</style>
<h1>My Name Is Raj</h1><p>All 13 characters at attack contact. Select a sheet below for four turnaround views and four combat poses.</p>
<a href="${prefix}roster.png"><img src="${prefix}roster.png" alt="All thirteen characters at attack contact"></a>
<section>${roster.map((id) => `<a href="${prefix}${id}.webp" id="${id}">${modelName(id)}<img loading="lazy" src="${prefix}${id}.webp" alt="Eight views of ${modelName(id)}"></a>`).join('')}</section></html>`;
fs.writeFileSync(dest + '/index.html', html(''));
fs.writeFileSync('public/audit/index.html', html('characters/'));
console.log('Published 13 sheets and the contact grid.');
