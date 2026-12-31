import type { HeroId } from '../assets/manifest';
import { MOVESETS } from './Movesets';
import type { HeroMoveset, MoveSlot, MoveSpec } from './CombatTypes';

export interface AscendedForm {
  heroId: HeroId;
  name: string;
  title: string;
  auraColor: number;
  scale: number;
  damageMultiplier: number;
  ultimateName: string;
  features: string[];
}

export const ASCENDED_SCALE = 1.22;

export const ASCENDED_FORMS: Record<HeroId, AscendedForm> = {
  raj: {
    heroId: 'raj',
    name: 'Mahashakti Raj',
    title: 'Chakra Sovereign',
    auraColor: 0xffd166,
    scale: ASCENDED_SCALE,
    damageMultiplier: 1.45,
    ultimateName: 'Chakra Storm Barrage',
    features: ['Chakra storm barrage', 'Twin belt pulse', 'Orbiting chakra runes'],
  },
  mahi: {
    heroId: 'mahi',
    name: 'Mahashakti Mahi',
    title: 'Tectonic Titan',
    auraColor: 0xff7b4a,
    scale: ASCENDED_SCALE * 1.08,
    damageMultiplier: 1.4,
    ultimateName: 'Tectonic Shatter',
    features: ['Tectonic shockwave spikes', 'Red-Rage overdrive', 'Pillar-shattering stomp'],
  },
  bhasma: {
    heroId: 'bhasma',
    name: 'Mahashakti Bhasma',
    title: 'Meteor Lord',
    auraColor: 0xff9a3c,
    scale: ASCENDED_SCALE,
    damageMultiplier: 1.42,
    ultimateName: 'Meteor Rain',
    features: ['Ascended meteor rain', 'Lingering inferno decals', 'Fire-jet hover'],
  },
  kaka: {
    heroId: 'kaka',
    name: 'Mahashakti Kaka',
    title: 'Sonic Falcon',
    auraColor: 0x6fd8ff,
    scale: ASCENDED_SCALE,
    damageMultiplier: 1.38,
    ultimateName: 'Twin Sonic Dive',
    features: ['Twin sonic-beam dive', 'Sonic boom rings', 'Aerial kick chains'],
  },
  makad_singh: {
    heroId: 'makad_singh',
    name: 'Mahashakti Makad Singh',
    title: 'Colossal Weaver',
    auraColor: 0xb07cff,
    scale: ASCENDED_SCALE,
    damageMultiplier: 1.36,
    ultimateName: 'Colossal Web Domain',
    features: ['Colossal titan form', 'Radiation heat aura', 'Web-snare immobiliser'],
  },
  naga: {
    heroId: 'naga',
    name: 'Mahashakti Naga',
    title: 'Abyssal Serpent',
    auraColor: 0x36d6a0,
    scale: ASCENDED_SCALE,
    damageMultiplier: 1.4,
    ultimateName: 'Abyssal Serpent Storm',
    features: ['Venom gas clouds', 'Temple Kund swim surge', 'Spline lunge'],
  },
  mayur: {
    heroId: 'mayur',
    name: 'Mahashakti Mayur',
    title: 'Celestial Peacock',
    auraColor: 0x7ef0ff,
    scale: ASCENDED_SCALE,
    damageMultiplier: 1.4,
    ultimateName: 'Celestial Feather Tempest',
    features: ['Longer HypnoDance mind control', 'Razor feather volleys', 'Flight burst gliding'],
  },
  avasta: {
    heroId: 'avasta',
    name: 'Mahashakti Avasta',
    title: 'Celestial Overdrive',
    auraColor: 0xffdf70,
    scale: ASCENDED_SCALE,
    damageMultiplier: 1.48,
    ultimateName: 'Celestial Overdrive',
    features: ['Sweeping hyper-beam', 'Teleport dash chain', 'Energy shield parry'],
  },
};

type MoveOverrides = Partial<Record<MoveSlot, Partial<MoveSpec>>>;

const OVERRIDES: Record<HeroId, MoveOverrides> = {
  raj: {
    special: { name: 'Ascended Chakra Pulse', radius: 5.6, damage: 44, hits: 2, tickInterval: 0.22, breakPillars: true },
    ultimate: { name: 'Chakra Storm Barrage', damage: 30, hits: 14, tickInterval: 0.11, radius: 2.8, range: 17, breakPillars: true },
  },
  mahi: {
    attack1: { name: 'Ascended Horn Quake', damage: 44, range: 3.8, knockback: 8 },
    special: { name: 'Tectonic Spike Slam', damage: 58, radius: 7.0, knockback: 12, breakPillars: true },
    ultimate: { name: 'Tectonic Shatter', damage: 46, hits: 6, tickInterval: 0.24, radius: 5.2, breakPillars: true },
  },
  bhasma: {
    attack1: { name: 'Ascended Meteor Ember', damage: 38, radius: 2.8, speed: 28 },
    special: { name: 'Meteor Nova', damage: 64, radius: 7.8, breakPillars: true },
    ultimate: { name: 'Meteor Rain', damage: 46, hits: 5, tickInterval: 0.28, radius: 9.5, range: 20, breakPillars: true },
  },
  kaka: {
    attack1: { name: 'Ascended Talon Kick', damage: 32, hits: 2, tickInterval: 0.12 },
    special: { name: 'Sonic Wing Gust', damage: 38, range: 6.4, coneAngle: 170, knockback: 15 },
    ultimate: { name: 'Twin Sonic Dive', damage: 44, hits: 4, tickInterval: 0.26, radius: 8.2, range: 18, breakPillars: true },
  },
  makad_singh: {
    attack1: { name: 'Ascended Web Snare', damage: 22, stun: 3.0, speed: 30 },
    attack2: { name: 'Colossal Leap Slam', damage: 52, radius: 5.0 },
    special: { name: 'Radiation Overload', damage: 44, radius: 6.6 },
    ultimate: { name: 'Colossal Web Domain', damage: 30, hits: 7, tickInterval: 0.26, radius: 7.6, stun: 1.6 },
  },
  naga: {
    attack1: { name: 'Ascended Venom Spit', damage: 26, stun: 0.9 },
    special: { name: 'Abyssal Coil Crush', damage: 54, radius: 5.4, stun: 1.6 },
    ultimate: { name: 'Abyssal Serpent Storm', damage: 38, hits: 5, tickInterval: 0.26, radius: 8.4, range: 18 },
  },
  mayur: {
    attack1: { name: 'Ascended Razor Volley', damage: 18, hits: 7 },
    attack2: { name: 'Homing Plumes', damage: 20, hits: 9, homing: 9.5 },
    special: { name: 'HypnoDance Mind Control', damage: 16, radius: 7.4, stun: 4.0 },
    ultimate: { name: 'Celestial Feather Tempest', damage: 30, hits: 14, radius: 3.2, range: 18, tickInterval: 0.11 },
  },
  avasta: {
    attack1: { name: 'Ascended Chain Barrage', damage: 28, hits: 3, range: 8.0 },
    attack2: { name: 'Ascended Chain Sweep', damage: 40, hits: 2, range: 7.2 },
    special: { name: 'Celestial Chain Bind', damage: 24, stun: 3.2, speed: 36 },
    ultimate: { name: 'Celestial Overdrive', damage: 110, hits: 5, radius: 2.8, range: 28, tickInterval: 0.16, breakPillars: true },
  },
};

const ascendedCache = new Map<HeroId, HeroMoveset>();

/** Returns a boosted, deterministic moveset for the Mahashakti Ascended form. */
export function getAscendedMoveset(heroId: HeroId): HeroMoveset {
  const cached = ascendedCache.get(heroId);
  if (cached) return cached;
  const base = MOVESETS[heroId];
  const form = ASCENDED_FORMS[heroId];
  const moves = {} as Record<MoveSlot, MoveSpec>;
  const slots: MoveSlot[] = ['attack1', 'attack2', 'special', 'ultimate'];
  for (const slot of slots) {
    const override = OVERRIDES[heroId][slot] ?? {};
    const baseMove = base.moves[slot];
    moves[slot] = {
      ...baseMove,
      ...override,
      damage: Math.round((override.damage ?? baseMove.damage) * form.damageMultiplier),
      color: form.auraColor,
    };
  }
  const ascended: HeroMoveset = {
    heroId,
    moves,
    traversal: { ...base.traversal, name: `Ascended ${base.traversal.name}` },
    movement: {
      ...base.movement,
      runSpeed: base.movement.runSpeed * 1.08,
      sprintSpeed: base.movement.sprintSpeed * 1.08,
      jumpVelocity: base.movement.jumpVelocity * 1.06,
    },
  };
  ascendedCache.set(heroId, ascended);
  return ascended;
}

export function ascendScale(heroId: HeroId): number {
  return ASCENDED_FORMS[heroId].scale;
}

export function ascendDamageMultiplier(heroId: HeroId): number {
  return ASCENDED_FORMS[heroId].damageMultiplier;
}

export function isAscendedUnlocked(
  mode: 'adventure' | 'sandbox' | 'training',
  savedUnlocked: boolean,
): boolean {
  if (mode === 'sandbox' || mode === 'training') return true;
  return savedUnlocked;
}

export function ascendOrRevert(current: boolean, canAscend: boolean): boolean {
  if (!current && !canAscend) return false;
  return !current;
}
