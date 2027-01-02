import type { HeroId } from '../assets/manifest';

/**
 * R14-4: canon mechanics for all five *My Name Is Raj* film chapters.
 * Pure rules live here so every gate (Vitest + telemetry + Playwright) can
 * verify balance and counter logic without a renderer.
 */

export type ChapterId = 'chapter-1' | 'chapter-2' | 'chapter-3' | 'chapter-4' | 'chapter-5';
export const CHAPTER_IDS: readonly ChapterId[] = ['chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'chapter-5'];

// ---------- Chapter 1: Pali Nagar & Asudhama's Cave ----------
export const RED_EYE_GAZE_WINDOW_S = 0.9;
export const MIRROR_REFLECT_STUN_S = 1.6;
export const BLOOD_IMP_SPAWN_INTERVAL_S = 4.5;
export const BLOOD_IMP_MAX_ALIVE = 6;

export function redEyeGazeResolved(opts: { parried: boolean; mirrorRaised: boolean; elapsed: number }): 'reflected' | 'petrify' | 'pending' {
  if (opts.parried && opts.mirrorRaised && opts.elapsed <= RED_EYE_GAZE_WINDOW_S) return 'reflected';
  if (opts.elapsed > RED_EYE_GAZE_WINDOW_S) return 'petrify';
  return 'pending';
}

export function mirrorReflectDamage(baseDamage: number): number {
  return Math.round(baseDamage * 1.75);
}

// ---------- Chapter 2: Desert Oasis, Backwaters & Karna Kavach Temple ----------
export const KAVACH_TEMPLE_JUMPS = 7;
export const YAKSHI_MATKA_TOTAL = 3;

export interface MaaraShieldState {
  shieldHp: number;
  maxShieldHp: number;
  broken: boolean;
  miniMakadInside: boolean;
}

export function applyMaaraShieldHit(
  state: MaaraShieldState,
  opts: { miniMakadInside: boolean; frontal: boolean; damage: number },
): { next: MaaraShieldState; damageDealt: number; ignored: boolean } {
  if (state.broken) return { next: state, damageDealt: 0, ignored: true };
  if (opts.frontal && !opts.miniMakadInside) {
    return { next: state, damageDealt: 0, ignored: true };
  }
  const scale = opts.miniMakadInside ? 2.0 : 1.0;
  const damageDealt = Math.max(1, Math.round(opts.damage * scale));
  const shieldHp = Math.max(0, state.shieldHp - damageDealt);
  return {
    next: { ...state, shieldHp, broken: shieldHp === 0, miniMakadInside: opts.miniMakadInside },
    damageDealt,
    ignored: false,
  };
}

export function yakshiMatkaComplete(collected: number): boolean {
  return collected >= YAKSHI_MATKA_TOTAL;
}

// ---------- Chapter 3: Aflatoon's Arcade Trial & Nightmare Realm ----------
export const RET_DANAV_TOTAL = 3;

export function retDanavDissolve(hp: number, inWater: boolean, knocked: boolean): { hp: number; dissolved: boolean } {
  if (hp <= 0) return { hp: 0, dissolved: true };
  if (!inWater || !knocked) return { hp, dissolved: false };
  const next = Math.max(0, hp - 30);
  return { hp: next, dissolved: next === 0 };
}

export const NETRAN_BLINDSPOT_MIN_DEG = 55;
export const NETRAN_BLINDSPOT_MAX_DEG = 150;
export const NETRAN_FLANK_MULTIPLIER = 1.75;
export const NETRAN_MAHI_SIDE_MULTIPLIER = 2.0;

export function netranFlankMultiplier(relativeAngleDeg: number, heroId: HeroId): number {
  const angle = Math.abs(relativeAngleDeg);
  if (angle < NETRAN_BLINDSPOT_MIN_DEG || angle > NETRAN_BLINDSPOT_MAX_DEG) return 1;
  return heroId === 'mahi' ? NETRAN_MAHI_SIDE_MULTIPLIER : NETRAN_FLANK_MULTIPLIER;
}

export const NIDRASUR_FLUTE_AOE_S = 2.0;
export const NIDRASUR_SLEEP_S = 1.6;

export function nidrasurFluteInterrupted(interruptDamage: number): boolean {
  return interruptDamage >= 18;
}

// ---------- Chapter 4: Vizzukama's Fortress ----------
export type VizzukamaCounter = 'red-cape-mahi' | 'water-blast-bhasma' | 'water-blast-makad' | 'stamina-drain-kaka' | null;

export function vizzukamaCounterFor(heroId: HeroId): VizzukamaCounter {
  if (heroId === 'mahi') return 'red-cape-mahi';
  if (heroId === 'bhasma') return 'water-blast-bhasma';
  if (heroId === 'makad_singh') return 'water-blast-makad';
  if (heroId === 'kaka') return 'stamina-drain-kaka';
  return null;
}

export function vizzukamaCounterMultiplier(counter: VizzukamaCounter): number {
  if (counter === 'red-cape-mahi') return 1.25;
  if (counter === 'water-blast-bhasma' || counter === 'water-blast-makad') return 1.35;
  if (counter === 'stamina-drain-kaka') return 1.2;
  return 1;
}

export const MAYUR_HYPNO_STEPS_REQUIRED = 3;
export const MAYUR_DIAMOND_FEATHER_HITS_REQUIRED = 3;
export const VIZZUKAMA_GUARD_BREAK_STUN_S = 3.0;

export interface VizzukamaGuardState {
  hypnoSteps: number;
  featherHits: number;
  guardBroken: boolean;
}

export function mayurHypnoDanceStep(state: VizzukamaGuardState): VizzukamaGuardState {
  if (state.guardBroken) return state;
  return { ...state, hypnoSteps: Math.min(MAYUR_HYPNO_STEPS_REQUIRED, state.hypnoSteps + 1) };
}

export function mayurDiamondFeatherHit(state: VizzukamaGuardState): VizzukamaGuardState {
  if (state.guardBroken) return state;
  const featherHits = Math.min(MAYUR_DIAMOND_FEATHER_HITS_REQUIRED, state.featherHits + 1);
  const guardBroken =
    state.hypnoSteps >= MAYUR_HYPNO_STEPS_REQUIRED && featherHits >= MAYUR_DIAMOND_FEATHER_HITS_REQUIRED;
  return { ...state, featherHits, guardBroken };
}

// ---------- Chapter 5: Nimti Fort & Crystal Astral Sanctum ----------
export const YANTRA_LAYERS = {
  layer1: {
    name: '5-petal golden/black lotus gear ring',
    petals: 5,
    colors: ['#f5c84b', '#17121f'],
    spinRate: 7.6,
    radius: 1.55,
  },
  layer2: {
    name: '5-pointed pentagon avatar spinner',
    points: 5,
    spinRate: -9.4,
    radius: 1.12,
    crimsonLightningBolts: 6,
    wipe: 'red-gold liquid wipe',
  },
  silhouette: 'crimson lightning silhouette',
  catchphraseWindowS: 1.15,
} as const;

export const SOLAR_RULE_MULTIPLIERS = { day: 1.0, night: 1.6, eclipse: 2.2 } as const;

export function solarBeltDrainMultiplier(
  lighting: 'sunset' | 'day' | 'night',
  eclipse: boolean,
  ruleEnabled: boolean,
): number {
  if (!ruleEnabled) return 1;
  if (eclipse) return SOLAR_RULE_MULTIPLIERS.eclipse;
  if (lighting === 'night') return SOLAR_RULE_MULTIPLIERS.night;
  return SOLAR_RULE_MULTIPLIERS.day;
}

export interface ZohakFinalePhase {
  phase: 1 | 2 | 3;
  title: string;
  adds: string[];
  beltStolen: boolean;
  shadowAvatars: boolean;
  exorcism: boolean;
}

export function zohakFinalePhase(phase: number): ZohakFinalePhase {
  if (phase >= 3) {
    return {
      phase: 3,
      title: 'Ghost Skull-Smoke Zohak',
      adds: ['corrupted-shadow-avatar'],
      beltStolen: true,
      shadowAvatars: true,
      exorcism: true,
    };
  }
  if (phase === 2) {
    return {
      phase: 2,
      title: 'Zohak steals the Golden Winged Belt',
      adds: ['corrupted-shadow-mahi', 'corrupted-shadow-kaka', 'corrupted-shadow-mayur', 'corrupted-shadow-naga'],
      beltStolen: true,
      shadowAvatars: true,
      exorcism: false,
    };
  }
  return {
    phase: 1,
    title: 'Nimti General + Jackal Guards',
    adds: ['jackal-guard', 'jackal-guard'],
    beltStolen: false,
    shadowAvatars: false,
    exorcism: false,
  };
}

export function purifyingChakraBeamExorcism(heroId: HeroId, phase: number, beamActive: boolean): boolean {
  return heroId === 'avasta' && phase >= 3 && beamActive;
}

export function purifyingBeamDamageScale(heroId: HeroId, phase: number): number {
  return heroId === 'avasta' && phase >= 3 ? 2.0 : 1;
}
