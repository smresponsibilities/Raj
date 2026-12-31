import type { ElementId, HeroId } from '../assets/manifest';
import type { HeroMoveset, MoveKind, MoveSlot, MoveSpec, ProjectileKind, TraversalSpec, ImpactStyle } from './CombatTypes';

const DEFAULTS: Omit<MoveSpec, 'slot' | 'name' | 'clip' | 'kind'> = {
  projectileKind: 'arrow',
  damage: 20,
  cooldown: 0.5,
  energyCost: 0,
  clipDuration: 0.35,
  range: 2.5,
  radius: 0,
  coneAngle: 360,
  knockback: 2,
  stun: 0,
  element: 'mystic',
  hits: 1,
  tickInterval: 0.35,
  speed: 0,
  projectileRadius: 0.25,
  projectileLife: 1.6,
  gravity: 0,
  homing: 0,
  dashSpeed: 0,
  dashDuration: 0,
  breakPillars: false,
  color: 0xffb347,
  impact: 'hit',
  hitstopMs: 45,
  aerialOnly: false,
  launchesSelf: false,
};

function move(
  slot: MoveSlot,
  name: string,
  clip: string,
  kind: MoveKind,
  overrides: Partial<MoveSpec> = {},
): MoveSpec {
  return { ...DEFAULTS, slot, name, clip, kind, ...overrides };
}

function basic(slot: MoveSlot, name: string, kind: MoveKind, overrides: Partial<MoveSpec>): MoveSpec {
  return move(slot, name, slot === 'attack1' ? 'Attack1' : slot === 'attack2' ? 'Attack2' : slot === 'special' ? 'Special' : 'Ultimate', kind, overrides);
}

const TRAVERSALS: Record<HeroId, TraversalSpec> = {
  raj: {
    id: 'raj-air-dash', name: 'Mystic Air Dash', kind: 'air-dash',
    description: 'Double jump and a precision air dash that preserves momentum.',
    dashSpeed: 17, dashDuration: 0.18, dashCooldown: 0.55, breakPillars: false, waterBoost: false,
  },
  mahi: {
    id: 'mahi-trample', name: 'Bull Trample', kind: 'trample',
    description: 'Surging sprint that shatters pillars on contact.',
    dashSpeed: 19, dashDuration: 0.45, dashCooldown: 1.4, breakPillars: true, waterBoost: false,
  },
  bhasma: {
    id: 'bhasma-flame-dash', name: 'Flame Dash', kind: 'flame-dash',
    description: 'Ignites the air in a searing forward dash that burns anything crossed.',
    dashSpeed: 20, dashDuration: 0.32, dashCooldown: 0.9, breakPillars: false, waterBoost: false,
  },
  kaka: {
    id: 'kaka-flight', name: 'Sky Flight', kind: 'flight',
    description: 'Toggle true 3D flight with pitch and banking; land to walk again.',
    dashSpeed: 15, dashDuration: 0.3, dashCooldown: 0.8, breakPillars: false, waterBoost: false,
  },
  makad_singh: {
    id: 'makad-form', name: 'Arachnid Shift', kind: 'form-toggle',
    description: 'Shift between mini and giant forms, reshaping scale, speed and collider.',
    dashSpeed: 16, dashDuration: 0.25, dashCooldown: 1.2, breakPillars: false, waterBoost: false,
  },
  naga: {
    id: 'naga-slither', name: 'Serpent Slither', kind: 'slither-water',
    description: 'High-speed slither and a boosted water dash inside the sacred pool.',
    dashSpeed: 18, dashDuration: 0.28, dashCooldown: 0.7, breakPillars: false, waterBoost: true,
  },
  mayur: {
    id: 'mayur-glide', name: 'Feather Glide', kind: 'glide',
    description: 'Hold jump in the air to glide on luminous plumage.',
    dashSpeed: 15, dashDuration: 0.25, dashCooldown: 0.8, breakPillars: false, waterBoost: false,
  },
  avasta: {
    id: 'avasta-chain-zip', name: 'Golden Chain Zip', kind: 'chain-zip',
    description: 'Fires a golden chain to zip forward across the plaza.',
    dashSpeed: 22, dashDuration: 0.24, dashCooldown: 0.6, breakPillars: false, waterBoost: false,
  },
};

const MOVEMENTS: Record<HeroId, { runSpeed: number; sprintSpeed: number; jumpVelocity: number; airJumps: number; glide: boolean; waterSpeedMultiplier: number }> = {
  raj: { runSpeed: 5.4, sprintSpeed: 8.4, jumpVelocity: 9.8, airJumps: 1, glide: false, waterSpeedMultiplier: 1 },
  mahi: { runSpeed: 5.6, sprintSpeed: 10.6, jumpVelocity: 9.4, airJumps: 1, glide: false, waterSpeedMultiplier: 1 },
  bhasma: { runSpeed: 5.3, sprintSpeed: 8.6, jumpVelocity: 9.7, airJumps: 1, glide: false, waterSpeedMultiplier: 1 },
  kaka: { runSpeed: 5.5, sprintSpeed: 8.2, jumpVelocity: 9.8, airJumps: 2, glide: false, waterSpeedMultiplier: 1 },
  makad_singh: { runSpeed: 5.2, sprintSpeed: 8.0, jumpVelocity: 10.4, airJumps: 1, glide: false, waterSpeedMultiplier: 1 },
  naga: { runSpeed: 7.0, sprintSpeed: 9.8, jumpVelocity: 9.0, airJumps: 1, glide: false, waterSpeedMultiplier: 1.45 },
  mayur: { runSpeed: 5.2, sprintSpeed: 8.2, jumpVelocity: 9.9, airJumps: 1, glide: true, waterSpeedMultiplier: 1 },
  avasta: { runSpeed: 5.5, sprintSpeed: 8.8, jumpVelocity: 9.8, airJumps: 1, glide: false, waterSpeedMultiplier: 1 },
};

function heroMoveSet(
  heroId: HeroId,
  element: ElementId,
  color: number,
  moves: [MoveSpec, MoveSpec, MoveSpec, MoveSpec],
): HeroMoveset {
  return {
    heroId,
    moves: {
      attack1: { ...moves[0], element, color },
      attack2: { ...moves[1], element, color },
      special: { ...moves[2], element, color },
      ultimate: { ...moves[3], element, color },
    },
    traversal: TRAVERSALS[heroId],
    movement: MOVEMENTS[heroId],
  };
}

const RAJ_FX = 0xffb347;
const MAHI_FX = 0xc98a4b;
const BHASMA_FX = 0xff6a2a;
const KAKA_FX = 0x6fd8ff;
const MAKAD_FX = 0xb07cff;
const NAGA_FX = 0x36d6a0;
const MAYUR_FX = 0x7ef0ff;
const AVASTA_FX = 0xffdf70;

export const MOVESETS: Record<HeroId, HeroMoveset> = {
  raj: heroMoveSet('raj', 'mystic', RAJ_FX, [
    basic('attack1', 'Mystic Arrow', 'projectile', {
      projectileKind: 'arrow', damage: 26, cooldown: 0.42, clipDuration: 0.3, energyCost: 0,
      impact: 'hit', color: RAJ_FX,
    }),
    basic('attack2', 'Triple Volley', 'multi-projectile', {
      projectileKind: 'arrow', damage: 18, cooldown: 1.1, clipDuration: 0.45, hits: 3, energyCost: 6,
      projectileRadius: 0.22, impact: 'hit', color: RAJ_FX,
    }),
    basic('special', 'Belt Pulse', 'aoe', {
      damage: 34, cooldown: 3.2, clipDuration: 0.55, energyCost: 18, radius: 4.6, knockback: 8,
      impact: 'shockwave', color: RAJ_FX, hitstopMs: 60,
    }),
    basic('ultimate', 'Mystic Barrage', 'barrage', {
      damage: 22, cooldown: 9, clipDuration: 0.9, energyCost: 50, range: 14, radius: 2.2, hits: 10,
      tickInterval: 0.14, knockback: 4, impact: 'explosion', color: RAJ_FX, hitstopMs: 50,
    }),
  ]),
  mahi: heroMoveSet('mahi', 'earth', MAHI_FX, [
    basic('attack1', 'Horn Bash', 'melee-arc', {
      damage: 32, cooldown: 0.55, clipDuration: 0.36, range: 3.1, coneAngle: 115, knockback: 5,
      impact: 'slash', color: MAHI_FX,
    }),
    basic('attack2', 'Bull Charge', 'dash', {
      damage: 46, cooldown: 1.8, clipDuration: 0.55, energyCost: 10, radius: 1.5, range: 8,
      dashSpeed: 17, dashDuration: 0.42, breakPillars: true, knockback: 10, impact: 'hit',
      color: MAHI_FX, hitstopMs: 60,
    }),
    basic('special', 'Quake Slam', 'aoe', {
      damage: 44, cooldown: 3.8, clipDuration: 0.6, energyCost: 20, radius: 5.6, knockback: 9,
      stun: 0.6, impact: 'shockwave', color: MAHI_FX, hitstopMs: 70,
    }),
    basic('ultimate', 'Pillar Breaker', 'barrage', {
      damage: 36, cooldown: 9.5, clipDuration: 1.1, energyCost: 50, radius: 4.2, hits: 4,
      tickInterval: 0.28, knockback: 12, breakPillars: true, impact: 'shockwave', color: MAHI_FX,
      hitstopMs: 70,
    }),
  ]),
  bhasma: heroMoveSet('bhasma', 'fire', BHASMA_FX, [
    basic('attack1', 'Ember Fireball', 'projectile', {
      projectileKind: 'fireball', damage: 30, cooldown: 0.55, clipDuration: 0.34, radius: 2.1,
      projectileRadius: 0.32, speed: 24, impact: 'explosion', color: BHASMA_FX,
    }),
    basic('attack2', 'Flame Dash', 'dash', {
      damage: 28, cooldown: 1.5, clipDuration: 0.36, energyCost: 8, radius: 1.4, range: 7,
      dashSpeed: 19, dashDuration: 0.3, knockback: 6, impact: 'hit', color: BHASMA_FX,
    }),
    basic('special', 'Volcanic Nova', 'aoe', {
      damage: 52, cooldown: 4.0, clipDuration: 0.7, energyCost: 22, radius: 6.6, knockback: 10,
      impact: 'explosion', color: BHASMA_FX, hitstopMs: 70,
    }),
    basic('ultimate', 'Eruption', 'zone', {
      damage: 38, cooldown: 10, clipDuration: 1.0, energyCost: 50, radius: 8, hits: 3,
      tickInterval: 0.36, knockback: 9, impact: 'explosion', color: BHASMA_FX, hitstopMs: 65,
    }),
  ]),
  kaka: heroMoveSet('kaka', 'air', KAKA_FX, [
    basic('attack1', 'Talon Slash', 'melee-arc', {
      damage: 26, cooldown: 0.42, clipDuration: 0.3, range: 2.9, coneAngle: 120, knockback: 4,
      impact: 'slash', color: KAKA_FX,
    }),
    basic('attack2', 'Dive-Bomb Launcher', 'launcher', {
      damage: 46, cooldown: 1.6, clipDuration: 0.6, energyCost: 10, radius: 4.2, range: 6,
      dashSpeed: 19, dashDuration: 0.32, launchesSelf: true, aerialOnly: true, knockback: 11,
      impact: 'shockwave', color: KAKA_FX, hitstopMs: 65,
    }),
    basic('special', 'Wing Gust', 'melee-arc', {
      damage: 30, cooldown: 3.2, clipDuration: 0.5, energyCost: 18, range: 5.2, coneAngle: 150,
      knockback: 13, impact: 'shockwave', color: KAKA_FX, hitstopMs: 55,
    }),
    basic('ultimate', 'Cyclone', 'zone', {
      damage: 35, cooldown: 9, clipDuration: 0.95, energyCost: 50, radius: 7.2, hits: 3,
      tickInterval: 0.32, knockback: 8, impact: 'shockwave', color: KAKA_FX, hitstopMs: 55,
    }),
  ]),
  makad_singh: heroMoveSet('makad_singh', 'web', MAKAD_FX, [
    basic('attack1', 'Web Snare', 'projectile', {
      projectileKind: 'web', damage: 16, cooldown: 0.6, clipDuration: 0.36, stun: 2.0,
      projectileRadius: 0.34, speed: 26, impact: 'stun', color: MAKAD_FX, hitstopMs: 35,
    }),
    basic('attack2', 'Leap Slam', 'launcher', {
      damage: 40, cooldown: 1.4, clipDuration: 0.5, energyCost: 8, radius: 4.0, range: 4,
      launchesSelf: true, knockback: 9, impact: 'shockwave', color: MAKAD_FX, hitstopMs: 55,
    }),
    basic('special', 'Radiation Pulse', 'aoe', {
      damage: 36, cooldown: 3.4, clipDuration: 0.5, energyCost: 18, radius: 5.2, knockback: 6,
      impact: 'shockwave', color: MAKAD_FX, hitstopMs: 55,
    }),
    basic('ultimate', 'Web Domain', 'zone', {
      damage: 24, cooldown: 9.5, clipDuration: 0.9, energyCost: 50, radius: 6.4, hits: 5,
      tickInterval: 0.3, stun: 1.2, impact: 'stun', color: MAKAD_FX, hitstopMs: 45,
    }),
  ]),
  naga: heroMoveSet('naga', 'water', NAGA_FX, [
    basic('attack1', 'Venom Spit', 'projectile', {
      projectileKind: 'venom', damage: 20, cooldown: 0.45, clipDuration: 0.3, stun: 0.5,
      projectileRadius: 0.28, speed: 26, impact: 'hit', color: NAGA_FX,
    }),
    basic('attack2', 'Venom Lunge', 'dash', {
      damage: 38, cooldown: 1.3, clipDuration: 0.4, energyCost: 8, radius: 1.6, range: 7,
      dashSpeed: 20, dashDuration: 0.3, stun: 0.8, knockback: 7, impact: 'hit', color: NAGA_FX,
      hitstopMs: 55,
    }),
    basic('special', 'Coil Crush', 'aoe', {
      damage: 44, cooldown: 3.6, clipDuration: 0.6, energyCost: 20, radius: 4.2, knockback: 7,
      stun: 1.2, impact: 'shockwave', color: NAGA_FX, hitstopMs: 60,
    }),
    basic('ultimate', 'Serpent Storm', 'zone', {
      damage: 30, cooldown: 9.2, clipDuration: 0.95, energyCost: 50, radius: 7, hits: 4,
      tickInterval: 0.3, knockback: 7, impact: 'shockwave', color: NAGA_FX, hitstopMs: 55,
    }),
  ]),
  mayur: heroMoveSet('mayur', 'light', MAYUR_FX, [
    basic('attack1', 'Feather Volley', 'multi-projectile', {
      projectileKind: 'feather', damage: 14, cooldown: 0.5, clipDuration: 0.34, hits: 5,
      speed: 28, projectileRadius: 0.2, projectileLife: 1.2, impact: 'hit', color: MAYUR_FX,
      hitstopMs: 25,
    }),
    basic('attack2', 'Homing Plumes', 'homing-volley', {
      projectileKind: 'feather', damage: 16, cooldown: 1.4, clipDuration: 0.45, energyCost: 8,
      hits: 6, speed: 20, homing: 7.5, projectileRadius: 0.24, projectileLife: 2.0,
      impact: 'hit', color: MAYUR_FX, hitstopMs: 30,
    }),
    basic('special', 'Hypnotic Dance', 'stun-aoe', {
      damage: 12, cooldown: 3.6, clipDuration: 0.7, energyCost: 18, radius: 6.0,
      stun: 2.8, knockback: 0, impact: 'stun', color: MAYUR_FX, hitstopMs: 35,
    }),
    basic('ultimate', 'Feather Tempest', 'barrage', {
      damage: 24, cooldown: 9, clipDuration: 0.9, energyCost: 50, range: 15, radius: 2.6,
      hits: 10, tickInterval: 0.13, impact: 'explosion', color: MAYUR_FX, hitstopMs: 40,
    }),
  ]),
  avasta: heroMoveSet('avasta', 'gold', AVASTA_FX, [
    basic('attack1', 'Golden Chain Lash', 'melee-arc', {
      damage: 22, cooldown: 0.4, clipDuration: 0.28, range: 7.0, coneAngle: 70, hits: 2,
      knockback: 4, impact: 'slash', color: AVASTA_FX, hitstopMs: 30,
    }),
    basic('attack2', 'Chain Sweep', 'melee-arc', {
      damage: 32, cooldown: 1.3, clipDuration: 0.42, energyCost: 6, range: 6.2, coneAngle: 185,
      knockback: 9, impact: 'slash', color: AVASTA_FX, hitstopMs: 50,
    }),
    basic('special', 'Chain Bind', 'projectile', {
      projectileKind: 'chain', damage: 18, cooldown: 3.2, clipDuration: 0.5, energyCost: 18,
      stun: 2.5, projectileRadius: 0.32, speed: 32, impact: 'stun', color: AVASTA_FX,
      hitstopMs: 40,
    }),
    basic('ultimate', 'Hyper Beam', 'beam', {
      damage: 90, cooldown: 10, clipDuration: 1.0, energyCost: 50, range: 24, radius: 2.0,
      hits: 3, tickInterval: 0.18, knockback: 12, impact: 'beam', color: AVASTA_FX,
      hitstopMs: 80,
    }),
  ]),
};

export const HERO_ORDER: readonly HeroId[] = ['raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta'];

export function getMoveset(heroId: HeroId): HeroMoveset {
  return MOVESETS[heroId];
}

export function getMoveName(heroId: HeroId, slot: MoveSlot): string {
  return MOVESETS[heroId].moves[slot].name;
}

export function getMoveCooldown(heroId: HeroId, slot: MoveSlot, training: boolean): number {
  const move = MOVESETS[heroId].moves[slot];
  if (!training) return move.cooldown;
  if (slot === 'ultimate') return 1.6;
  if (slot === 'special') return 1.2;
  return move.cooldown * 0.65;
}

export function getMoveEnergyCost(heroId: HeroId, slot: MoveSlot, training: boolean): number {
  if (training) return 0;
  return MOVESETS[heroId].moves[slot].energyCost;
}

export const IMPACT_STYLE: Record<MoveKind, ImpactStyle> = {
  projectile: 'hit',
  'multi-projectile': 'hit',
  'homing-volley': 'hit',
  'melee-arc': 'slash',
  dash: 'hit',
  aoe: 'shockwave',
  zone: 'shockwave',
  barrage: 'explosion',
  beam: 'beam',
  'stun-aoe': 'stun',
  launcher: 'shockwave',
};

export function projectileKindFromMove(kind: MoveKind, fallback: ProjectileKind): ProjectileKind {
  return fallback ?? (kind === 'multi-projectile' ? 'arrow' : 'fireball');
}
