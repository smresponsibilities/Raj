import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import roster from '../../raj_v8_ultimate_all_in_one_pack/specs/CANON_ROSTER_SPEC_V6.json';
import moves from '../../raj_v8_ultimate_all_in_one_pack/specs/MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json';
import { ASSETS, HERO_IDS, type AssetId } from '../../src/assets/manifest';

describe('v8 game roster', () => {
  it('keeps the runtime names, heights and collision sizes aligned with the pack', () => {
    for (const row of roster.characters) {
      const entry = ASSETS[row.asset_id as AssetId];
      expect(entry.name).toBe(row.display_name);
      expect(entry.height).toBe(row.height_m);
      expect((entry.capsule.radius + entry.capsule.halfHeight) * 2).toBeCloseTo(row.height_m, 5);
    }
  });

  it('has a portrait and a transformation line for every playable form', () => {
    for (const id of HERO_IDS) {
      const data = fs.readFileSync('public/assets/portraits/' + id + '.webp');
      expect(data.toString('ascii', 8, 12)).toBe('WEBP');
      expect(moves.playable_heroes[id].catchphrase.length).toBeGreaterThan(0);
    }
  });
});

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

it('ships volumetric turnaround meshes with normalized skin weights on every vertex', async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const id of [...roster.immutable_asset_ids, 'demon_scout_lod1', 'demon_scout_lod2']) {
    const root = (await io.read('public/assets/models/characters/' + id + '.glb')).getRoot();
    const clips = root.listAnimations().map((clip) => clip.getName());
    expect(clips, id).toEqual(expect.arrayContaining(['Guard', 'Parry', 'Counter', 'Dash', 'Land']));
    const node = root.listNodes().find((n) => n.getMesh())!;
    const extras = node.getExtras();
    // R14-2-T1: the production rebuild replaces turnaround-loft GLBs with
    // Gate C sourced characters (mpfb2 / mcp-cc0 / raw-sculpt-trellis2).
    expect(['turnaround-loft', 'mpfb2', 'mcp-cc0', 'raw', 'trellis2'], id).toContain(extras.raj_source);
    if (extras.raj_source === 'turnaround-loft') {
      expect(fs.existsSync(String(extras.raj_provenance)), id).toBe(true);
    } else {
      expect(String(extras.raj_provenance || '').length, id).toBeGreaterThan(12);
    }
    const primitive = node.getMesh()!.listPrimitives()[0];
    const positions = primitive.getAttribute('POSITION')!;
    expect(positions.getMax([])[2] - positions.getMin([])[2], id).toBeGreaterThan(0.18);
    const weights = primitive.getAttribute('WEIGHTS_0')!;
    const bones = primitive.getAttribute('JOINTS_0')!;
    const count = node.getSkin()!.listJoints().length;
    expect(weights.getCount()).toBe(positions.getCount());
    for (let i = 0; i < weights.getCount(); i++) {
      const sum = weights.getElement(i, []).reduce((a, b) => a + b, 0);
      if (!(Math.abs(sum - 1) < 1e-4) || bones.getElement(i, []).some((j) => j >= count)) {
        throw Error(id + ' invalid binding at vertex ' + i);
      }
    }
  }
}, 30000);
