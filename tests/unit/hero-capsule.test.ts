import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { ASSETS, HERO_IDS } from '../../src/assets/manifest';
import { PhysicsWorld } from '../../src/engine/PhysicsWorld';
import type { CharacterInstance } from '../../src/engine/AssetLoader';
import { PlayerController } from '../../src/player/PlayerController';

it('places every selected hero on the floor with its own live Rapier capsule', async () => {
  const physics = await PhysicsWorld.create();
  try {
    const heroInstances = new Map(
      HERO_IDS.map((id) => {
        const root = new THREE.Group();
        const instance = { root, mixer: new THREE.AnimationMixer(root), animations: [] };
        return [id, instance as unknown as CharacterInstance] as const;
      }),
    );
    type Options = ConstructorParameters<typeof PlayerController>[0];
    const player = new PlayerController({
      assets: {} as Options['assets'],
      physics,
      heroInstances,
      scene: new THREE.Scene(),
      city: {} as Options['city'],
      springArm: {} as Options['springArm'],
      callbacks: { onCameraSpec: vi.fn() } as unknown as Options['callbacks'],
    });
    for (const id of HERO_IDS) {
      player.resetForHero(id, 0, 12);
      physics.step();
      const capsule = physics.world.colliders.getAll()[0];
      expect(capsule.radius(), id).toBeCloseTo(ASSETS[id].capsule.radius);
      expect(capsule.halfHeight(), id).toBeCloseTo(ASSETS[id].capsule.halfHeight);
      expect(capsule.translation().y - capsule.halfHeight() - capsule.radius(), id).toBeCloseTo(0, 5);
    }
  } finally {
    physics.dispose();
  }
}, 30000);
