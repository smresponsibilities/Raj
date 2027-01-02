import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { Document } from '@gltf-transform/core';
import {
  SECONDARY_MAX_DEGREES,
  SecondaryMotionLayer,
  airStretch,
  classifySecondaryBone,
  decayImpulse,
  secondaryEnergyForClip,
  secondaryRotation,
  squashFromHeightScale,
  stepSpring,
  type SecondaryAngles,
} from '../../src/engine/AnimationPolish';
import { AnimationRig } from '../../src/engine/AnimationRig';
import type { CharacterInstance } from '../../src/engine/AssetLoader';
import { bakeCombatClips } from '../../scripts/combat-clips.mjs';

const DEG = Math.PI / 180;

function buildRuntimeRigRoot(): THREE.Group {
  // Sanitized runtime bone names: GLTFLoader strips the authored dots.
  const names = [
    'Hips',
    'Cape1C',
    'Cape2C',
    'Tail1',
    'Fan_01',
    'HoodL',
    'Wing1L',
    'SerpentA1',
    'Arm2_UpperL',
    'Leg1_MidL',
    'NagaSpine02',
  ];
  const root = new THREE.Group();
  for (const name of names) {
    const bone = new THREE.Bone();
    bone.name = name;
    root.add(bone);
  }
  return root;
}

describe('animation polish', () => {
  it('classifies secondary appendage bones in authored and sanitized names', () => {
    expect(classifySecondaryBone('Cape1.L')).toMatchObject({ kind: 'cape', chain: 'cape:L', index: 1, side: 1 });
    expect(classifySecondaryBone('Cape2C')).toMatchObject({ kind: 'cape', index: 2, side: 0 });
    expect(classifySecondaryBone('Tail3')).toMatchObject({ kind: 'tail', index: 3 });
    expect(classifySecondaryBone('Fan_07')).toMatchObject({ kind: 'fan', index: 7 });
    expect(classifySecondaryBone('HoodR')).toMatchObject({ kind: 'hood', side: -1 });
    expect(classifySecondaryBone('Wing2.L')).toMatchObject({ kind: 'wing', chain: 'wing:L', index: 2 });
    expect(classifySecondaryBone('SerpentB4')).toMatchObject({ kind: 'serpent', chain: 'serpent:B', index: 4 });
    expect(classifySecondaryBone('Arm2_Hand.R')).toMatchObject({ kind: 'arm2', index: 2, side: -1 });
    expect(classifySecondaryBone('Leg3_LowerL')).toMatchObject({ kind: 'spiderLeg', index: 2, side: 1 });
    expect(classifySecondaryBone('Abdomen2')).toMatchObject({ kind: 'spiderBody', index: 2 });
    expect(classifySecondaryBone('NagaSpine07')).toMatchObject({ kind: 'nagaSpine', index: 7 });
    // Upper serpent spine is authored by the clips themselves.
    expect(classifySecondaryBone('NagaSpine14')).toBeNull();
    expect(classifySecondaryBone('Hips')).toBeNull();
    expect(classifySecondaryBone('ThighL')).toBeNull();
    expect(classifySecondaryBone('')).toBeNull();
  });

  it('maps every clip to bounded secondary drive', () => {
    expect(secondaryEnergyForClip('Idle')).toBeLessThan(0.3);
    expect(secondaryEnergyForClip('Counter')).toBe(1);
    expect(secondaryEnergyForClip('Run')).toBeGreaterThan(0.7);
    expect(secondaryEnergyForClip('SomeNewAttack')).toBeGreaterThan(0.5);
    expect(secondaryEnergyForClip('')).toBe(0);
    for (const name of ['Idle', 'Run', 'Jump', 'Attack1', 'Ultimate', 'Guard', 'Parry', 'Counter', 'Land', 'Dash', 'Fly', 'Slither', 'HypnoDance']) {
      const energy = secondaryEnergyForClip(name);
      expect(energy).toBeGreaterThanOrEqual(0);
      expect(energy).toBeLessThanOrEqual(1);
    }
  });

  it('settles squash and stretch with stable math', () => {
    const spring = { value: 0.86, velocity: -0.2 };
    for (let i = 0; i < 600; i++) stepSpring(spring, 1, 1 / 60);
    expect(spring.value).toBeCloseTo(1, 2);
    expect(Math.abs(spring.velocity)).toBeLessThan(0.05);

    const wild = { value: 1, velocity: 0 };
    stepSpring(wild, 1, 5);
    expect(Number.isFinite(wild.value)).toBe(true);
    expect(Number.isFinite(wild.velocity)).toBe(true);

    const squash = squashFromHeightScale(0.84);
    expect(squash.y).toBeCloseTo(0.84, 6);
    expect(squash.y * squash.xz * squash.xz).toBeCloseTo(1, 6);
    expect(airStretch(0)).toBe(1);
    expect(airStretch(22)).toBeGreaterThan(1);
    expect(airStretch(220)).toBeCloseTo(1.055, 3);

    expect(decayImpulse(1, 0, 7)).toBe(1);
    expect(decayImpulse(1, 0.1, 7)).toBeLessThan(1);
    expect(decayImpulse(0.0001, 10, 9)).toBe(0);
  });

  it('keeps secondary rotations bounded and responsive to speed and kick', () => {
    const out: SecondaryAngles = { x: 0, y: 0, z: 0 };
    const cape = classifySecondaryBone('Cape2.C')!;
    const calm = { ...secondaryRotation(cape, 1.3, 0.1, 0, 0, 0, out) };
    const moving = { ...secondaryRotation(cape, 1.3, 1, 1.6, 0, 1, out) };
    expect(Math.abs(moving.x)).toBeGreaterThan(Math.abs(calm.x));

    const specs = [
      'Cape1.L',
      'Tail2',
      'Fan_02',
      'Hood.R',
      'Wing1.L',
      'SerpentA3',
      'Arm2_Fore.R',
      'Leg2_Mid.L',
      'Abdomen3',
      'NagaSpine05',
    ].map((name) => classifySecondaryBone(name)!);
    for (const spec of specs) {
      for (let i = 0; i < 40; i++) {
        const a = secondaryRotation(spec, i * 0.37, 1.4, 1.5, -1, 1, out);
        expect(Math.abs(a.x)).toBeLessThanOrEqual(SECONDARY_MAX_DEGREES);
        expect(Math.abs(a.y)).toBeLessThanOrEqual(SECONDARY_MAX_DEGREES);
        expect(Math.abs(a.z)).toBeLessThanOrEqual(SECONDARY_MAX_DEGREES);
      }
    }
  });

  it('drives secondary bones without touching the body and never compounds', () => {
    const root = buildRuntimeRigRoot();
    const layer = new SecondaryMotionLayer(root);
    expect(layer.boneCount).toBe(10);
    expect(layer.kinds).toEqual(
      expect.arrayContaining(['cape', 'tail', 'fan', 'hood', 'wing', 'serpent', 'arm2', 'spiderLeg', 'nagaSpine']),
    );
    const rest = new THREE.Quaternion();
    const hips = root.getObjectByName('Hips')!;
    const cape = root.getObjectByName('Cape1C')!;
    layer.apply(0.9, 1, 1.2, 0.4, 0.5);
    expect(hips.quaternion.angleTo(rest)).toBe(0);
    expect(cape.quaternion.angleTo(rest)).toBeGreaterThan(0);
    expect(cape.quaternion.angleTo(rest)).toBeLessThan(SECONDARY_MAX_DEGREES * 2 * DEG);

    const first = cape.quaternion.clone();
    for (let i = 0; i < 80; i++) {
      layer.restore();
      layer.capture();
      layer.apply(0.9, 1, 1.2, 0.4, 0.5);
    }
    expect(cape.quaternion.angleTo(first)).toBeLessThan(1e-6);

    layer.restore();
    expect(cape.quaternion.angleTo(rest)).toBeLessThan(1e-9);

    // A mixer-driven pose becomes the new base; the delta is layered on top.
    const clipPose = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, 0));
    cape.quaternion.copy(clipPose);
    layer.capture();
    layer.apply(1.4, 1, 0, 0, 0);
    expect(cape.quaternion.angleTo(clipPose)).toBeGreaterThan(0);
    expect(cape.quaternion.angleTo(rest)).toBeLessThan(Math.PI / 3);
  });

  it('layers secondary motion over AnimationMixer clips without drift', () => {
    const root = buildRuntimeRigRoot();
    const idle = new THREE.AnimationClip('Idle', 1, [
      new THREE.QuaternionKeyframeTrack('Cape1C.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
      new THREE.QuaternionKeyframeTrack('Hips.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    ]);
    const counter = new THREE.AnimationClip('Counter', 0.4, [
      new THREE.QuaternionKeyframeTrack('Hips.quaternion', [0, 0.4], [0, 0, 0, 1, 0, 0, 0, 1]),
    ]);
    const mixer = new THREE.AnimationMixer(root);
    const instance = { mixer, animations: [idle, counter], model: root } as unknown as CharacterInstance;
    const rig = new AnimationRig(instance);
    expect(rig.secondaryBoneCount).toBe(10);
    rig.setMotion(1.2, 0.3);
    rig.play('Idle', 0.01);

    const cape = root.getObjectByName('Cape1C')!;
    const rest = new THREE.Quaternion();
    let maxAngle = 0;
    for (let i = 0; i < 120; i++) {
      rig.update(1 / 60);
      const angle = cape.quaternion.angleTo(rest);
      expect(Number.isFinite(angle)).toBe(true);
      maxAngle = Math.max(maxAngle, angle);
    }
    expect(maxAngle).toBeGreaterThan(0);
    expect(maxAngle).toBeLessThan(SECONDARY_MAX_DEGREES * 2 * DEG);

    // Counter keys no cape track: the cape must stay alive and bounded instead
    // of freezing or accumulating rotation frame after frame.
    rig.play('Counter', 0.03, true, 1, 0.34);
    maxAngle = 0;
    for (let i = 0; i < 90; i++) {
      rig.update(1 / 60);
      const angle = cape.quaternion.angleTo(rest);
      expect(Number.isFinite(angle)).toBe(true);
      maxAngle = Math.max(maxAngle, angle);
    }
    expect(maxAngle).toBeLessThan(SECONDARY_MAX_DEGREES * 2 * DEG);
    rig.stopAll();
    expect(Number.isFinite(cape.quaternion.x + cape.quaternion.y + cape.quaternion.z + cape.quaternion.w)).toBe(true);
  });
});

function buildSyntheticCharacterDoc() {
  const doc = new Document();
  doc.createBuffer();
  const names = [
    'Hips',
    'Spine',
    'Chest',
    'Head',
    'Neck',
    'Thigh.L',
    'Thigh.R',
    'Shin.L',
    'Shin.R',
    'Foot.L',
    'Foot.R',
    'UpperArm.L',
    'UpperArm.R',
    'Forearm.L',
    'Forearm.R',
    'Hand.L',
    'Hand.R',
    'Cape1.L',
    'Cape1.C',
    'Cape1.R',
    'Cape2.C',
    'Tail1',
    'Tail2',
    'Fan_01',
    'Fan_02',
    'Hood.L',
    'Hood.R',
    'Wing1.L',
    'Wing1.R',
    'SerpentA1',
    'SerpentA2',
    'SerpentB1',
    'Arm2_Upper.L',
    'Arm2_Fore.L',
    'Arm2_Hand.L',
    'Leg1_Upper.L',
    'Leg1_Mid.L',
    'Leg1_Lower.L',
    'Leg1_Upper.R',
    'Leg1_Mid.R',
    'Leg1_Lower.R',
    'NagaSpine01',
    'NagaSpine12',
    'NagaSpine16',
    'Jaw',
    'Abdomen1',
    'Mandible.L',
    'Mandible.R',
  ];
  const armature = doc.createNode('Armature');
  const nodes = names.map((name) => {
    const node = doc.createNode(name);
    if (name === 'Hips') node.setTranslation([0, 1, 0]);
    return node;
  });
  armature.addChild(nodes[0]);
  const skin = doc.createSkin('Skin');
  for (const node of nodes) skin.addJoint(node);
  const ibm = doc.createAccessor('IBM').setType('MAT4');
  const matrices = new Float32Array(nodes.length * 16);
  for (let i = 0; i < nodes.length; i++) {
    matrices[i * 16] = 1;
    matrices[i * 16 + 5] = 1;
    matrices[i * 16 + 10] = 1;
    matrices[i * 16 + 15] = 1;
  }
  ibm.setArray(matrices);
  skin.setInverseBindMatrices(ibm);
  return { doc, skin, nodes };
}

describe('baked combat clips', () => {
  it('keys every joint and keeps every appendage moving in all five clips', () => {
    for (const id of ['raj', 'mahi', 'naga', 'makad_singh']) {
      const { doc, skin, nodes } = buildSyntheticCharacterDoc();
      bakeCombatClips(doc, skin, id);
      const animations = doc.getRoot().listAnimations();
      expect(animations.map((a) => a.getName()).sort()).toEqual(['Counter', 'Dash', 'Guard', 'Land', 'Parry']);
      for (const anim of animations) {
        const rotations = anim.listChannels().filter((c) => c.getTargetPath() === 'rotation');
        const targets = new Set(rotations.map((c) => c.getTargetNode()!.getName()));
        expect(targets.size, `${id}:${anim.getName()}`).toBe(nodes.length);
        for (const channel of anim.listChannels()) {
          const output = channel.getSampler()!.getOutput()!;
          const values = output.getArray()!;
          for (let i = 0; i < values.length; i++) {
            expect(Number.isFinite(values[i]), `${id}:${anim.getName()}:${channel.getTargetNode()!.getName()}`).toBe(true);
          }
          if (channel.getTargetPath() === 'rotation') {
            for (let i = 0; i < output.getCount(); i++) {
              const q = output.getElement(i, []);
              expect(Math.hypot(q[0], q[1], q[2], q[3])).toBeCloseTo(1, 4);
            }
          }
        }
        const animals = id === 'naga' || id === 'makad_singh';
        const translationChannels = anim.listChannels().filter((c) => c.getTargetPath() === 'translation');
        expect(translationChannels.length, `${id}:${anim.getName()}`).toBe(animals ? 0 : 1);

        for (const appendage of ['Cape1.C', 'Tail1', 'Fan_01', 'Hood.L', 'Wing1.L', 'SerpentA1', 'Arm2_Upper.L', 'Leg1_Mid.L', 'NagaSpine01']) {
          const node = nodes.find((n) => n.getName() === appendage)!;
          const channel = rotations.find((c) => c.getTargetNode() === node)!;
          const output = channel.getSampler()!.getOutput()!;
          const first = output.getElement(0, []);
          let moved = false;
          for (let i = 1; i < output.getCount(); i++) {
            const q = output.getElement(i, []);
            const delta = Math.abs(q[0] - first[0]) + Math.abs(q[1] - first[1]) + Math.abs(q[2] - first[2]) + Math.abs(q[3] - first[3]);
            if (delta > 1e-4) moved = true;
          }
          expect(moved, `${id}:${anim.getName()}:${appendage}`).toBe(true);
        }
      }
    }
  });
});
