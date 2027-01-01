#!/usr/bin/env node
/**
 * Gate C asset validator for MY NAME IS RAJ.
 *
 * Usage:
 *   node scripts/validate-assets.mjs
 *   node scripts/validate-assets.mjs --characters build/raw --city build/raw --raw
 *
 * Uses @gltf-transform/core (with Meshopt + all glTF extensions) to inspect
 * every final .glb. Exits non-zero on any hard-gate failure.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const STANDARD_CLIPS = [
  'Idle', 'Run', 'Jump', 'Attack1', 'Attack2', 'Special', 'Ultimate', 'Transform', 'HitReact', 'Defeat',
];

const CHARACTERS = [
  { id: 'raj', hero: true },
  { id: 'mahi', hero: true },
  { id: 'bhasma', hero: true },
  { id: 'kaka', hero: true, extras: ['Fly', 'DiveBomb'] },
  { id: 'makad_singh', hero: true, extras: ['Crawl', 'WebShot'] },
  { id: 'naga', hero: true, extras: ['Slither', 'CoilCrush'] },
  { id: 'mayur', hero: true, extras: ['HypnoDance'] },
  { id: 'avasta', hero: true },
  { id: 'demon_scout', hero: false },
  { id: 'asudhama', hero: false },
  { id: 'kaalicharan', hero: false },
  { id: 'vizukama', hero: false },
  { id: 'zohak', hero: false },
];

const CITY = [
  { id: 'temple_spire', expectedNodes: ['Temple_Spire'] },
  { id: 'city_blocks', expectedNodes: ['block_haveli', 'block_haat', 'block_tower'], minNodes: 3 },
  {
    id: 'destructible_pillar',
    expectedNodes: ['pillar_intact', 'pillar_chunk_01', 'pillar_chunk_02', 'pillar_chunk_03', 'pillar_chunk_04',
      'pillar_chunk_05', 'pillar_chunk_06', 'pillar_chunk_07', 'pillar_chunk_08'],
  },
  {
    id: 'city_props',
    expectedNodes: ['prop_arch_gate', 'prop_lantern_a', 'prop_lantern_b', 'prop_market_stall_a', 'prop_market_stall_b',
      'prop_boulder_a', 'prop_boulder_b', 'prop_boulder_c'],
  },
];

const MB = 1024 * 1024;
const CHAR_FAIL_BYTES = 3.0 * MB;
const CHAR_WARN_BYTES = 2.5 * MB;
const CITY_FAIL_BYTES = 5.0 * MB;
const MAX_TRIS = 18000;
const MIN_JOINTS = 14;

function parseArgs(argv) {
  const args = {
    characters: 'public/assets/models/characters',
    city: 'public/assets/models/city',
    raw: false,
    evidence: 'artifacts/gate-c-evidence.json',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--characters') args.characters = argv[++i];
    else if (a === '--city') args.city = argv[++i];
    else if (a === '--raw') args.raw = true;
    else if (a === '--evidence') args.evidence = argv[++i];
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node scripts/validate-assets.mjs [--characters DIR] [--city DIR] [--raw] [--evidence FILE]');
      process.exit(0);
    }
  }
  return args;
}

/** Map the embedded `raj_source` extras property to the Gate C evidence vocabulary. */
function resolveSourceType(extras) {
  const raw = String((extras && extras.raj_source) || '').toLowerCase();
  if (raw === 'mpfb2') return 'mpfb2-cc0';
  if (raw === 'mcp') return 'mcp-sourced';
  if (raw === 'mcp-cc0') return 'mcp-cc0-rerigged';
  if (raw === 'trellis2') return 'raw-sculpt-trellis2';
  if (raw === 'raw') return 'raw-sculpt-trellis2';
  return 'procedural-fallback';
}

/** R8-4-T1: the only source types allowed once R8-3 completes. */
const ALLOWED_SOURCE_TYPES = new Set(['raw-sculpt-trellis2', 'mpfb2-cc0', 'mcp-cc0-rerigged', 'mcp-sourced']);

function fmtBytes(n) {
  return `${(n / MB).toFixed(2)} MB`;
}

function countTriangles(prim) {
  const mode = prim.getMode();
  if (mode !== 4 && mode !== undefined) return 0; // only TRIANGLES primitives count
  const indices = prim.getIndices();
  if (indices) return Math.floor(indices.getCount() / 3);
  const pos = prim.getAttribute('POSITION');
  return pos ? Math.floor(pos.getCount() / 3) : 0;
}

function accessorHasNonFinite(accessor) {
  if (!accessor) return false;
  const arr = accessor.getArray();
  if (!arr) return false;
  const n = arr.length;
  for (let i = 0; i < n; i++) {
    const v = arr[i];
    // Typed integer arrays (quantized accessors) are always finite.
    if (typeof v === 'number' && !Number.isFinite(v)) return true;
  }
  return false;
}

async function inspectGlb(io, filePath) {
  const doc = await io.read(filePath);
  const root = doc.getRoot();
  const skins = root.listSkins();
  let maxJoints = 0;
  for (const skin of skins) {
    maxJoints = Math.max(maxJoints, skin.listJoints().length);
  }
  const animations = root.listAnimations().map((a) => a.getName());
  const nodes = root.listNodes().map((n) => n.getName()).filter(Boolean);
  let triangles = 0;
  let primitiveCount = 0;
  let missingMaterial = 0;
  let vertexCount = 0;
  let uvPrimitives = 0;
  let missingNormal = 0;
  let missingUv = 0;
  let missingSkinAttrs = 0;
  let nonFinite = 0;
  let skinPrimitiveCount = 0;
  const minY = getBounds(root.getDefaultScene() ?? root.listScenes()[0]).min[1];
  if (!Number.isFinite(minY)) throw Error('Invalid scene bounds');
  const extrasAcc = {};
  for (const node of root.listNodes()) {
    const ex = node.getExtras ? node.getExtras() : null;
    if (ex && typeof ex === 'object') {
      for (const [k, v] of Object.entries(ex)) {
        if (k === 'raj_source' || k === 'raj_provenance') extrasAcc[k] = v;
      }
    }
  }
  const textures = root.listTextures().map((t) => ({
    name: t.getName(),
    mime: t.getMimeType(),
    size: t.getSize() ? t.getSize() : null,
  }));
  const materials = root.listMaterials().map((m) => m.getName());
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      primitiveCount += 1;
      if (!prim.getMaterial()) missingMaterial++;
      triangles += countTriangles(prim);
      const sem = new Set(prim.listSemantics());
      const posAttr = prim.getAttribute('POSITION');
      if (posAttr) {
        vertexCount += posAttr.getCount();
        // Bounds are measured on scene instances, not quantized local coordinates.
      }
      if (sem.has('TEXCOORD_0')) uvPrimitives += 1;
      if (!sem.has('NORMAL')) missingNormal += 1;
      if (!sem.has('TEXCOORD_0')) missingUv += 1;
      if (sem.has('JOINTS_0') || sem.has('WEIGHTS_0')) skinPrimitiveCount += 1;
      for (const attr of prim.listSemantics()) {
        if (accessorHasNonFinite(prim.getAttribute(attr))) nonFinite += 1;
      }
      if (prim.getIndices() && accessorHasNonFinite(prim.getIndices())) nonFinite += 1;
    }
  }
  // Emissive check
  let emissiveMaterials = 0;
  let emissiveStrength = 0;
  const pbrSlots = { baseColor: 0, metallicRoughness: 0, normal: 0, emissive: 0 };
  for (const mat of root.listMaterials()) {
    const factor = mat.getEmissiveFactor();
    if (mat.getEmissiveTexture() || (factor[0] + factor[1] + factor[2]) > 0) emissiveMaterials += 1;
    if (mat.getBaseColorTexture()) pbrSlots.baseColor += 1;
    if (mat.getMetallicRoughnessTexture()) pbrSlots.metallicRoughness += 1;
    if (mat.getNormalTexture()) pbrSlots.normal += 1;
    if (mat.getEmissiveTexture()) pbrSlots.emissive += 1;
    const strength = mat.getExtension('KHR_materials_emissive_strength');
    if (strength) {
      const s = strength.getEmissiveStrength();
      if (s > emissiveStrength) emissiveStrength = s;
    }
  }
  const extensionsUsed = root.listExtensionsUsed().map((e) => e.extensionName);
  return {
    skins: skins.length,
    maxJoints,
    animations,
    nodes,
    triangles,
    primitiveCount,
    missingMaterial,
    vertexCount,
    uvPrimitives,
    minY,
    extras: extrasAcc,
    missingNormal,
    missingUv,
    skinPrimitiveCount,
    nonFinite,
    textures,
    materials,
    emissiveMaterials,
    emissiveStrength,
    pbrSlots,
    extensionsUsed,
  };
}

function validateCharacterReport(id, spec, stat, info, rawMode) {
  const fails = [];
  const warns = [];
  const sizeMiB = stat.size / MB;
  if (rawMode) {
    if (stat.size > CHAR_FAIL_BYTES) warns.push(`raw file size ${fmtBytes(stat.size)} > 3.00 MB (final optimized gate applies later)`);
  } else if (stat.size > CHAR_FAIL_BYTES) fails.push(`file size ${fmtBytes(stat.size)} > 3.00 MB`);
  else if (stat.size > CHAR_WARN_BYTES) warns.push(`over 2.5 MB target (${fmtBytes(stat.size)})`);
  if (info.skins < 1) fails.push('0 skins');
  if (info.maxJoints < MIN_JOINTS) fails.push(`only ${info.maxJoints} joints (< ${MIN_JOINTS})`);
  if (info.missingNormal > 0) fails.push(`NORMAL missing on ${info.missingNormal} primitive(s)`);
  if (info.missingUv > 0) fails.push(`TEXCOORD_0 missing on ${info.missingUv} primitive(s)`);
  if (info.nonFinite > 0) fails.push(`NaN/Inf vertex data in ${info.nonFinite} accessor(s)`);
  if (info.triangles > MAX_TRIS) fails.push(`triangle count ${info.triangles} > ${MAX_TRIS}`);
  if (info.triangles < 4000) fails.push(`suspiciously low triangle count ${info.triangles} (primitive stand-in?)`);
  if (!rawMode) {
    const targetMax = spec.hero ? 16000 : 14000;
    const targetMin = spec.hero ? 8000 : 6000;
    if (info.triangles < targetMin || info.triangles > targetMax) {
      warns.push(`triangles ${info.triangles} outside roster target ${targetMin}-${targetMax}`);
    }
    if (info.skinPrimitiveCount < 1) fails.push('no skinned primitives (JOINTS_0/WEIGHTS_0 missing)');
  }
  const requiredClips = [...STANDARD_CLIPS, ...(spec.extras || [])];
  const missingClips = requiredClips.filter((c) => !info.animations.includes(c));
  if (missingClips.length) fails.push(`missing clips: ${missingClips.join(', ')}`);
  if (info.animations.length < requiredClips.length) {
    fails.push(`only ${info.animations.length} clips, expected >= ${requiredClips.length}`);
  }
  if (info.textures.length < 2) warns.push(`only ${info.textures.length} embedded texture(s)`);
  if (info.missingMaterial) fails.push(`${info.missingMaterial} character primitive(s) have no material and will render default white`);
  if (info.pbrSlots.baseColor < 1) warns.push('no baseColorTexture bound on any material');
  if (info.pbrSlots.metallicRoughness < 1) warns.push('no metallicRoughnessTexture bound on any material');
  if (info.pbrSlots.normal < 1) warns.push('no normalTexture bound on any material');
  if (info.primitiveCount > 8) warns.push(`${info.primitiveCount} primitives (consider merging)`);
  const sourceType = resolveSourceType(info.extras || {});
  if (sourceType === 'procedural-fallback' || !ALLOWED_SOURCE_TYPES.has(sourceType)) {
    fails.push(
      `anti-primitive gate: sourceType '${sourceType}' is not allowed (only ` +
      `raw-sculpt-trellis2 / mpfb2-cc0 / mcp-cc0-rerigged) — every character must come ` +
      `from TRELLIS.2 image-to-3D raw sculpts, MPFB2 CC0 humanoids or re-rigged CC0 MCP meshes`,
    );
  }
  return { fails, warns, sizeMiB };
}

/** Forensic evidence row rendered on /Raj/audit/ (R6-3-T2). */
function buildEvidenceEntry(kind, id, spec, stat, info, sourceType, provenanceUrl) {
  const prims = Math.max(1, info.primitiveCount || 1);
  return {
    id,
    kind,
    sourceType,
    provenanceUrl,
    vertexCount: info.vertexCount,
    triangleCount: info.triangles,
    boneCount: info.maxJoints,
    uvCoverage: Number(((info.uvPrimitives || 0) / prims).toFixed(3)),
    textureMapsPresent: {
      albedo: info.pbrSlots.baseColor > 0,
      normal: info.pbrSlots.normal > 0,
      roughnessMetallic: info.pbrSlots.metallicRoughness > 0,
      emissive: info.pbrSlots.emissive > 0,
      embeddedTextures: info.textures.length,
    },
    fileSizeKB: Math.round(stat.size / 1024),
    animationClipCount: info.animations.length,
    minFootY: info.minY === null || info.minY === undefined ? null : Number(info.minY.toFixed(4)),
    warning:
      kind === 'char' && sourceType === 'procedural-fallback'
        ? 'procedural-fallback: replace primitive builders with MPFB2 / MCP / raw sculpt'
        : null,
  };
}

function validateCityReport(id, spec, stat, info, rawMode) {
  const fails = [];
  const warns = [];
  if (stat.size > CITY_FAIL_BYTES) {
    if (rawMode) warns.push(`raw file size ${fmtBytes(stat.size)} > 5.00 MB (final optimized gate applies later)`);
    else fails.push(`file size ${fmtBytes(stat.size)} > 5.00 MB`);
  }
  if (info.missingNormal > 0) fails.push(`NORMAL missing on ${info.missingNormal} primitive(s)`);
  if (info.missingUv > 0) fails.push(`TEXCOORD_0 missing on ${info.missingUv} primitive(s)`);
  if (info.nonFinite > 0) fails.push(`NaN/Inf vertex data in ${info.nonFinite} accessor(s)`);
  if (info.triangles < 200) fails.push(`suspiciously low triangle count ${info.triangles}`);
  const nodeSet = new Set(info.nodes);
  for (const expected of spec.expectedNodes || []) {
    if (!nodeSet.has(expected)) fails.push(`expected named node '${expected}' missing (gltf-transform flatten/join must be disabled)`);
  }
  if (spec.minNodes && info.nodes.length < spec.minNodes) fails.push(`expected >= ${spec.minNodes} named nodes, found ${info.nodes.length}`);
  if (info.materials.length !== 1) warns.push(`expected 1 shared atlas material across all city nodes, found ${info.materials.length}`);
  return { fails, warns, sizeMiB: stat.size / MB };
}

async function main() {
  const args = parseArgs(process.argv);
  await MeshoptDecoder.ready;
  const io = new NodeIO(globalThis.fetch)
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  let total = 0;
  let failed = 0;
  let warned = 0;
  const rows = [];
  const evidenceRows = [];

  for (const spec of CHARACTERS) {
    total += 1;
    const filePath = path.join(args.characters, `${spec.id}.glb`);
    if (!fs.existsSync(filePath)) {
      failed += 1;
      rows.push({ kind: 'char', id: spec.id, status: 'FAIL', detail: `missing file ${filePath}` });
      continue;
    }
    try {
      const stat = fs.statSync(filePath);
      const info = await inspectGlb(io, filePath);
      const { fails, warns, sizeMiB } = validateCharacterReport(spec.id, spec, stat, info, args.raw);
      if (fails.length) failed += 1;
      if (warns.length) warned += 1;
      const sourceType = resolveSourceType(info.extras || {});
      const provenanceUrl =
        (info.extras && info.extras.raj_provenance) || 'procedural://tools/blender/lib/archetypes.py';
      evidenceRows.push(buildEvidenceEntry('char', spec.id, spec, stat, info, sourceType, provenanceUrl));
      rows.push({
        kind: 'char', id: spec.id, status: fails.length ? 'FAIL' : 'PASS',
        detail: `${sizeMiB.toFixed(2)}MB tris=${info.triangles} verts=${info.vertexCount} joints=${info.maxJoints} clips=${info.animations.length} skins=${info.skins} pbr=${info.pbrSlots.baseColor}/${info.pbrSlots.metallicRoughness}/${info.pbrSlots.normal}/${info.pbrSlots.emissive} emis=${info.emissiveStrength.toFixed(1)}x src=${sourceType}`,
        fails, warns,
      });
    } catch (err) {
      failed += 1;
      rows.push({ kind: 'char', id: spec.id, status: 'FAIL', detail: `read error: ${err.message}` });
    }
  }

  for (const spec of CITY) {
    total += 1;
    const filePath = path.join(args.city, `${spec.id}.glb`);
    if (!fs.existsSync(filePath)) {
      failed += 1;
      rows.push({ kind: 'city', id: spec.id, status: 'FAIL', detail: `missing file ${filePath}` });
      continue;
    }
    try {
      const stat = fs.statSync(filePath);
      const info = await inspectGlb(io, filePath);
      const { fails, warns, sizeMiB } = validateCityReport(spec.id, spec, stat, info, args.raw);
      if (fails.length) failed += 1;
      if (warns.length) warned += 1;
      evidenceRows.push(buildEvidenceEntry('city', spec.id, spec, stat, info, 'procedural', 'procedural://tools/blender/city/mystic_city.py'));
      rows.push({
        kind: 'city', id: spec.id, status: fails.length ? 'FAIL' : 'PASS',
        detail: `${sizeMiB.toFixed(2)}MB tris=${info.triangles} nodes=${info.nodes.length} tex=${info.textures.length}`,
        nodes: info.nodes, fails, warns,
      });
    } catch (err) {
      failed += 1;
      rows.push({ kind: 'city', id: spec.id, status: 'FAIL', detail: `read error: ${err.message}` });
    }
  }

  console.log('\n=== GATE C — ASSET VALIDATION REPORT ===');
  console.log(`characters dir: ${args.characters}`);
  console.log(`city dir:       ${args.city}${args.raw ? '  (raw mode)' : ''}`);
  for (const r of rows) {
    console.log(`[${r.status}] ${r.kind}:${r.id.padEnd(18)} ${r.detail}`);
    for (const f of r.fails || []) console.log(`         FAIL: ${f}`);
    for (const w of r.warns || []) console.log(`         warn: ${w}`);
  }
  console.log(`\nSummary: ${total - failed}/${total} passed, ${failed} failed, ${warned} with warnings.`);

  // Forensic evidence pack (R6-3-T2) — committed for the /audit/ page.
  const fallbackChars = evidenceRows.filter((r) => r.kind === 'char' && r.sourceType === 'procedural-fallback').length;
  const sourcedChars = evidenceRows.filter((r) => r.kind === 'char' && r.sourceType !== 'procedural-fallback').length;
  const evidenceOut = args.raw ? args.evidence.replace(/\.json$/, '-raw.json') : args.evidence;
  try {
    fs.mkdirSync(path.dirname(path.resolve(evidenceOut)), { recursive: true });
    fs.writeFileSync(
      path.resolve(evidenceOut),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          mode: args.raw ? 'raw' : 'final',
          summary: {
            characters: evidenceRows.filter((r) => r.kind === 'char').length,
            sourcedCharacters: sourcedChars,
            proceduralFallbackCharacters: fallbackChars,
            cityAssets: evidenceRows.filter((r) => r.kind === 'city').length,
          },
          models: evidenceRows,
        },
        null,
        2,
      ),
    );
    console.log(`[evidence] wrote ${evidenceOut} — sourced=${sourcedChars} procedural-fallback=${fallbackChars}`);
  } catch (err) {
    throw Error(`[evidence] failed to write ${evidenceOut}: ${err.message}`);
  }

  if (failed > 0) {
    console.error('\nGATE C FAILED.');
    process.exit(1);
  }
  console.log('GATE C PASSED.');
}

main().catch((err) => {
  console.error('Validator crashed:', err);
  process.exit(2);
});
