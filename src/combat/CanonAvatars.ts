import type { HeroId } from '../assets/manifest';

// ---------- Mahi: Red-Rage ----------
export const MAHI_RAGE_MAX = 100;
export const MAHI_RAGE_BANNER_RADIUS = 6.0;
export const MAHI_RAGE_BANNER_RATE = 26;
export const MAHI_RAGE_HIT_GAIN = 14;
export const MAHI_RAGE_DAMAGE_MULT = 1.4;
export const MAHI_RAGE_DEFENSE_MULT = 1.15;
export const MAHI_RAGE_DURATION = 12;
export const MAHI_RAGE_DRAIN = 100 / MAHI_RAGE_DURATION;

export function gainMahiRage(
  current: number,
  nearCrimsonBanner: boolean,
  dt: number,
  hitByRedAttack = false,
): number {
  let gain = 0;
  if (nearCrimsonBanner) gain += MAHI_RAGE_BANNER_RATE * Math.max(0, dt);
  if (hitByRedAttack) gain += MAHI_RAGE_HIT_GAIN;
  return Math.max(0, Math.min(MAHI_RAGE_MAX, current + gain));
}

export function isMahiRaging(rage: number, raging: boolean): boolean {
  return raging || rage >= MAHI_RAGE_MAX;
}

export function mahiRageDamageScale(raging: boolean): number {
  return raging ? MAHI_RAGE_DAMAGE_MULT : 1;
}

export function mahiIncomingDamageScale(raging: boolean): number {
  return raging ? MAHI_RAGE_DEFENSE_MULT : 1;
}

// ---------- Bhasma: canon water weakness ----------
export const BHASMA_WATER_DPS = 4.5;
export const BHASMA_STEAM_INTERVAL = 0.22;

export function bhasmaWaterDrain(inWater: boolean, dt: number): number {
  if (!inWater || dt <= 0) return 0;
  return BHASMA_WATER_DPS * dt;
}

export function bhasmaWaterMoveScale(inWater: boolean): number {
  return inWater ? 0.82 : 1;
}

// ---------- Naga: Kund swim surge ----------
export const NAGA_SWIM_SPEED_MULT = 2.0;
export const NAGA_WATER_SPRINT_MULT = 2.0;

export function nagaSwimSpeedMultiplier(heroId: HeroId, inWater: boolean, swimming: boolean): number {
  if (heroId !== 'naga' || !inWater || !swimming) return 1;
  return NAGA_SWIM_SPEED_MULT;
}

export function nagaSwimBoost(baseSpeed: number, inWater: boolean): number {
  return inWater ? baseSpeed * NAGA_SWIM_SPEED_MULT : baseSpeed;
}

// ---------- Mayur: HypnoDance mind control ----------
export const MAYUR_MIND_CONTROL_SECONDS = 6;
export const MAYUR_MIND_CONTROL_DURATION_ASCENDED = 8;

export function mayurMindControlDuration(ascended: boolean): number {
  return ascended ? MAYUR_MIND_CONTROL_DURATION_ASCENDED : MAYUR_MIND_CONTROL_SECONDS;
}

export interface MindControlCandidate {
  targetId: number;
  alive: boolean;
  targetKind: string;
  controlled: boolean;
}

/** Only demon scouts can be turned; bosses and dummies resist. */
export function canBeMindControlled(candidate: { alive: boolean; targetKind: string; controlled?: boolean }): boolean {
  return candidate.alive && candidate.targetKind === 'enemy' && candidate.controlled !== true;
}

export function shouldFlipFaction(existingControlled: boolean, duration: number): boolean {
  return duration > 0 && !existingControlled;
}

// ---------- Makad Singh: three-tier size ----------
export type MakadTier = 'mini' | 'normal' | 'giant';

export const MAKAD_TIER_HEIGHTS: Record<MakadTier, number> = {
  mini: 0.65,
  normal: 1.9,
  giant: 4.2,
};

export const MAKAD_TIER_ORDER: readonly MakadTier[] = ['normal', 'giant', 'mini'];

export function nextMakadTier(tier: MakadTier): MakadTier {
  const idx = MAKAD_TIER_ORDER.indexOf(tier);
  return MAKAD_TIER_ORDER[(idx + 1) % MAKAD_TIER_ORDER.length];
}

export function makadFormScale(tier: MakadTier, baseHeight: number): number {
  return MAKAD_TIER_HEIGHTS[tier] / Math.max(0.01, baseHeight);
}

export function makadTierFromScale(scale: number): MakadTier {
  if (scale > 1.4) return 'giant';
  if (scale < 0.7) return 'mini';
  return 'normal';
}

export function makadRadiantRadius(tier: MakadTier): number {
  if (tier === 'giant') return 5.4;
  if (tier === 'mini') return 2.4;
  return 3.4;
}

// ---------- Avasta: shield & teleport ----------
export const AVASTA_SHIELD_RADIUS = 1.9;
export const AVASTA_TELEPORT_STEPS = 3;

export function avastaTeleportOffsets(distance: number, steps: number): number[] {
  const n = Math.max(1, Math.floor(steps));
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((distance * (i + 1)) / n);
  return out;
}

// ---------- Weather / quest helper re-exports kept separate ----------
export function isMahiHero(heroId: HeroId): boolean {
  return heroId === 'mahi';
}
