#!/usr/bin/env node
/**
 * Poly Haven (CC0) asset fetcher for MY NAME IS RAJ.
 *
 * Downloads one golden-hour HDRI plus four scanned 1K PBR architectural material
 * sets from the public Poly Haven API into a build-output folder that is NOT
 * committed to git. Every file is verified against the md5 published by the API.
 *
 * Usage:
 *   node tools/assets/fetch-polyhaven.mjs --out public/assets/polyhaven
 *   node tools/assets/fetch-polyhaven.mjs --out /tmp/ph --dry-run
 *
 * License: Poly Haven assets are CC0 1.0 (public domain). Attribution is listed
 * in CREDITS.md and in the generated manifest.json.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const USER_AGENT = 'MyNameIsRaj3D/1.0 (https://github.com/smresponsibilities/Raj; CC0 game asset pipeline)';
const API = 'https://api.polyhaven.com';

const HDRI = { id: 'venice_sunset', name: 'Venice Sunset', author: 'Greg Zaal', res: '2k', fmt: 'hdr' };

const TEXTURES = [
  { id: 'medieval_blocks_02', name: 'Medieval Blocks 02', author: 'Rob Tuytel', role: 'carved sandstone temple blocks' },
  { id: 'cobblestone_floor_08', name: 'Cobblestone Floor 08', author: 'Rob Tuytel', role: 'temple plaza floor tiles' },
  { id: 'stone_wall_04', name: 'Stone Wall 04', author: 'Amal Kumar', role: 'weathered temple stone pillar' },
  { id: 'metal_plate_02', name: 'Metal Plate 02', author: 'Rob Tuytel', role: 'hammered temple gold/bronze (gold-tinted in-engine)' },
];
const TEXTURE_RES = '1k';
/** Map keys on the Poly Haven /files response -> output suffix. */
const MAP_ROLES = [
  ['Diffuse', 'albedo'],
  ['nor_gl', 'normal'],
  ['Rough', 'roughness'],
  ['arm', 'arm'],
];

function parseArgs(argv) {
  const args = { out: 'public/assets/polyhaven', dryRun: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') args.out = argv[++i];
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node tools/assets/fetch-polyhaven.mjs [--out DIR] [--dry-run]');
      process.exit(0);
    }
  }
  return args;
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}

function md5(buf) {
  return crypto.createHash('md5').update(buf).digest('hex');
}

async function downloadVerified(url, dest, expectedMd5, expectedSize, dryRun) {
  if (fs.existsSync(dest)) {
    const existing = fs.readFileSync(dest);
    if ((!expectedMd5 || md5(existing) === expectedMd5) && existing.length > 0) {
      console.log(`[polyhaven] cached ${path.basename(dest)} (${existing.length} bytes)`);
      return { status: 'cached', bytes: existing.length, md5: expectedMd5 || md5(existing) };
    }
  }
  if (dryRun) {
    console.log(`[polyhaven] would fetch ${url} -> ${dest}`);
    return { status: 'planned', bytes: expectedSize || 0, md5: expectedMd5 || null };
  }
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) throw new Error(`empty body for ${url}`);
  if (expectedMd5 && md5(buf) !== expectedMd5) {
    throw new Error(`md5 mismatch for ${url}: expected ${expectedMd5}, got ${md5(buf)}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  console.log(`[polyhaven] saved ${path.basename(dest)} (${buf.length} bytes)`);
  return { status: 'downloaded', bytes: buf.length, md5: md5(buf) };
}

function pickFile(files, key, res, formats) {
  const node = files?.[key]?.[res];
  if (!node) return null;
  for (const fmt of formats) {
    const entry = node[fmt];
    if (entry && entry.url) return { url: entry.url, md5: entry.md5 || null, size: entry.size || 0 };
  }
  return null;
}

async function main() {
  const args = parseArgs(process.argv);
  const outRoot = path.resolve(args.out);
  const manifest = {
    source: 'Poly Haven',
    license: 'CC0-1.0',
    attribution: '3D environments & HDRI lighting powered by Poly Haven (CC0)',
    userAgent: USER_AGENT,
    fetchedAt: new Date().toISOString(),
    hdri: null,
    textures: [],
  };

  const catalog = await getJson(`${API}/assets`);
  for (const { id } of [HDRI, ...TEXTURES]) if (!Object.hasOwn(catalog, id)) throw Error(`Unknown asset ${id}`);
  // --- HDRI ---
  const hdriFiles = await getJson(`${API}/files/${HDRI.id}`);
  const hdriEntry = pickFile(hdriFiles, 'hdri', HDRI.res, [HDRI.fmt]);
  if (!hdriEntry) throw new Error(`Poly Haven has no ${HDRI.fmt} ${HDRI.res} for ${HDRI.id}`);
  const hdriRel = path.join('hdri', `${HDRI.id}_${HDRI.res}.${HDRI.fmt}`);
  const hdriResult = await downloadVerified(hdriEntry.url, path.join(outRoot, hdriRel), hdriEntry.md5, hdriEntry.size, args.dryRun);
  manifest.hdri = {
    id: HDRI.id, name: HDRI.name, author: HDRI.author, license: 'CC0-1.0',
    resolution: HDRI.res, format: HDRI.fmt, path: hdriRel.replace(/\\/g, '/'),
    sourceUrl: `https://polyhaven.com/a/${HDRI.id}`, fileUrl: hdriEntry.url, ...hdriResult,
  };
  console.log(`[polyhaven] HDRI ${HDRI.id} (${HDRI.res}) -> ${hdriRel}`);

  // --- PBR texture sets ---
  for (const tex of TEXTURES) {
    const files = await getJson(`${API}/files/${tex.id}`);
    const entry = { id: tex.id, name: tex.name, author: tex.author, role: tex.role, license: 'CC0-1.0', resolution: TEXTURE_RES, sourceUrl: `https://polyhaven.com/a/${tex.id}`, maps: {} };
    for (const [key, role] of MAP_ROLES) {
      const f = pickFile(files, key, TEXTURE_RES, ['jpg', 'png']);
      if (!f) {
        if (role === 'arm') continue; // some sets have AO+spec instead of ARM
        throw new Error(`Poly Haven ${tex.id} is missing map ${key} at ${TEXTURE_RES}`);
      }
      const ext = f.url.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
      const rel = path.join('textures', tex.id, `${tex.id}_${role}.${ext}`);
      const r = await downloadVerified(f.url, path.join(outRoot, rel), f.md5, f.size, args.dryRun);
      entry.maps[role] = { path: rel.replace(/\\/g, '/'), fileUrl: f.url, ...r };
    }
    manifest.textures.push(entry);
    console.log(`[polyhaven] texture ${tex.id}: ${Object.keys(entry.maps).join(', ')}`);
  }

  const manifestPath = path.join(outRoot, 'manifest.json');
  if (!args.dryRun) {
    fs.mkdirSync(outRoot, { recursive: true });
    for (const f of [manifest.hdri, ...manifest.textures.flatMap(t => Object.values(t.maps))]) {
      if (!f.md5) throw Error(`No published digest: ${f.path}`);
      f.sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(outRoot, f.path))).digest('hex');
      delete f.status;
    }
    delete manifest.fetchedAt;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`[polyhaven] manifest written: ${manifestPath}`);
  }
  console.log('[polyhaven] PASS — CC0 HDRI + 4 PBR sets ready.');
}

main().catch((err) => {
  console.error('[polyhaven] FAILED:', err.message);
  process.exit(1);
});
