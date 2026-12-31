#!/usr/bin/env node
/**
 * Preflight gate for sculpted drop-in meshes under assets/raw/<id>.glb.
 *
 * Runs before the expensive headless-Blender build so a bad export (unknown id,
 * no mesh, NaN bounds, absurd triangle count, giant textures, wrong scale) fails
 * in seconds with a precise reason instead of after a 10-minute rebuild.
 *
 * Usage:
 *   node scripts/preflight-raw-assets.mjs [--dir assets/raw]
 *   node scripts/preflight-raw-assets.mjs --strict   # warnings also fail
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Canonical height (metres) each id is normalized to at import time. */
const CANON_HEIGHT = {
  raj: 1.8,
  mahi: 2.0,
  bhasma: 1.8,
  kaka: 1.7,
  makad_singh: 1.9,
  naga: 2.0,
  mayur: 1.8,
  avasta: 1.9,
  demon_scout: 1.7,
  asudhama: 2.4,
  kaalicharan: 2.3,
  vizukama: 2.5,
  zohak: 2.6,
};

/** Import-time budget (must stay under Gate C's 18,000 triangle hard cap). */
const IMPORT_TRIS_BUDGET = 15500;
const HARD_MAX_TRIS = 600000;
const MAX_TEXTURE_PX = 4096;

function parseArgs(argv) {
  const args = { dir: path.join(ROOT, 'assets', 'raw'), strict: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dir') args.dir = path.resolve(argv[++i]);
    else if (a === '--strict') args.strict = true;
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node scripts/preflight-raw-assets.mjs [--dir DIR] [--strict]');
      process.exit(0);
    }
  }
  return args;
}

function countTriangles(prim) {
  const mode = prim.getMode();
  if (mode !== 4 && mode !== undefined) return 0;
  const indices = prim.getIndices();
  if (indices) return Math.floor(indices.getCount() / 3);
  const pos = prim.getAttribute('POSITION');
  return pos ? Math.floor(pos.getCount() / 3) : 0;
}

async function inspect(file) {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file);
  const root = doc.getRoot();
  const prims = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
  let tris = 0;
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  let nan = false;
  for (const prim of prims) {
    tris += countTriangles(prim);
    const pos = prim.getAttribute('POSITION');
    if (!pos) continue;
    const lo = pos.getMin([]);
    const hi = pos.getMax([]);
    if (!lo || !hi) continue;
    for (let i = 0; i < 3; i++) {
      if (!Number.isFinite(lo[i]) || !Number.isFinite(hi[i])) nan = true;
      min[i] = Math.min(min[i], lo[i]);
      max[i] = Math.max(max[i], hi[i]);
    }
  }
  const hasBounds = min.every(Number.isFinite) && max.every(Number.isFinite);
  const textures = root.listTextures().map((t) => {
    const size = t.getSize() || [0, 0];
    return { size, mime: t.getMimeType() || 'image/png' };
  });
  const extUsed = root.listExtensionsUsed().map((e) => e.extensionName);
  return {
    prims: prims.length,
    tris,
    hasBounds,
    nan,
    height: hasBounds ? max[1] - min[1] : 0,
    minY: hasBounds ? min[1] : 0,
    extents: hasBounds ? max.map((v, i) => v - min[i]) : [0, 0, 0],
    materials: root.listMaterials().length,
    textures,
    cameras: root.listCameras().length,
    lights: extUsed.includes('KHR_lights_punctual'),
  };
}

async function main() {
  const { dir, strict } = parseArgs(process.argv);
  if (!fs.existsSync(dir)) {
    console.log(`[preflight] no raw directory at ${path.relative(ROOT, dir)}; procedural roster only.`);
    return 0;
  }
  const entries = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.glb'));
  if (!entries.length) {
    console.log('[preflight] no assets/raw/*.glb drop-ins found; procedural roster builds unchanged.');
    return 0;
  }

  const failures = [];
  const warnings = [];
  for (const name of entries.sort()) {
    const id = name.replace(/\.glb$/i, '');
    const file = path.join(dir, name);
    const rel = path.relative(ROOT, file);
    if (!(id in CANON_HEIGHT)) {
      failures.push(`${rel}: unknown character id "${id}" (valid: ${Object.keys(CANON_HEIGHT).join(', ')})`);
      continue;
    }
    let info;
    try {
      info = await inspect(file);
    } catch (err) {
      failures.push(`${rel}: could not parse GLB (${err.message})`);
      continue;
    }
    const problems = [];
    if (info.prims === 0) problems.push('contains no mesh primitives');
    if (info.nan) problems.push('POSITION bounds contain NaN/Infinity');
    if (info.tris === 0) problems.push('zero triangles');
    if (info.tris > HARD_MAX_TRIS) problems.push(`${info.tris} triangles > hard cap ${HARD_MAX_TRIS} (decimate before dropping)`);
    if (info.height <= 0.05) problems.push('zero height');
    if (info.height > 12) problems.push(`height ${info.height.toFixed(2)} m looks like centimetre units`);
    if (info.cameras > 0) problems.push(`${info.cameras} camera(s) embedded (export_cameras should be off)`);
    if (info.lights) problems.push('KHR_lights_punctual embedded (export_lights should be off)');
    if (problems.length) {
      failures.push(`${rel}: ${problems.join('; ')}`);
      continue;
    }

    const warn = [];
    if (info.tris > IMPORT_TRIS_BUDGET) warn.push(`${info.tris} tris will use QuadriFlow; budget ${IMPORT_TRIS_BUDGET}`);
    const canon = CANON_HEIGHT[id];
    if (Math.abs(info.height - canon) / canon > 0.08) {
      warn.push(`height ${info.height.toFixed(2)} m differs from canonical ${canon} m by >8% (rescaled at import)`);
    }
    if (Math.abs(info.minY) > 0.05) warn.push(`feet at y=${info.minY.toFixed(2)} m (re-grounded at import)`);
    if (info.textures.some((t) => Math.max(t.size[0], t.size[1]) > MAX_TEXTURE_PX)) {
      warn.push('embedded texture exceeds 4096 px (gltf-transform resizes to 1024)');
    }
    if (info.materials > 12) warn.push(`${info.materials} materials (gltf-transform keeps them; consider joining)`);
    if (strict && warn.length) failures.push(`${rel}: ${warn.join('; ') || 'strict mode'}`);
    else warnings.push(...warn.map((w) => `${rel}: ${w}`));

    console.log(
      `[preflight] ${id.padEnd(14)} tris=${String(info.tris).padStart(7)} height=${info.height.toFixed(2)}m ` +
        `feetY=${info.minY.toFixed(2)}m mats=${info.materials} tex=${info.textures.length}`,
    );
  }

  for (const w of warnings) console.warn(`[preflight] WARN ${w}`);
  for (const f of failures) console.error(`[preflight] FAIL ${f}`);
  if (failures.length) {
    console.error(`\n[preflight] ${failures.length} raw asset(s) failed preflight; fix them before rebuilding.`);
    return 1;
  }
  console.log(`\n[preflight] PASS — ${entries.length} raw drop-in(s) ready for Blender import.`);
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('[preflight] crashed:', err);
    process.exit(1);
  });
