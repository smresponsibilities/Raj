#!/usr/bin/env node
/**
 * R14-2-T1 provenance gate.
 *
 *   node scripts/verify-provenance.mjs                # ledger + final GLBs 13/13
 *   node scripts/verify-provenance.mjs --ledger-only  # PROVENANCE.json + CREDITS.md only
 *
 * Checks that every one of the 13 canonical characters is logged with a real,
 * non-procedural source in docs/references/PROVENANCE.json and CREDITS.md, and
 * (unless --ledger-only) that the committed optimized GLB carries the matching
 * `raj_source` extras value accepted by Gate C — 0 procedural fallbacks allowed.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHARACTERS = [
  'raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta',
  'demon_scout', 'asudhama', 'kaalicharan', 'vizukama', 'zohak',
];
const ALLOWED = new Set(['raw-sculpt-trellis2', 'mpfb2-cc0', 'mcp-cc0-rerigged']);
const LEDGER_PATH = path.join(ROOT, 'docs/references/PROVENANCE.json');
const CREDITS_PATH = path.join(ROOT, 'CREDITS.md');

function resolveSourceType(extras) {
  const raw = String((extras && extras.raj_source) || '').toLowerCase();
  if (raw === 'mpfb2') return 'mpfb2-cc0';
  if (raw === 'mcp-cc0') return 'mcp-cc0-rerigged';
  if (raw === 'trellis2' || raw === 'raw') return 'raw-sculpt-trellis2';
  if (raw === 'mcp') return 'mcp-sourced';
  return 'procedural-fallback';
}

async function main() {
  const ledgerOnly = process.argv.includes('--ledger-only');
  const failures = [];
  const ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
  const credits = fs.readFileSync(CREDITS_PATH, 'utf8');
  const byId = new Map((ledger.characters || []).map((c) => [c.id, c]));

  for (const id of CHARACTERS) {
    const row = byId.get(id);
    if (!row) {
      failures.push(`${id}: missing from PROVENANCE.json`);
      continue;
    }
    if (!ALLOWED.has(row.sourceType)) failures.push(`${id}: ledger sourceType '${row.sourceType}' not allowed`);
    if (!row.evidence || String(row.evidence).trim().length < 24) failures.push(`${id}: ledger evidence too thin`);
    if (!credits.includes('`' + id + '`') && !credits.includes('| ' + id + ' |') && !credits.includes(' `' + id + '`')) {
      failures.push(`${id}: not documented in CREDITS.md`);
    }
  }
  for (const needle of ['mpfb2-cc0', 'mcp-cc0-rerigged', 'MakeHuman', 'Polyfork', 'Mint', 'raw-sculpt-trellis2']) {
    if (!credits.includes(needle)) failures.push(`CREDITS.md missing source detail '${needle}'`);
  }
  if (ledgerOnly) {
    if (failures.length) {
      console.error('PROVENANCE LEDGER FAILED:');
      for (const f of failures) console.error(' -', f);
      process.exit(1);
    }
    console.log(`PROVENANCE LEDGER PASSED: 13/13 characters logged with sourced origins in PROVENANCE.json + CREDITS.md.`);
    return;
  }

  await MeshoptDecoder.ready;
  const io = new NodeIO(globalThis.fetch)
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  let sourced = 0;
  for (const id of CHARACTERS) {
    const file = path.join(ROOT, 'public/assets/models/characters', `${id}.glb`);
    if (!fs.existsSync(file)) {
      failures.push(`${id}: missing optimized GLB ${file}`);
      continue;
    }
    const root = (await io.read(file)).getRoot();
    const extrasAcc = {};
    for (const node of root.listNodes()) {
      const ex = node.getExtras ? node.getExtras() : null;
      if (ex && typeof ex === 'object') {
        if (ex.raj_source) extrasAcc.raj_source = ex.raj_source;
        if (ex.raj_provenance) extrasAcc.raj_provenance = ex.raj_provenance;
      }
    }
    const sourceType = resolveSourceType(extrasAcc);
    if (!ALLOWED.has(sourceType)) {
      failures.push(`${id}: GLB sourceType '${sourceType}' (raj_source='${extrasAcc.raj_source ?? ''}') — procedural fallback`);
      continue;
    }
    const ledgerRow = byId.get(id);
    if (ledgerRow && ledgerRow.sourceType !== sourceType) {
      failures.push(`${id}: GLB sourceType '${sourceType}' != ledger '${ledgerRow.sourceType}'`);
      continue;
    }
    sourced += 1;
    console.log(`[PASS] ${id.padEnd(12)} sourceType=${sourceType} provenance=${extrasAcc.raj_provenance ?? 'missing'}`);
  }
  if (failures.length) {
    console.error(`PROVENANCE FAILED (${sourced}/13 sourced):`);
    for (const f of failures) console.error(' -', f);
    process.exit(1);
  }
  console.log(`PROVENANCE 13/13 PASS — zero procedural fallbacks.`);
}

main().catch((err) => {
  console.error('Provenance verifier crashed:', err);
  process.exit(2);
});
