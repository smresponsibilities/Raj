import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { CombatSystem, type CombatHooks } from '../../src/combat/CombatSystem';
import { FORM_HP, effectiveHit, transferHp } from '../../src/combat/Health';
import { AnimationRig } from '../../src/engine/AnimationRig';
import type { CharacterInstance } from '../../src/engine/AssetLoader';
import type { PlayerController } from '../../src/player/PlayerController';
import type { VfxManager } from '../../src/vfx/VfxManager';
import type { CityWorldHandle } from '../../src/world/MysticCityBuilder';

describe('combat feedback', () => {
  it('keeps fractional HP through repeated form swaps and caps overkill', () => {
    let hp = 41;
    for (let i = 0; i < 40; i++) {
      hp = transferHp(hp, FORM_HP.raj, 'makad_singh');
      hp = transferHp(hp, FORM_HP.makad_singh, 'mahi');
      hp = transferHp(hp, FORM_HP.mahi, 'raj');
    }
    expect(hp).toBeCloseTo(41, 8);
    expect(effectiveHit(7, 65)).toBe(7);
    expect(effectiveHit(7, -10)).toBe(0);
    expect(effectiveHit(7, NaN)).toBe(0);
  });

  it('fits animation to the move clock even on immediate replay', () => {
    const mixer = new THREE.AnimationMixer(new THREE.Group());
    const rig = new AnimationRig({
      mixer,
      animations: [new THREE.AnimationClip('Counter', 1, [])],
    } as unknown as CharacterInstance);
    for (const seconds of [0.34, 0.5]) {
      rig.play('Counter', 0.03, true, 1, seconds);
      expect(rig.update(seconds / 2)).toBe(false);
      expect(rig.getAction('Counter')?.time).toBeCloseTo(0.5);
      expect(rig.update(seconds / 2)).toBe(true);
    }
  });

  it('returns a parried bolt once and refunds the guard cost', () => {
    const pos = new THREE.Vector3(0, 1, 0);
    const player = {
      heroId: 'raj',
      pos,
      getChestPosition: (v: THREE.Vector3) => v.copy(pos),
      getCapsuleRadius: () => 0.3,
      resolveDefense: vi.fn(() => ({ outcome: 'parry', damage: 0, energyRefund: 20 })),
    };
    const hooks = {
      onDefenseEnergy: vi.fn(),
      onParry: vi.fn(),
      onSound: vi.fn(),
      onHitstop: vi.fn(),
      getIncomingDamageScale: () => 1,
    };
    const combat = new CombatSystem({
      scene: new THREE.Scene(),
      player: player as unknown as PlayerController,
      hooks: hooks as unknown as CombatHooks,
      getTargets: () => [],
      city: { arenaRadius: 20 } as CityWorldHandle,
      vfx: { spawnShockwave: vi.fn(), spawnFlash: vi.fn(), spawnGuardShield: vi.fn() } as unknown as VfxManager,
    });
    combat.spawnEnemyProjectile(
      'shadow',
      0xff00ff,
      'shadow',
      pos.clone(),
      new THREE.Vector3(0, 0, 1),
      10,
      20,
      1,
      0.25,
    );
    combat.updateFixed(0.016);
    const shot = combat.projectiles[0];
    expect(shot.active).toBe(true);
    expect(shot.owner).toBe('player');
    expect(shot.vel.z).toBeLessThan(0);
    expect(shot.damage).toBe(30);
    combat.updateFixed(0.016);
    expect(player.resolveDefense).toHaveBeenCalledTimes(1);
    expect(hooks.onDefenseEnergy).toHaveBeenCalledWith(20);
    combat.dispose();
  });
});
