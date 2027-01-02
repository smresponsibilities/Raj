// Compare paired head captures without fitting or rescaling individual characters.
// Arguments are two DETAIL_VIEW=head output directories and a PNG destination.
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const [before, after, output] = process.argv.slice(2);
if (!output) throw Error('Expected before/head after/head comparison.png');
const views = [
  ['raj', 'Raj', 0, 1],
  ['avasta', 'Avasta', 0, 1],
  ['mahi', 'Mahi', 0, 1],
  ['makad_singh', 'Makad Singh', 1, 3],
  ['kaka', 'Kaka', 0, 1],
];
const labels = [];
const layers = [];
const width = 1600;
const height = 136 + views.length * 506;
function label(x, y, size, value, color = '#f6f3eb') {
  labels.push(
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="bold">${value}</text>`,
  );
}
label(42, 55, 33, 'MY NAME IS RAJ    /    Head studies');
label(42, 99, 22, 'BEFORE', '#afc2de');
label(826, 99, 22, 'REVISED', '#ecbc65');
for (const [row, [id, name, first, second]] of views.entries()) {
  const current = createHash('sha256')
    .update(readFileSync('public/assets/models/characters/' + id + '.glb'))
    .digest('hex');
  if (readFileSync(join(after, id + '.sha256'), 'utf8').trim() !== current) throw Error('Stale ' + id);
  const top = 127 + row * 506;
  for (const [side, dir] of [before, after].entries()) {
    for (const [column, index] of [first, second].entries()) {
      const input = await sharp(join(dir, id + '.png'))
        .extract({ left: index * 400, top: 0, width: 400, height: 480 })
        .resize(376)
        .png()
        .toBuffer();
      layers.push({ input, left: 30 + side * 786 + column * 378, top });
    }
  }
  label(40, top + 480, 22, name);
}
layers.push({
  input: Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="DejaVu Sans">${labels.join('')}</svg>`,
  ),
  left: 0,
  top: 0,
});
await sharp({ create: { width, height, channels: 3, background: '#111929' } })
  .composite(layers)
  .png()
  .toFile(output);
