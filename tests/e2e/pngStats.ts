import zlib from 'node:zlib';

export interface PngImage {
  width: number;
  height: number;
  rgb: Uint8Array;
}

export interface RegionStats {
  pixels: number;
  meanLuma: number;
  lumaStd: number;
  lumaSpread: number;
  meanSat: number;
  meanR: number;
  meanG: number;
  meanB: number;
}

export interface ScreenshotStats {
  width: number;
  height: number;
  sky: RegionStats;
  ground: RegionStats;
  full: RegionStats;
}

/** Decodes an 8-bit non-interlaced RGB/RGBA PNG (Playwright screenshot format) into RGB bytes. */
export function decodePng(buffer: Buffer): PngImage {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) {
    if (buffer[i] !== sig[i]) throw new Error('Not a PNG buffer');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat: Buffer[] = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (!width || !height) throw new Error('PNG missing IHDR');
  if (bitDepth !== 8 || interlace !== 0) throw new Error(`Unsupported PNG format depth=${bitDepth} interlace=${interlace}`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : 0;
  if (!channels) throw new Error(`Unsupported PNG color type ${colorType}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = new Uint8Array(width * height * channels);
  let prev = new Uint8Array(stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const row = new Uint8Array(stride);
    for (let x = 0; x < stride; x++) {
      const cur = raw[pos++];
      const a = x >= channels ? row[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let val = cur;
      if (filter === 1) val = cur + a;
      else if (filter === 2) val = cur + b;
      else if (filter === 3) val = cur + ((a + b) >> 1);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = cur + pr;
      } else if (filter !== 0) {
        throw new Error(`Unsupported PNG filter ${filter}`);
      }
      row[x] = val & 255;
    }
    out.set(row, y * stride);
    prev = row;
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    if (channels >= 3) {
      rgb[i * 3] = out[i * channels];
      rgb[i * 3 + 1] = out[i * channels + 1];
      rgb[i * 3 + 2] = out[i * channels + 2];
    } else {
      const v = out[i * channels];
      rgb[i * 3] = v;
      rgb[i * 3 + 1] = v;
      rgb[i * 3 + 2] = v;
    }
  }
  return { width, height, rgb };
}

export function regionStats(img: PngImage, rect: { x0: number; y0: number; x1: number; y1: number }): RegionStats {
  const x0 = Math.max(0, Math.floor(rect.x0 * img.width));
  const x1 = Math.min(img.width, Math.ceil(rect.x1 * img.width));
  const y0 = Math.max(0, Math.floor(rect.y0 * img.height));
  const y1 = Math.min(img.height, Math.ceil(rect.y1 * img.height));
  const lumas: number[] = [];
  let sumLuma = 0;
  let sumLuma2 = 0;
  let sumSat = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 3;
      const r = img.rgb[i];
      const g = img.rgb[i + 1];
      const b = img.rgb[i + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max > 0 ? (max - min) / max : 0;
      lumas.push(luma);
      sumLuma += luma;
      sumLuma2 += luma * luma;
      sumSat += sat;
      sr += r;
      sg += g;
      sb += b;
      count += 1;
    }
  }
  const safe = Math.max(1, count);
  const meanLuma = sumLuma / safe;
  const variance = Math.max(0, sumLuma2 / safe - meanLuma * meanLuma);
  lumas.sort((a, b) => a - b);
  const p5 = lumas[Math.floor(lumas.length * 0.05)] ?? 0;
  const p95 = lumas[Math.floor(lumas.length * 0.95)] ?? 0;
  return {
    pixels: count,
    meanLuma: Number(meanLuma.toFixed(2)),
    lumaStd: Number(Math.sqrt(variance).toFixed(2)),
    lumaSpread: Number((p95 - p5).toFixed(2)),
    meanSat: Number((sumSat / safe).toFixed(4)),
    meanR: Number((sr / safe).toFixed(2)),
    meanG: Number((sg / safe).toFixed(2)),
    meanB: Number((sb / safe).toFixed(2)),
  };
}

/** Samples the upper-middle sky/horizon band and the lower-left plaza region of a live gameplay shot. */
export function analyzeScreenshot(buffer: Buffer): ScreenshotStats {
  const img = decodePng(buffer);
  return {
    width: img.width,
    height: img.height,
    // At the 13.75° gameplay pitch the horizon sits ~26% from the top; this
    // band samples sky gradient only (clear of the top HUD rail) and the
    // lower-left band samples sunlit plaza/architecture structure.
    sky: regionStats(img, { x0: 0.24, y0: 0.14, x1: 0.84, y1: 0.24 }),
    ground: regionStats(img, { x0: 0.06, y0: 0.58, x1: 0.36, y1: 0.7 }),
    full: regionStats(img, { x0: 0, y0: 0, x1: 1, y1: 1 }),
  };
}
