import type { HeroId } from '../assets/manifest';
import type { MoveSlot, MoveSpec } from './CombatTypes';
import { clamp } from '../engine/MathUtil';

/**
 * R14-3-T3: Guilty Gear / anime combat punch helpers.
 *
 *  - 40-65 ms freeze-frame hitstop on heavy finishers.
 *  - Stepped combat keyframe snaps (quantise animation time to 12-15 fps holds
 *    during impact windows so strikes land on crisp held poses).
 *  - Per-hero smear / squash-and-stretch finisher specs (Mahi charge, Kaka
 *    sonic dive, Bhasma fire palms, Naga electric fang, Mayur diamond feather
 *    volley, Avasta purifying beam).
 */

export const FINISHER_HITSTOP = { minMs: 40, maxMs: 65 } as const;

export function clampFinisherHitstop(ms: number): number {
  if (!Number.isFinite(ms)) return FINISHER_HITSTOP.minMs;
  return clamp(Math.round(ms), FINISHER_HITSTOP.minMs, FINISHER_HITSTOP.maxMs);
}

export type SmearKind =
  | 'charge-squash'
  | 'sonic-dive'
  | 'fire-palm'
  | 'electric-fang'
  | 'diamond-feather'
  | 'purifying-beam';

export interface FinisherSmearSpec {
  heroId: HeroId;
  slot: MoveSlot;
  kind: SmearKind;
  durationMs: number;
  squashY: number;
  stretch: number;
  smearScale: number;
  color: number;
  snapFps: number;
}

const SMEARS: FinisherSmearSpec[] = [
  { heroId: 'mahi', slot: 'attack2', kind: 'charge-squash', durationMs: 440, squashY: 0.86, stretch: 1.16, smearScale: 2.4, color: 0xffb066, snapFps: 12 },
  { heroId: 'mahi', slot: 'ultimate', kind: 'charge-squash', durationMs: 520, squashY: 0.84, stretch: 1.2, smearScale: 3.0, color: 0xffb066, snapFps: 12 },
  { heroId: 'kaka', slot: 'attack2', kind: 'sonic-dive', durationMs: 380, squashY: 0.9, stretch: 1.22, smearScale: 2.2, color: 0x6fd8ff, snapFps: 15 },
  { heroId: 'kaka', slot: 'special', kind: 'sonic-dive', durationMs: 420, squashY: 0.92, stretch: 1.14, smearScale: 2.8, color: 0x6fd8ff, snapFps: 15 },
  { heroId: 'bhasma', slot: 'attack1', kind: 'fire-palm', durationMs: 320, squashY: 0.94, stretch: 1.1, smearScale: 1.9, color: 0xff6a2a, snapFps: 12 },
  { heroId: 'bhasma', slot: 'special', kind: 'fire-palm', durationMs: 480, squashY: 0.88, stretch: 1.18, smearScale: 3.1, color: 0xff6a2a, snapFps: 12 },
  { heroId: 'naga', slot: 'attack2', kind: 'electric-fang', durationMs: 360, squashY: 0.95, stretch: 1.16, smearScale: 2.3, color: 0x36d6a0, snapFps: 15 },
  { heroId: 'naga', slot: 'ultimate', kind: 'electric-fang', durationMs: 500, squashY: 0.9, stretch: 1.2, smearScale: 3.0, color: 0x36d6a0, snapFps: 12 },
  { heroId: 'mayur', slot: 'attack1', kind: 'diamond-feather', durationMs: 300, squashY: 0.96, stretch: 1.08, smearScale: 2.0, color: 0x7ef0ff, snapFps: 15 },
  { heroId: 'mayur', slot: 'ultimate', kind: 'diamond-feather', durationMs: 520, squashY: 0.9, stretch: 1.16, smearScale: 3.2, color: 0x7ef0ff, snapFps: 15 },
  { heroId: 'avasta', slot: 'special', kind: 'purifying-beam', durationMs: 460, squashY: 0.93, stretch: 1.12, smearScale: 2.6, color: 0xffdf70, snapFps: 12 },
  { heroId: 'avasta', slot: 'ultimate', kind: 'purifying-beam', durationMs: 560, squashY: 0.88, stretch: 1.18, smearScale: 3.4, color: 0xffdf70, snapFps: 12 },
];

export function finisherSmearFor(heroId: HeroId, slot: MoveSlot): FinisherSmearSpec | null {
  return SMEARS.find((s) => s.heroId === heroId && s.slot === slot) ?? null;
}

export function listFinisherSmears(): readonly FinisherSmearSpec[] {
  return SMEARS;
}

/** Heavy finishers (special/ultimate or high hitstop moves) use 40-65 ms stop. */
export function finisherHitstopFor(move: Pick<MoveSpec, 'slot' | 'hitstopMs' | 'kind' | 'impact'>): number {
  const heavy = move.slot === 'special' || move.slot === 'ultimate' || move.kind === 'dash' || move.kind === 'beam' || move.impact === 'explosion' || move.impact === 'shockwave';
  if (!heavy) return move.hitstopMs;
  return clampFinisherHitstop(move.hitstopMs);
}

export interface SnapStep {
  advance: number;
  remainder: number;
  snapped: boolean;
}

/**
 * Quantises animation time to `1/fps` holds. During a stepped-snap window the
 * mixer advances in whole keyframe steps (or holds still between them), giving
 * the Guilty Gear "land on a drawn key" feel instead of smooth interpolation.
 */
export function steppedSnapStep(delta: number, accumulator: number, fps = 12, strength = 1): SnapStep {
  const safeDelta = Number.isFinite(delta) && delta > 0 ? delta : 0;
  const safeFps = clamp(Math.round(fps), 6, 24);
  const frame = 1 / safeFps;
  const total = accumulator + safeDelta;
  const whole = Math.floor(total / frame + 1e-6) * frame;
  const remainder = Math.max(0, total - whole);
  const advance = whole * clamp(strength, 0, 1) + remainder * (1 - clamp(strength, 0, 1));
  return { advance, remainder, snapped: whole > 0 };
}
