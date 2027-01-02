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
    expect(extras.raj_source, id).toBe('turnaround-loft');
    expect(fs.existsSync(String(extras.raj_provenance)), id).toBe(true);
    const primitive = node.getMesh()!.listPrimitives()[0];
    expect(primitive.getAttribute('TANGENT'), id).toBeTruthy();
    if (id === 'naga') {
      const joints = node.getSkin()!.listJoints();
      for (const side of ['.L', '.R']) {
        const hand = joints.find((joint) => joint.getName() === 'Hand' + side)!;
        const elbow = hand.getParentNode()!;
        expect(elbow.getName()).toBe('Forearm' + side);
        expect(elbow.getParentNode()!.getName()).toBe('UpperArm' + side);
        for (const name of ['Guard', 'Parry', 'Counter']) {
          const clip = root.listAnimations().find((clip) => clip.getName() === name)!;
          expect(
            clip.listChannels().some((channel) => channel.getTargetNode() === elbow),
            name,
          ).toBe(true);
        }
      }
    }
    const positions = primitive.getAttribute('POSITION')!;
    expect(positions.getMax([])[2] - positions.getMin([])[2], id).toBeGreaterThan(0.18);
    const weights = primitive.getAttribute('WEIGHTS_0')!;
    const bones = primitive.getAttribute('JOINTS_0')!;
    const count = node.getSkin()!.listJoints().length;
    const used = new Set<number>();
    for (let i = 0; i < weights.getCount(); i++) {
      const row = bones.getElement(i, []);
      weights.getElement(i, []).forEach((w, k) => {
        if (w > 0.05) used.add(row[k]);
      });
    }
    const joints = node.getSkin()!.listJoints();
    function checkControl(name: string, action: string, moves = true) {
      const index = joints.findIndex((j) => j.getName() === name);
      expect(used.has(index), id + ' unweighted ' + name).toBe(true);
      const track = root
        .listAnimations()
        .find((a) => a.getName() === action)!
        .listChannels()
        .find((c) => c.getTargetNode() === joints[index])!;
      expect(track, id + ' missing ' + name).toBeDefined();
      const output = track.getSampler()!.getOutput()!;
      const rest = output.getElement(0, []);
      const changed = Array.from({ length: output.getCount() }, (_, i) => output.getElement(i, [])).some(
        (v) => v.some((component, k) => Math.abs(component - rest[k]) > 0.01),
      );
      expect(changed, id + ' ' + name + ' in ' + action).toBe(moves);
    }
    for (const side of ['.L', '.R']) {
      if (id === 'raj' || id === 'avasta') {
        checkControl('Lid' + side, 'Idle');
        checkControl('Brow' + side, 'Attack1');
        checkControl('Lip' + side, 'HitReact');
      }
      if (id === 'makad_singh' || id.startsWith('demon_scout')) continue;
      const gripping = side === '.R' && ['avasta', 'vizukama', 'zohak'].includes(id);
      for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Little'])
        for (const segment of [1, 2]) checkControl(digit + segment + side, 'Attack1', !gripping);
    }
    expect(weights.getCount()).toBe(positions.getCount());
    for (let i = 0; i < weights.getCount(); i++) {
      const sum = weights.getElement(i, []).reduce((a, b) => a + b, 0);
      if (!(Math.abs(sum - 1) < 1e-4) || bones.getElement(i, []).some((j) => j >= count)) {
        throw Error(id + ' invalid binding at vertex ' + i);
      }
    }
  }
}, 30000);

it('keeps final references, hand sockets and articulated attack tracks on the shipped roster', async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const sheets: Record<string, number> = {
    raj: 78,
    bhasma: 80,
    makad_singh: 82,
    mayur: 84,
    avasta: 85,
    vizukama: 88,
    zohak: 89,
  };
  const attachments: Record<string, Record<string, string>> = {
    avasta: { chakra_staff: 'Hand.R' },
    zohak: { crystal_spear: 'Hand.R' },
    vizukama: { vizukama_sword: 'Hand.R' },
    kaka: { kaka_blades_l: 'Forearm.L', kaka_blades_r: 'Forearm.R' },
    kaalicharan: { kaalicharan_wings: 'Chest' },
  };
  for (const id of roster.immutable_asset_ids) {
    const root = (await io.read('public/assets/models/characters/' + id + '.glb')).getRoot();
    const mesh = root.listNodes().find((n) => n.getSkin())!;
    if (sheets[id])
      expect(mesh.getExtras().raj_provenance).toContain(
        '/aaa_3d_turnarounds/input_file_' + sheets[id] + '.png',
      );
    const mounts = root.listNodes().filter((n) => n.getExtras().attachment);
    expect(
      Object.fromEntries(mounts.map((n) => [n.getExtras().attachment, n.getParentNode()?.getName()])),
    ).toEqual(attachments[id] || {});
    for (const mount of mounts) {
      const prop = (
        await io.read('public/assets/models/attachments/' + mount.getExtras().attachment + '.glb')
      ).getRoot();
      expect(prop.listMeshes().length).toBeGreaterThan(0);
      expect(prop.listSkins()).toHaveLength(0);
      expect(mount.getMesh()).toBeNull();
    }
    const elbows =
      id === 'makad_singh'
        ? ['Leg1_Mid.L', 'Leg1_Mid.R', 'Leg2_Mid.L', 'Leg2_Mid.R']
        : ['Forearm.L', 'Forearm.R'];
    for (const action of ['Attack1', 'Special']) {
      const clip = root.listAnimations().find((a) => a.getName() === action)!;
      for (const name of elbows) {
        const channel = clip
          .listChannels()
          .find((c) => c.getTargetNode()?.getName() === name && c.getTargetPath() === 'rotation');
        const track = channel?.getSampler()?.getOutput();
        expect(track, id + ' ' + action + ' ' + name).toBeTruthy();
        const initial = track!.getElement(0, []);
        const offsets = Array.from({ length: track!.getCount() }, (_, i) =>
          track!.getElement(i, []).reduce((sum, v, j) => sum + v * initial[j], 0),
        );
        expect(Math.min(...offsets.map(Math.abs)), id + ' ' + name).toBeLessThan(0.9999);
      }
    }
  }
}, 30000);

it('publishes all thirteen eight-view sheets with hashes of the actual GLBs', async () => {
  const { createHash } = await import('node:crypto');
  const gallery = 'public/audit/characters/';
  const { labels, hashes } = JSON.parse(fs.readFileSync(gallery + 'roster.json', 'utf8'));
  expect(labels).toHaveLength(8);
  expect(Object.keys(hashes)).toEqual(roster.immutable_asset_ids);
  expect(Object.keys(hashes)).toHaveLength(13);
  for (const [id, hash] of Object.entries(hashes)) {
    const bin = fs.readFileSync('public/assets/models/characters/' + id + '.glb');
    expect(createHash('sha256').update(bin).digest('hex'), id).toBe(hash);
    expect(fs.readFileSync(gallery + id + '.webp').toString('ascii', 8, 12)).toBe('WEBP');
  }
});

it('keeps all nine Mayur plumes and Bhasma’s two fire palms animated', async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const id of ['mayur', 'bhasma']) {
    const doc = await io.read('public/assets/models/characters/' + id + '.glb');
    const clip = doc
      .getRoot()
      .listAnimations()
      .find((a) => a.getName() === 'Special')!;
    const expected =
      id === 'mayur'
        ? Array.from({ length: 9 }, (_, i) => 'Fan_0' + (i + 1))
        : ['FirePalm_L', 'FirePalm_R', 'FlameCrown'];
    for (const name of expected) {
      const channel = clip.listChannels().find((c) => c.getTargetNode()?.getName() === name)!;
      const output = channel.getSampler()!.getOutput()!;
      const start = output.getElement(0, []);
      expect(
        output.getArray()!.some((v: number, i: number) => Math.abs(v - start[i % start.length]) > 0.01),
        name,
      ).toBe(true);
    }
  }
});
