import sharp from 'sharp';
import { generateTangents } from 'mikktspace';
import { unweld, tangents, weld } from '@gltf-transform/functions';

// Regions are in the turnaround's 672 x 378 coordinate system. Limit gold
// to accessory bands so warm skin, hair and Raj's trousers stay dielectric.
function brass(id, x, y) {
  switch (id) {
    case 'raj':
      return y > 187 && y < 210 && x < 130;
    case 'mahi':
      return y < 88 || y > 272 || (y > 164 && y < 218);
    case 'kaka':
      return y > 118 && y < 208;
    case 'naga':
      return y > 112 && y < 243;
    case 'mayur':
      return y > 108 && y < 161;
    case 'asudhama':
      return y > 148 && y < 211;
    case 'demon_scout':
      return y > 135 && y < 232;
    case 'zohak':
      return (y > 80 && y < 231) || y > 312;
    case 'vizukama':
      return y > 167 && y < 206;
    default:
      return false;
  }
}
function luminous(id, x, y, r, g, b) {
  if (id === 'bhasma') return y < 130 && r > 178 && g > 48 && b < 112;
  if (id === 'raj') return x > 76 && x < 110 && y > 187 && y < 211 && g > 115 && g > r * 1.2;
  if (id === 'avasta') return y < 106 && b > 165 && b > r * 1.4;
  if (id === 'kaalicharan' || id === 'zohak' || id === 'kaka')
    return y < (id === 'kaalicharan' ? 168 : 102) && r > 150 && r > g * 1.8 && r > b * 1.5;
  return false;
}

export async function bakeSurfaces(doc, mat, id, image) {
  const w = 672,
    h = 378;
  const raw = { width: w, height: h, channels: 3 };
  const rgb = await sharp(image).resize(w, h).removeAlpha().raw().toBuffer();
  const orm = Buffer.alloc(rgb.length),
    emission = Buffer.alloc(rgb.length),
    normal = Buffer.alloc(rgb.length);
  const relief = new Float32Array(w * h);
  let glowing = false;
  for (let i = 0; i < w * h; i++) {
    const j = i * 3,
      x = i % w,
      y = Math.floor(i / w);
    const r = rgb[j],
      g = rgb[j + 1],
      b = rgb[j + 2];
    const gold = brass(id, x, y) && r > 120 && g > 76 && r > g * 1.06 && g > b * 1.42;
    const shell = id === 'makad_singh' && r > 130 && g > 108 && b < 100;
    const steel = id === 'avasta' && b >= r && b - r > 12 && r > 92 && r < 203;
    const scale = (id === 'naga' || id === 'mayur') && g > r * 1.1;
    const light = luminous(id, x, y, r, g, b);
    if (light) {
      glowing = true;
      rgb.copy(emission, j, j, j + 3);
    }
    const polished = gold || steel || shell;
    orm[j] = 255;
    orm[j + 1] = gold ? 89 : steel ? 106 : shell ? 118 : scale ? 145 : light ? 110 : 221;
    orm[j + 2] = gold ? 151 : steel ? 90 : 0;
    // A shallow raised edge on metalwork, shell, feather vanes and scales.
    // Do not turn painted facial outlines or shadows into grooves.
    relief[i] = (polished ? 1 : scale ? 0.48 : light ? 0.35 : 0) * (0.45 + (0.55 * g) / 255);
  }
  for (let i = 0; i < w * h; i++) {
    const dx = i % w === 0 || i % w === w - 1 ? 0 : relief[i - 1] - relief[i + 1];
    const dy = i < w || i >= w * (h - 1) ? 0 : relief[i + w] - relief[i - w];
    const s = 127 / Math.hypot(dx, dy, 1);
    normal[i * 3] = Math.round(128 + s * dx);
    normal[i * 3 + 1] = Math.round(128 + s * dy);
    normal[i * 3 + 2] = Math.round(128 + s);
  }
  const encode = (data) => sharp(data, { raw }).webp({ lossless: true }).toBuffer();
  mat.setRoughnessFactor(1).setMetallicFactor(1).setNormalScale(0.42);
  mat.getMetallicRoughnessTexture().setImage(await encode(orm));
  mat.getNormalTexture().setImage(await encode(normal));
  const glow = doc
    .getRoot()
    .listTextures()
    .find((t) => t.getName().endsWith('_emissive'));
  mat.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
  if (glowing) {
    const map = glow || doc.createTexture(id + '_emissive').setMimeType('image/webp');
    map.setImage(await encode(emission));
    mat.setEmissiveTexture(map).setEmissiveFactor([0.65, 0.65, 0.65]);
  } else glow?.dispose();
  // Split mirrored UVs at tangent discontinuities, then recover the index buffer.
  await doc.transform(unweld(), tangents({ generateTangents }), weld());
}
