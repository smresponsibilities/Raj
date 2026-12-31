import type { ElementId, HeroId } from '../assets/manifest';

export type MoveSlot = 'attack1' | 'attack2' | 'special' | 'ultimate';

export type MoveKind =
  | 'projectile'
  | 'multi-projectile'
  | 'homing-volley'
  | 'melee-arc'
  | 'dash'
  | 'aoe'
  | 'zone'
  | 'barrage'
  | 'beam'
  | 'stun-aoe'
  | 'launcher';

export type ImpactStyle = 'none' | 'hit' | 'explosion' | 'shockwave' | 'beam' | 'slash' | 'stun';

export type ProjectileKind = 'arrow' | 'fireball' | 'feather' | 'web' | 'venom' | 'chain' | 'shadow' | 'water';

export interface MoveSpec {
  slot: MoveSlot;
  name: string;
  clip: string;
  kind: MoveKind;
  projectileKind: ProjectileKind;
  damage: number;
  cooldown: number;
  energyCost: number;
  clipDuration: number;
  range: number;
  radius: number;
  coneAngle: number;
  knockback: number;
  stun: number;
  element: ElementId;
  hits: number;
  tickInterval: number;
  speed: number;
  projectileRadius: number;
  projectileLife: number;
  gravity: number;
  homing: number;
  dashSpeed: number;
  dashDuration: number;
  breakPillars: boolean;
  color: number;
  impact: ImpactStyle;
  hitstopMs: number;
  aerialOnly: boolean;
  launchesSelf: boolean;
}

export interface TraversalSpec {
  id: string;
  name: string;
  description: string;
  kind:
    | 'double-jump'
    | 'air-dash'
    | 'trample'
    | 'flame-dash'
    | 'flight'
    | 'form-toggle'
    | 'slither-water'
    | 'glide'
    | 'chain-zip';
  dashSpeed: number;
  dashDuration: number;
  dashCooldown: number;
  breakPillars: boolean;
  waterBoost: boolean;
}

export interface HeroMovementSpec {
  runSpeed: number;
  sprintSpeed: number;
  jumpVelocity: number;
  airJumps: number;
  glide: boolean;
  waterSpeedMultiplier: number;
}

export interface HeroMoveset {
  heroId: HeroId;
  moves: Record<MoveSlot, MoveSpec>;
  traversal: TraversalSpec;
  movement: HeroMovementSpec;
}

export interface DamageResult {
  applied: number;
  weaknessMultiplier: number;
  killed: boolean;
  crit: boolean;
}
