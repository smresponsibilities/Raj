import type { HeroId } from '../assets/manifest';

export const FORM_HP: Record<HeroId, number> = {
  raj: 100,
  mahi: 150,
  bhasma: 100,
  kaka: 130,
  makad_singh: 90,
  naga: 115,
  mayur: 95,
  avasta: 120,
};

// Keep fractional points internally. Rounding here allows healing by repeated swaps.
export function transferHp(hp: number, oldMaximum: number, next: HeroId): number {
  return Math.min(1, Math.max(0, hp / oldMaximum)) * FORM_HP[next];
}

export function effectiveHit(hp: number, amount: number): number {
  return Number.isFinite(amount) ? Math.min(Math.max(0, hp), Math.max(0, amount)) : 0;
}
