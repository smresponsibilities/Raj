import type { HeroId } from '../assets/manifest';
import { HERO_ORDER } from './Movesets';

export const CANON_FORM_DURATION = 24;
export const CANON_WARNING_SECONDS = 5;
export const CANON_RECHARGE_SECONDS = 6;
export const CANON_GLITCH_CHANCE = 0.15;

export type FormTimerPhase = 'active' | 'warning' | 'expired';

/** Advances the canonical active-form timer; returns when it enters warning/expiry. */
export function tickFormTimer(remaining: number, dt: number): { remaining: number; phase: FormTimerPhase } {
  const next = Math.max(0, remaining - Math.max(0, dt));
  if (next <= 0) return { remaining: 0, phase: 'expired' };
  if (next <= CANON_WARNING_SECONDS) return { remaining: next, phase: 'warning' };
  return { remaining: next, phase: 'active' };
}

/** 15% mistransformation glitch roll — only outside Master Control. */
export function shouldTriggerGlitch(enabled: boolean, masterControl: boolean, roll: number): boolean {
  if (!enabled || masterControl) return false;
  return roll < CANON_GLITCH_CHANCE;
}

/**
 * Picks the unexpected hero a mistransformation lands on. Never returns the
 * current or requested hero so the glitch always feels like a wrong form.
 */
export function pickGlitchHero(
  current: HeroId,
  requested: HeroId,
  unlocked: readonly HeroId[],
  roll: number,
): HeroId | null {
  const candidates = HERO_ORDER.filter((id) => unlocked.includes(id) && id !== current && id !== requested);
  if (candidates.length === 0) {
    const fallback = HERO_ORDER.filter((id) => unlocked.includes(id) && id !== current);
    if (fallback.length === 0) return null;
    const idx = Math.min(fallback.length - 1, Math.max(0, Math.floor(roll * fallback.length)));
    return fallback[idx];
  }
  const idx = Math.min(candidates.length - 1, Math.max(0, Math.floor(roll * candidates.length)));
  return candidates[idx];
}

export function rechargeFraction(remaining: number, total: number): number {
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - remaining / total));
}

export function timerPulse(elapsedSeconds: number, warning: boolean): number {
  if (!warning) return 0;
  return 0.5 + 0.5 * Math.sin(elapsedSeconds * Math.PI * 4);
}

export const GLITCH_CALLOUTS: readonly string[] = [
  'Canon glitch! That is not the form you asked for…',
  'Mistransformation! The belt picked someone else!',
  'Belt static! Wrong avatar — roll with it!',
  'Ultimatrix glitch! Unexpected hero inbound!',
];

export function glitchCallout(seed: number): string {
  const idx = Math.abs(Math.floor(seed)) % GLITCH_CALLOUTS.length;
  return GLITCH_CALLOUTS[idx];
}
