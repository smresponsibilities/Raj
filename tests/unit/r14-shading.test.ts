import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  CEL_INK_THICKNESS_LOD0,
  CEL_INK_THICKNESS_LOD2,
  applyCelShading,
  buildCelGradientMap,
  buildPackedCelUtility,
  classifyCelRole,
  profileForCharacter,
  setCelOutlineLod,
} from '../../src/engine/CelShading';
import {
  FINISHER_HITSTOP,
  clampFinisherHitstop,
  finisherHitstopFor,
  finisherSmearFor,
  listFinisherSmears,
  steppedSnapStep,
} from '../../src/combat/CombatFeel';

const CHARACTERS = [
  'raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta',
  'demon_scout', 'asudhama', 'kaalicharan', 'vizukama', 'zohak',
];

describe('R14-3-T2 Guilty Gear cel shading', () => {
  it('keeps cloth/skin matte roughness in 0.75-0.86 and trim speculars in 0.25-0.38', () => {
    for (const id of CHARACTERS) {
      const profile = profileForCharacter(id);
      expect(profile.clothRoughness, id).toBeGreaterThanOrEqual(0.75);
      expect(profile.clothRoughness, id).toBeLessThanOrEqual(0.86);
      expect(profile.skinRoughness, id).toBeGreaterThanOrEqual(0.75);
      expect(profile.skinRoughness, id).toBeLessThanOrEqual(0.86);
      expect(profile.metalRoughness, id).toBeGreaterThanOrEqual(0.25);
      expect(profile.metalRoughness, id).toBeLessThanOrEqual(0.38);
      expect(profile.inkThickness, id).toBeGreaterThan(0);
    }
    expect(CEL_INK_THICKNESS_LOD0).toBe(0.006);
    expect(CEL_INK_THICKNESS_LOD2).toBe(0);
  });

  it('packs shadow-bias / metallic / rim / ink into the utility texture channels', () => {
    const profile = profileForCharacter('raj');
    const tex = buildPackedCelUtility(profile);
    expect(tex.image.width).toBe(64);
    expect(tex.image.height).toBe(64);
    const data = tex.image.data as Uint8Array;
    const center = (31 * 64 + 31) * 4;
    expect(data[center]).toBeGreaterThan(0);
    expect(data[center + 1]).toBe(Math.round(profile.metallicMask * 255));
    expect(data[center + 2]).toBeGreaterThan(0);
    expect(data[center + 3]).toBeGreaterThan(0);
    const gradient = buildCelGradientMap(profile);
    const gdata = gradient.image.data as Uint8Array;
    expect(gdata[0]).toBe(0);
    expect(gdata[(gradient.image.width - 1) * 4]).toBeGreaterThan(150);
  });

  it('converts matte materials to 2-tone toon and adds LOD0 ink outlines that fade on LOD2', () => {
    const root = new THREE.Group();
    const geometry = new THREE.BoxGeometry(0.6, 1.8, 0.3);
    const cloth = new THREE.MeshStandardMaterial({ name: 'RajAtlas', roughness: 0.9 });
    const metal = new THREE.MeshStandardMaterial({ name: 'gold_trim', metalness: 0.95, roughness: 0.5 });
    expect(classifyCelRole(cloth)).toBe('matte');
    expect(classifyCelRole(metal)).toBe('trim');
    const clothMesh = new THREE.Mesh(geometry, cloth);
    clothMesh.name = 'RajBody';
    const trimMesh = new THREE.Mesh(geometry, metal);
    trimMesh.name = 'RajBuckle';
    root.add(clothMesh, trimMesh);
    const stats = applyCelShading(root, profileForCharacter('raj'), { outline: true, lodLevel: 0 });
    expect(stats.matteMaterials).toBe(1);
    expect(stats.trimMaterials).toBe(1);
    expect(clothMesh.material).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(clothMesh.material.userData.packedUtility).toBeInstanceOf(THREE.DataTexture);
    expect((clothMesh.material as unknown as THREE.MeshToonMaterial).gradientMap).toBeInstanceOf(THREE.DataTexture);
    const trimMat = trimMesh.material as THREE.MeshStandardMaterial;
    expect(trimMat.roughness).toBeGreaterThanOrEqual(0.25);
    expect(trimMat.roughness).toBeLessThanOrEqual(0.38);
    expect(stats.outlineMeshes).toBeGreaterThanOrEqual(2);
    let outlines = 0;
    root.traverse((o) => {
      if (o.userData?.celOutline) outlines += 1;
    });
    expect(outlines).toBeGreaterThanOrEqual(2);
    setCelOutlineLod(root, 2);
    root.traverse((o) => {
      if (o.userData?.celOutline) expect(o.visible).toBe(false);
    });
  });
});

describe('R14-3-T3 finisher hitstop, stepped snaps and smear specs', () => {
  it('clamps finisher hitstop to 40-65 ms', () => {
    expect(FINISHER_HITSTOP).toEqual({ minMs: 40, maxMs: 65 });
    expect(clampFinisherHitstop(12)).toBe(40);
    expect(clampFinisherHitstop(120)).toBe(65);
    expect(finisherHitstopFor({ slot: 'special', hitstopMs: 70, kind: 'aoe', impact: 'shockwave' })).toBe(65);
    expect(finisherHitstopFor({ slot: 'attack1', hitstopMs: 25, kind: 'melee-arc', impact: 'hit' })).toBe(25);
  });

  it('provides smear / squash specs for all six featured finishers', () => {
    const kinds = new Set(listFinisherSmears().map((s) => s.kind));
    for (const kind of ['charge-squash', 'sonic-dive', 'fire-palm', 'electric-fang', 'diamond-feather', 'purifying-beam']) {
      expect(kinds.has(kind as never)).toBe(true);
    }
    expect(finisherSmearFor('mahi', 'attack2')?.kind).toBe('charge-squash');
    expect(finisherSmearFor('kaka', 'attack2')?.kind).toBe('sonic-dive');
    expect(finisherSmearFor('bhasma', 'special')?.kind).toBe('fire-palm');
    expect(finisherSmearFor('naga', 'attack2')?.kind).toBe('electric-fang');
    expect(finisherSmearFor('mayur', 'ultimate')?.kind).toBe('diamond-feather');
    expect(finisherSmearFor('avasta', 'ultimate')?.kind).toBe('purifying-beam');
    expect(finisherSmearFor('raj', 'attack1')).toBeNull();
  });

  it('steps animation time to held keyframes inside the snap window', () => {
    const first = steppedSnapStep(0.02, 0, 12, 1);
    expect(first.advance).toBe(0);
    expect(first.remainder).toBeCloseTo(0.02, 5);
    const second = steppedSnapStep(0.07, first.remainder, 12, 1);
    expect(second.advance).toBeCloseTo(1 / 12, 5);
    expect(second.snapped).toBe(true);
    const smooth = steppedSnapStep(0.02, 0, 12, 0);
    expect(smooth.advance).toBeCloseTo(0.02, 5);
  });
});
