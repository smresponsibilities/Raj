import { it, expect } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { KavachTrial, STONES } from '../../src/world/KavachTrial';
import { PhysicsWorld } from '../../src/engine/PhysicsWorld';

it('requires ordered landings and cleans up all seven colliders on restart or exit', async () => {
  const physics = await PhysicsWorld.create();
  const trial = new KavachTrial(physics);
  const at = (i: number) => new Vector3().copy(STONES[i]);
  try {
    trial.start();
    trial.start();
    expect(physics.world.colliders.len()).toBe(STONES.length);
    expect(trial.step(at(1), true, 0)).toBe(false);
    expect(trial.step(at(0), false, 0)).toBe(false);
    expect(trial.step(at(0).setY(0), true, 0)).toBe(false);
    for (let i = 0; i < STONES.length; i++) {
      expect(trial.step(at(i), true, i)).toBe(true);
      expect(trial.step(at(i), true, i)).toBe(false);
    }
    expect(trial.progress).toBe(7);
    trial.stop();
    expect(physics.world.colliders.len()).toBe(0);
    expect(trial.group.visible).toBe(false);
  } finally {
    trial.dispose();
    physics.dispose();
  }
});
