import type { ElementId, HeroId } from '../assets/manifest';
import type { MoveSpec } from './CombatTypes';

export const ENERGY_MAX = 100;
export const SWAP_ENERGY_COST = 20;
export const QUICK_SWAP_ENERGY_COST = 8;
export const SWAP_COOLDOWN = 1.2;
export const ENERGY_REGEN_PER_SECOND = 12;
export const BELT_SLOWMO_SCALE = 0.25;
export const HIT_INVULNERABILITY = 0.45;
export const WEAKNESS_MULTIPLIER = 1.35;
export const TRAINING_DUMMY_HP = 999_999;

export interface DamageCalcInput {
  baseDamage: number;
  attackElement: ElementId;
  targetWeakness: ElementId;
  scale?: number;
  random?: number;
}

export interface DamageCalcResult {
  amount: number;
  weaknessMultiplier: number;
  crit: boolean;
}

/**
 * Single source of truth for damage math: element weakness bonus + a seeded
 * crit roll (>=0.86) so numbers stay deterministic in tests and gameplay.
 */
export function calculateDamage(input: DamageCalcInput): DamageCalcResult {
  const scale = input.scale ?? 1;
  const weaknessMultiplier =
    input.targetWeakness !== 'none' && input.attackElement === input.targetWeakness ? WEAKNESS_MULTIPLIER : 1;
  const roll = input.random ?? 0;
  const crit = roll >= 0.86;
  const critMultiplier = crit ? 1.5 : 1;
  const amount = Math.max(1, Math.round(input.baseDamage * scale * weaknessMultiplier * critMultiplier));
  return { amount, weaknessMultiplier, crit };
}

export function enemyElementForWeakness(weakness: ElementId): ElementId {
  if (weakness === 'red') return 'fire';
  return weakness;
}

export function moveEnergyForSwap(currentEnergy: number, cost: number, masterControl: boolean): number {
  if (masterControl) return currentEnergy;
  return Math.max(0, currentEnergy - cost);
}

export function canAffordSwap(
  currentEnergy: number,
  swapCooldownRemaining: number,
  targetId: HeroId,
  currentId: HeroId,
  unlocked: readonly HeroId[],
  masterControl: boolean,
): { allowed: boolean; reason: string } {
  if (targetId === currentId) return { allowed: false, reason: 'Already transformed' };
  if (!unlocked.includes(targetId)) return { allowed: false, reason: 'Locked in Adventure' };
  if (masterControl) return { allowed: true, reason: '' };
  if (swapCooldownRemaining > 0) return { allowed: false, reason: 'Belt recharging' };
  if (currentEnergy < SWAP_ENERGY_COST) return { allowed: false, reason: 'Not enough energy' };
  return { allowed: true, reason: '' };
}

export function beltWheelSelection(
  pointerAngle: number,
  slotCount: number,
  offsetSlots: number,
): number {
  if (slotCount <= 0) return 0;
  const step = (Math.PI * 2) / slotCount;
  // Slot 0 sits at the top of the wheel (-PI/2); angle 0 (+X) is slotCount/4.
  const raw = Math.round((pointerAngle + Math.PI / 2) / step) + offsetSlots;
  return ((raw % slotCount) + slotCount) % slotCount;
}

export function moveDamageWithWeakness(move: MoveSpec, targetWeakness: ElementId, roll: number): DamageCalcResult {
  return calculateDamage({
    baseDamage: move.damage,
    attackElement: move.element,
    targetWeakness,
    random: roll,
  });
}

/** Resolves the belt energy regen and cooldown tick in a pure, testable step. */
export function tickBeltTimers(
  state: { energy: number; swapCooldown: number; regenEnabled: boolean },
  dt: number,
  masterControl: boolean,
): void {
  state.swapCooldown = Math.max(0, state.swapCooldown - dt);
  if (state.regenEnabled && !masterControl) {
    state.energy = Math.min(ENERGY_MAX, state.energy + ENERGY_REGEN_PER_SECOND * dt);
  } else if (masterControl) {
    state.energy = ENERGY_MAX;
  }
}

/** Maps a hero id to the mission that unlocks it in Adventure mode. */
export const ADVENTURE_UNLOCK: Record<HeroId, number> = {
  raj: -1,
  mahi: -1,
  bhasma: -1,
  kaka: -1,
  makad_singh: 0,
  naga: 1,
  mayur: 2,
  avasta: 3,
};
