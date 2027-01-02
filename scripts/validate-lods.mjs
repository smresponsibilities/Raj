#!/usr/bin/env node
/**
 * Gate C-LOD validator for MY NAME IS RAJ.
 *
 * Verifies the optimized LOD1 / LOD2 GLBs produced by the Blender
 * --generate-lods pass (R14-2-T3 strict mobile-safe budgets):
 *   - Every character: LOD0 <= 18,000 tris, LOD1 <= 8,000 tris, LOD2 <= 3,000 tris,
 *     skin joints and the full animation clip set preserved.
 *   - City kits: size/triangle ratio gates as before.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const CHARACTER_IDS = [
  'raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta',
  'demon_scout', 'asudhama', 'kaalicharan', 'vizukama', 'zohak',
];

const CHARACTER_LOD_BUDGETS = { lod0: 18000, lod1: 8000, lod2: 3000 };
const CITY_LOD_ASSETS = ['temple_spire', 'city_blocks', 'city_props'];

const LOD_ASSETS = [
  ...CITY_LOD_ASSETS.map((id) => ({ id, dir: 'city', skinned: false })),
  ...CHARACTER_IDS.map((id) => ({
    id,
    dir: 'characters',
    skinned: true,
    budgets: CHARACTER_LOD_BUDGETS,
  })),
];

const BASE = path.join(process.cwd(), 'public/assets/models');

function countTriangles(prim) {
  const mode = prim.getMode();
  if (mode !== 4 && mode !== undefined) return 0;
  const indices = prim.getIndices();
  if (indices) return Math.floor(indices.getCount() / 3);
  const pos = prim.getAttribute('POSITION');
  return pos ? Math.floor(pos.getCount() / 3) : 0;
}

async function inspect(io, filePath) {
  const stat = fs.statSync(filePath);
  const doc = await io.read(filePath);
  const root = doc.getRoot();
  let triangles = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) triangles += countTriangles(prim);
  }
  let joints = 0;
  for (const skin of root.listSkins()) joints = Math.max(joints, skin.listJoints().length);
  const clips = root.listAnimations().map((a) => a.getName()).filter(Boolean).sort();
  return { bytes: stat.size, triangles, joints, clips };
}

async function main() {
  await MeshoptDecoder.ready;
  const io = new NodeIO(globalThis.fetch)
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  let failed = 0;
  let checked = 0;
  console.log('\n=== GATE C-LOD — LOD1 / LOD2 VALIDATION (R14-2-T3 mobile budgets) ===');
  console.log(
    `character budgets: LOD0 <= ${CHARACTER_LOD_BUDGETS.lod0} tris, LOD1 <= ${CHARACTER_LOD_BUDGETS.lod1} tris, LOD2 <= ${CHARACTER_LOD_BUDGETS.lod2} tris`,
  );
  for (const spec of LOD_ASSETS) {
    const basePath = path.join(BASE, spec.dir, `${spec.id}.glb`);
    if (!fs.existsSync(basePath)) {
      console.error(`[FAIL] ${spec.id}: base GLB missing`);
      failed += 1;
      continue;
    }
    const base = await inspect(io, basePath);
    if (spec.budgets && base.triangles > spec.budgets.lod0) {
      console.error(`[FAIL] ${spec.id}: LOD0 ${base.triangles} > ${spec.budgets.lod0} tris`);
      failed += 1;
    }
    let prevTris = base.triangles;
    for (const level of [1, 2]) {
      checked += 1;
      const lodPath = path.join(BASE, spec.dir, `${spec.id}_lod${level}.glb`);
      if (!fs.existsSync(lodPath)) {
        console.error(`[FAIL] ${spec.id} lod${level}: missing ${lodPath}`);
        failed += 1;
        continue;
      }
      const lod = await inspect(io, lodPath);
      const ratio = lod.triangles / Math.max(1, base.triangles);
      const problems = [];
      if (lod.bytes >= base.bytes) problems.push(`size ${lod.bytes} >= base ${base.bytes}`);
      if (lod.triangles >= prevTris) problems.push(`not decimated below previous level (${prevTris} -> ${lod.triangles})`);
      if (spec.budgets) {
        const budget = level === 1 ? spec.budgets.lod1 : spec.budgets.lod2;
        if (lod.triangles > budget) problems.push(`${lod.triangles} tris > LOD${level} budget ${budget}`);
        if (level === 1 && ratio > 0.72) problems.push(`triangle ratio ${ratio.toFixed(2)} > 0.72`);
        if (level === 2 && ratio > 0.48) problems.push(`triangle ratio ${ratio.toFixed(2)} > 0.48`);
      } else {
        if (level === 1 && (ratio < 0.25 || ratio > 0.72)) problems.push(`triangle ratio ${ratio.toFixed(2)} outside 0.25-0.72`);
        if (level === 2 && (ratio < 0.08 || ratio > 0.48)) problems.push(`triangle ratio ${ratio.toFixed(2)} outside 0.08-0.48`);
      }
      if (spec.skinned) {
        if (lod.joints < 14) problems.push(`joints ${lod.joints} < 14`);
        const missing = base.clips.filter((c) => !lod.clips.includes(c));
        if (missing.length) problems.push(`missing clips: ${missing.join(', ')}`);
      }
      prevTris = lod.triangles;
      if (problems.length) failed += 1;
      console.log(
        `[${problems.length ? 'FAIL' : 'PASS'}] ${spec.id}_lod${level} ` +
          `tris=${lod.triangles} (${(ratio * 100).toFixed(1)}%) bytes=${(lod.bytes / 1024).toFixed(0)}KB ` +
          `clips=${lod.clips.length} joints=${lod.joints}`,
      );
      for (const p of problems) console.log(`         FAIL: ${p}`);
    }
  }
  console.log(`\nLOD summary: ${checked - failed}/${checked} passed.`);
  if (failed > 0) {
    console.error('GATE C-LOD FAILED.');
    process.exit(1);
  }
  console.log('GATE C-LOD PASSED.');
}

main().catch((err) => {
  console.error('LOD validator crashed:', err);
  process.exit(2);
});
