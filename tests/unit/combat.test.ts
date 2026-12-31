import { describe, expect, it } from 'vitest';
import {
  ENERGY_MAX,
  QUICK_SWAP_ENERGY_COST,
  SWAP_COOLDOWN,
  SWAP_ENERGY_COST,
  canAffordSwap,
  calculateDamage,
  beltWheelSelection,
  enemyElementForWeakness,
  moveEnergyForSwap,
  tickBeltTimers,
  WEAKNESS_MULTIPLIER,
} from '../../src/combat/CombatRules';
import {
  HERO_ORDER,
  MOVESETS,
  getMoveCooldown,
  getMoveEnergyCost,
  getMoveName,
  getMoveset,
} from '../../src/combat/Movesets';
import { HERO_IDS } from '../../src/assets/manifest';

describe('combat rules', () => {
  it('applies a 1.35x weakness bonus and a deterministic crit', () => {
    const normal = calculateDamage({ baseDamage: 100, attackElement: 'mystic', targetWeakness: 'mystic', random: 0.2 });
    expect(normal.weaknessMultiplier).toBe(WEAKNESS_MULTIPLIER);
    expect(normal.amount).toBe(Math.round(100 * WEAKNESS_MULTIPLIER));
    expect(normal.crit).toBe(false);

    const crit = calculateDamage({ baseDamage: 100, attackElement: 'fire', targetWeakness: 'water', random: 0.95 });
    expect(crit.weaknessMultiplier).toBe(1);
    expect(crit.crit).toBe(true);
    expect(crit.amount).toBe(150);
  });

  it('maps the red weakness to fire attacks for the player damage check', () => {
    expect(enemyElementForWeakness('red')).toBe('fire');
    expect(enemyElementForWeakness('water')).toBe('water');
  });

  it('enforces belt swap energy, cooldown and unlock rules', () => {
    const og = ['raj', 'mahi', 'bhasma', 'kaka'] as const;
    expect(canAffordSwap(100, 0, 'mahi', 'raj', og, false).allowed).toBe(true);
    expect(canAffordSwap(100, 0, 'raj', 'raj', og, false).allowed).toBe(false);
    expect(canAffordSwap(100, 0, 'naga', 'raj', og, false).reason).toBe('Locked in Adventure');
    expect(canAffordSwap(10, 0, 'mahi', 'raj', og, false).reason).toBe('Not enough energy');
    expect(canAffordSwap(100, 0.5, 'mahi', 'raj', og, false).reason).toBe('Belt recharging');
    expect(canAffordSwap(100, 0.5, 'avasta', 'raj', og, true).allowed).toBe(true);
    expect(moveEnergyForSwap(100, SWAP_ENERGY_COST, false)).toBe(80);
    expect(moveEnergyForSwap(100, SWAP_ENERGY_COST, true)).toBe(100);
    expect(QUICK_SWAP_ENERGY_COST).toBeLessThan(SWAP_ENERGY_COST);
    expect(SWAP_COOLDOWN).toBeGreaterThan(0);
  });

  it('regenerates energy and ticks cooldowns with Master Control overrides', () => {
    const state = { energy: 10, swapCooldown: 0.5, regenEnabled: true };
    tickBeltTimers(state, 2, false);
    expect(state.swapCooldown).toBe(0);
    expect(state.energy).toBeGreaterThan(10);
    expect(state.energy).toBeLessThanOrEqual(ENERGY_MAX);
    tickBeltTimers(state, 0.1, true);
    expect(state.energy).toBe(ENERGY_MAX);
  });

  it('maps pointer angles to radial belt slots', () => {
    expect(beltWheelSelection(-Math.PI / 2, 8, 0)).toBe(0);
    expect(beltWheelSelection(0, 8, 0)).toBe(2);
    expect(beltWheelSelection(Math.PI / 2, 8, 0)).toBe(4);
    expect(beltWheelSelection(Math.PI, 8, 0)).toBe(6);
    expect(beltWheelSelection(-Math.PI / 2 + 0.05, 8, 0)).toBe(0);
  });
});

describe('canon moveset tables', () => {
  it('gives all 8 canon heroes four named moves and unique clips', () => {
    expect(HERO_ORDER).toEqual([...HERO_IDS]);
    for (const heroId of HERO_ORDER) {
      const set = getMoveset(heroId);
      const moves = [set.moves.attack1, set.moves.attack2, set.moves.special, set.moves.ultimate];
      expect(moves.every((m) => m.slot === moves.find((x) => x === m)?.slot)).toBe(true);
      expect(new Set(moves.map((m) => m.name)).size).toBe(4);
      expect(set.moves.attack1.clip).toBe('Attack1');
      expect(set.moves.attack2.clip).toBe('Attack2');
      expect(set.moves.special.clip).toBe('Special');
      expect(set.moves.ultimate.clip).toBe('Ultimate');
      for (const move of moves) {
        expect(move.damage).toBeGreaterThan(0);
        expect(move.cooldown).toBeGreaterThan(0);
        expect(move.clipDuration).toBeGreaterThan(0);
      }
      expect(set.moves.ultimate.energyCost).toBe(50);
      expect(set.traversal.name.length).toBeGreaterThan(3);
    }
  });

  it('implements the canon traversal and move signatures', () => {
    expect(MOVESETS.mahi.traversal.kind).toBe('trample');
    expect(MOVESETS.mahi.moves.attack2.kind).toBe('dash');
    expect(MOVESETS.mahi.moves.attack2.breakPillars).toBe(true);
    expect(MOVESETS.bhasma.traversal.kind).toBe('flame-dash');
    expect(MOVESETS.bhasma.moves.attack1.projectileKind).toBe('fireball');
    expect(MOVESETS.kaka.traversal.kind).toBe('flight');
    expect(MOVESETS.kaka.moves.attack2.kind).toBe('launcher');
    expect(MOVESETS.makad_singh.traversal.kind).toBe('form-toggle');
    expect(MOVESETS.makad_singh.moves.attack1.stun).toBeGreaterThan(1);
    expect(MOVESETS.naga.traversal.waterBoost).toBe(true);
    expect(MOVESETS.naga.movement.runSpeed).toBeGreaterThan(6);
    expect(MOVESETS.mayur.moves.special.kind).toBe('stun-aoe');
    expect(MOVESETS.mayur.moves.attack2.kind).toBe('homing-volley');
    expect(MOVESETS.avasta.moves.ultimate.kind).toBe('beam');
    expect(MOVESETS.avasta.moves.attack1.hits).toBe(2);
    expect(MOVESETS.raj.moves.ultimate.kind).toBe('barrage');
  });

  it('switches cooldowns and energy costs in training mode', () => {
    expect(getMoveCooldown('raj', 'ultimate', false)).toBe(9);
    expect(getMoveCooldown('raj', 'ultimate', true)).toBe(1.6);
    expect(getMoveEnergyCost('raj', 'ultimate', false)).toBe(50);
    expect(getMoveEnergyCost('raj', 'ultimate', true)).toBe(0);
    expect(getMoveName('kaka', 'special')).toBe('Wing Gust');
  });
});
