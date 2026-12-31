/** Constants and pure resolution rules for V2 defensive & lock-on combat. */

export const LOCK_ON_RANGE = 24;
export const LOCK_ON_CONE_DOT = -0.25;

export const DODGE_DURATION = 0.3;
export const DODGE_COOLDOWN = 0.42;
export const DODGE_SPEED = 17;
export const PERFECT_DODGE_WINDOW = 0.28;
export const PERFECT_DODGE_SLOWMO_SCALE = 0.25;
export const PERFECT_DODGE_SLOWMO_MS = 350;
export const COUNTER_WINDOW = 1.2;
export const COUNTER_DAMAGE_MULTIPLIER = 1.5;

export const GUARD_DAMAGE_MULTIPLIER = 0.25;
export const PARRY_WINDOW = 0.24;
export const PARRY_SHOCKWAVE_RADIUS = 4.2;
export const PARRY_ENERGY_REFUND = 20;

export const LAUNCH_VELOCITY = 7.6;
export const JUGGLE_DAMAGE_MULTIPLIER = 1.2;
export const AIR_HIT_FOV_KICK = 5;
export const ULTIMATE_CINEMATIC_MS = 900;

export interface LockCandidate {
  id: number;
  x: number;
  z: number;
  alive: boolean;
}

export function distanceSqXZ(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

/**
 * Lock-on targeting: picks the nearest live candidate when nothing is locked,
 * or cycles to the next live candidate when the player presses lock again.
 */
export function selectLockTarget(
  candidates: readonly LockCandidate[],
  playerX: number,
  playerZ: number,
  currentId: number | null,
  maxRange: number = LOCK_ON_RANGE,
): number | null {
  const live = candidates
    .filter((c) => c.alive && distanceSqXZ(playerX, playerZ, c.x, c.z) <= maxRange * maxRange)
    .sort((a, b) => distanceSqXZ(playerX, playerZ, a.x, a.z) - distanceSqXZ(playerX, playerZ, b.x, b.z));
  if (live.length === 0) return null;
  if (currentId === null) return live[0].id;
  const index = live.findIndex((c) => c.id === currentId);
  if (index < 0) return live[0].id;
  if (live.length === 1) return null;
  return live[(index + 1) % live.length].id;
}

export interface IncomingHitInput {
  guarding: boolean;
  guardHeldTime: number;
  dodging: boolean;
  dodgeWindowRemaining: number;
  damage: number;
  counterActive: boolean;
}

export interface IncomingHitResult {
  outcome: 'dodged' | 'parry' | 'guarded' | 'hit';
  damage: number;
  slowmoMs: number;
  counterSeconds: number;
  energyRefund: number;
}

/** Resolves dodge/parry/guard priority for an incoming enemy strike. */
export function resolveIncomingHit(input: IncomingHitInput): IncomingHitResult {
  if (input.dodging && input.dodgeWindowRemaining > 0) {
    return {
      outcome: 'dodged',
      damage: 0,
      slowmoMs: PERFECT_DODGE_SLOWMO_MS,
      counterSeconds: COUNTER_WINDOW,
      energyRefund: 10,
    };
  }
  if (input.guarding && input.guardHeldTime >= 0 && input.guardHeldTime <= PARRY_WINDOW) {
    return {
      outcome: 'parry',
      damage: 0,
      slowmoMs: 0,
      counterSeconds: COUNTER_WINDOW,
      energyRefund: PARRY_ENERGY_REFUND,
    };
  }
  if (input.guarding) {
    return {
      outcome: 'guarded',
      damage: Math.max(1, Math.round(input.damage * GUARD_DAMAGE_MULTIPLIER)),
      slowmoMs: 0,
      counterSeconds: 0,
      energyRefund: 0,
    };
  }
  return { outcome: 'hit', damage: input.damage, slowmoMs: 0, counterSeconds: 0, energyRefund: 0 };
}

export function counterDamageScale(counterRemaining: number): number {
  return counterRemaining > 0 ? COUNTER_DAMAGE_MULTIPLIER : 1;
}

export function juggleScale(attackerAirborne: boolean, targetAirborne: boolean): number {
  return attackerAirborne && targetAirborne ? JUGGLE_DAMAGE_MULTIPLIER : 1;
}

export function isAirLauncherSlot(slot: string): boolean {
  return slot === 'attack2';
}

export function dodgeDirection(
  inputX: number,
  inputZ: number,
  facingX: number,
  facingZ: number,
): { x: number; z: number } {
  const len = Math.hypot(inputX, inputZ);
  if (len > 0.1) {
    const x = -inputX / len;
    const z = -inputZ / len;
    return { x: x === 0 ? 0 : x, z: z === 0 ? 0 : z };
  }
  const fx = -facingX;
  const fz = -facingZ;
  return { x: fx === 0 ? 0 : fx, z: fz === 0 ? 0 : fz };
}
