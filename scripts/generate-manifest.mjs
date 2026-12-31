#!/usr/bin/env node
/**
 * Typed asset manifest generator for MY NAME IS RAJ.
 *
 * Scans every optimized GLB under public/assets/models/characters and
 * public/assets/models/city with @gltf-transform/core (Meshopt + all glTF
 * extensions), extracts clip lists, named city nodes, triangle and joint
 * counts, and merges them with the canonical gameplay metadata below
 * (dimensions, capsule specs, camera offsets, elements and weaknesses).
 *
 * Usage:
 *   node scripts/generate-manifest.mjs            # write src/assets/manifest.ts
 *   node scripts/generate-manifest.mjs --check    # fail if the file is stale
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = path.join(ROOT, 'src/assets/manifest.ts');
const CHARACTER_DIR = path.join(ROOT, 'public/assets/models/characters');
const CITY_DIR = path.join(ROOT, 'public/assets/models/city');

/** Canonical gameplay metadata (design locked, independent of GLB bytes). */
const CHARACTER_CANON = [
  {
    id: 'raj', kind: 'hero', name: 'Raj', element: 'mystic', weakness: 'none',
    height: 1.8, capsuleRadius: 0.36, camera: { distance: 5.8, height: 2.1, fov: 58 },
  },
  {
    id: 'mahi', kind: 'hero', name: 'Mahi', element: 'earth', weakness: 'red',
    height: 2.0, capsuleRadius: 0.5, camera: { distance: 6.8, height: 2.5, fov: 60 },
  },
  {
    id: 'bhasma', kind: 'hero', name: 'Bhasma', element: 'fire', weakness: 'water',
    height: 1.8, capsuleRadius: 0.36, camera: { distance: 6.0, height: 2.2, fov: 58 },
  },
  {
    id: 'kaka', kind: 'hero', name: 'Kaka', element: 'air', weakness: 'none',
    height: 1.7, capsuleRadius: 0.34, camera: { distance: 5.6, height: 2.0, fov: 60 },
  },
  {
    id: 'makad_singh', kind: 'hero', name: 'Makad Singh', element: 'web', weakness: 'none',
    height: 1.9, capsuleRadius: 0.4, camera: { distance: 6.4, height: 2.4, fov: 60 },
  },
  {
    id: 'naga', kind: 'hero', name: 'Naga', element: 'water', weakness: 'none',
    height: 2.0, capsuleRadius: 0.44, camera: { distance: 6.6, height: 2.4, fov: 60 },
  },
  {
    id: 'mayur', kind: 'hero', name: 'Mayur', element: 'light', weakness: 'none',
    height: 1.8, capsuleRadius: 0.36, camera: { distance: 5.8, height: 2.1, fov: 58 },
  },
  {
    id: 'avasta', kind: 'hero', name: 'Avasta', element: 'gold', weakness: 'none',
    height: 1.9, capsuleRadius: 0.36, camera: { distance: 6.2, height: 2.2, fov: 58 },
  },
  {
    id: 'demon_scout', kind: 'enemy', name: 'Demon Scout', element: 'shadow', weakness: 'fire',
    height: 1.7, capsuleRadius: 0.36, camera: { distance: 5.5, height: 2.0, fov: 60 },
  },
  {
    id: 'asudhama', kind: 'boss', name: 'Asudhama', element: 'red', weakness: 'mystic',
    height: 2.4, capsuleRadius: 0.6, camera: { distance: 9.0, height: 3.2, fov: 62 },
  },
  {
    id: 'kaalicharan', kind: 'boss', name: 'Kaalicharan', element: 'shadow', weakness: 'light',
    height: 2.3, capsuleRadius: 0.55, camera: { distance: 8.5, height: 3.0, fov: 62 },
  },
  {
    id: 'vizukama', kind: 'boss', name: 'Vizukama', element: 'water', weakness: 'fire',
    height: 2.5, capsuleRadius: 0.65, camera: { distance: 9.5, height: 3.4, fov: 62 },
  },
  {
    id: 'zohak', kind: 'boss', name: 'Zohak', element: 'fire', weakness: 'water',
    height: 2.6, capsuleRadius: 0.65, camera: { distance: 10.0, height: 3.6, fov: 62 },
  },
];

const CITY_CANON = [
  {
    id: 'temple_spire', kind: 'city', name: 'Temple Spire', element: 'none', weakness: 'none',
    height: 18.0, capsuleRadius: 0, camera: { distance: 26, height: 8, fov: 52 },
  },
  {
    id: 'city_blocks', kind: 'city', name: 'Mystic City Blocks', element: 'none', weakness: 'none',
    height: 9.0, capsuleRadius: 0, camera: { distance: 22, height: 7, fov: 55 },
  },
  {
    id: 'destructible_pillar', kind: 'city', name: 'Destructible Pillar', element: 'none', weakness: 'none',
    height: 4.2, capsuleRadius: 0, camera: { distance: 10, height: 3.2, fov: 55 },
  },
  {
    id: 'city_props', kind: 'city', name: 'City Props', element: 'none', weakness: 'none',
    height: 3.2, capsuleRadius: 0, camera: { distance: 16, height: 5.2, fov: 55 },
  },
];

function round2(value) {
  return Number(value.toFixed(2));
}

function countTriangles(prim) {
  const mode = prim.getMode();
  if (mode !== 4 && mode !== undefined) return 0;
  const indices = prim.getIndices();
  if (indices) return Math.floor(indices.getCount() / 3);
  const pos = prim.getAttribute('POSITION');
  return pos ? Math.floor(pos.getCount() / 3) : 0;
}

async function scanGlb(io, filePath) {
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
  const nodes = root.listNodes().map((n) => n.getName()).filter(Boolean).sort();
  return { bytes: stat.size, triangles, joints, clips, nodes };
}

function findLods(character, id) {
  const dir = character ? CHARACTER_DIR : CITY_DIR;
  const prefix = character ? 'assets/models/characters' : 'assets/models/city';
  const lods = [];
  for (const level of [1, 2]) {
    const fileName = `${id}_lod${level}.glb`;
    if (fs.existsSync(path.join(dir, fileName))) {
      lods.push({ level, path: `${prefix}/${fileName}` });
    }
  }
  return lods;
}

function buildEntry(canon, isCharacter, scan) {
  const basePath = isCharacter
    ? `assets/models/characters/${canon.id}.glb`
    : `assets/models/city/${canon.id}.glb`;
  const halfHeight = canon.capsuleRadius > 0
    ? round2(Math.max(0.05, canon.height / 2 - canon.capsuleRadius))
    : 0;
  return {
    id: canon.id,
    kind: canon.kind,
    name: canon.name,
    path: basePath,
    bytes: scan.bytes,
    triangles: scan.triangles,
    joints: scan.joints,
    clips: isCharacter ? scan.clips : [],
    nodes: isCharacter ? [] : scan.nodes,
    height: canon.height,
    capsule: { radius: canon.capsuleRadius, halfHeight },
    camera: {
      distance: canon.camera.distance,
      height: canon.camera.height,
      fov: canon.camera.fov,
    },
    element: canon.element,
    weakness: canon.weakness,
    lods: findLods(isCharacter, canon.id),
  };
}

function buildSource(entries) {
  const allIds = entries.map((e) => `'${e.id}'`).join(' | ');
  const heroIds = entries.filter((e) => e.kind === 'hero').map((e) => `'${e.id}'`).join(' | ');
  const bossIds = entries.filter((e) => e.kind === 'boss').map((e) => `'${e.id}'`).join(' | ');
  const heroList = entries.filter((e) => e.kind === 'hero').map((e) => `'${e.id}'`).join(', ');
  const bossList = entries.filter((e) => e.kind === 'boss').map((e) => `'${e.id}'`).join(', ');
  const cityList = entries.filter((e) => e.kind === 'city').map((e) => `'${e.id}'`).join(', ');
  const record = Object.fromEntries(entries.map((e) => [e.id, e]));
  return `// AUTO-GENERATED by scripts/generate-manifest.mjs — DO NOT EDIT BY HAND.
// Run \`npm run manifest\` after changing any GLB under public/assets/models.

export type AssetKind = 'hero' | 'enemy' | 'boss' | 'city';
export type ElementId =
  | 'mystic'
  | 'earth'
  | 'fire'
  | 'red'
  | 'air'
  | 'web'
  | 'water'
  | 'light'
  | 'gold'
  | 'shadow'
  | 'none';
export type AssetId = ${allIds};
export type HeroId = ${heroIds};
export type BossId = ${bossIds};

export interface CapsuleSpec {
  readonly radius: number;
  readonly halfHeight: number;
}

export interface CameraSpec {
  readonly distance: number;
  readonly height: number;
  readonly fov: number;
}

export interface LodSpec {
  readonly level: 1 | 2;
  readonly path: string;
}

export interface AssetEntry {
  readonly id: AssetId;
  readonly kind: AssetKind;
  readonly name: string;
  readonly path: string;
  readonly bytes: number;
  readonly triangles: number;
  readonly joints: number;
  readonly clips: readonly string[];
  readonly nodes: readonly string[];
  readonly height: number;
  readonly capsule: CapsuleSpec;
  readonly camera: CameraSpec;
  readonly element: ElementId;
  readonly weakness: ElementId;
  readonly lods: readonly LodSpec[];
}

export const ASSETS: Readonly<Record<AssetId, AssetEntry>> = ${JSON.stringify(record, null, 2)};

export const HERO_IDS: readonly HeroId[] = [${heroList}];
export const BOSS_IDS: readonly BossId[] = [${bossList}];
export const CITY_IDS: readonly AssetId[] = [${cityList}];

export function getAsset(id: AssetId): AssetEntry {
  return ASSETS[id];
}
`;
}

async function main() {
  const check = process.argv.includes('--check');
  await MeshoptDecoder.ready;
  const io = new NodeIO(globalThis.fetch)
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const entries = [];
  for (const canon of CHARACTER_CANON) {
    const filePath = path.join(CHARACTER_DIR, `${canon.id}.glb`);
    if (!fs.existsSync(filePath)) throw new Error(`Missing character GLB: ${filePath}`);
    const scan = await scanGlb(io, filePath);
    entries.push(buildEntry(canon, true, scan));
  }
  for (const canon of CITY_CANON) {
    const filePath = path.join(CITY_DIR, `${canon.id}.glb`);
    if (!fs.existsSync(filePath)) throw new Error(`Missing city GLB: ${filePath}`);
    const scan = await scanGlb(io, filePath);
    entries.push(buildEntry(canon, false, scan));
  }

  const source = buildSource(entries);
  const existing = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8') : '';
  if (existing === source) {
    console.log(`Manifest up to date (${entries.length} assets, ${source.length} bytes).`);
    return;
  }
  if (check) {
    console.error('Manifest drift detected: src/assets/manifest.ts is stale.');
    console.error('Run `npm run manifest` and commit the result.');
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, source);
  console.log(`Wrote ${path.relative(ROOT, OUT_FILE)} with ${entries.length} assets (${entries.filter((e) => e.lods.length).length} with LODs).`);
}

main().catch((err) => {
  console.error('Manifest generation failed:', err);
  process.exit(2);
});
