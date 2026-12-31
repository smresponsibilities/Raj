import { describe, expect, it, beforeEach } from 'vitest';
import type { HeroId } from '../../src/assets/manifest';
import { BeltSystem, type BeltCallbacks, type BeltWheelState } from '../../src/player/BeltSystem';
import {
  CANON_FORM_DURATION,
  CANON_GLITCH_CHANCE,
  CANON_RECHARGE_SECONDS,
  CANON_WARNING_SECONDS,
  GLITCH_CALLOUTS,
  glitchCallout,
  pickGlitchHero,
  rechargeFraction,
  shouldTriggerGlitch,
  tickFormTimer,
  timerPulse,
} from '../../src/combat/BeltCanonRules';
import {
  COUNTER_DAMAGE_MULTIPLIER,
  COUNTER_WINDOW,
  DODGE_DURATION,
  JUGGLE_DAMAGE_MULTIPLIER,
  PERFECT_DODGE_SLOWMO_MS,
  PERFECT_DODGE_SLOWMO_SCALE,
  PERFECT_DODGE_WINDOW,
  PARRY_ENERGY_REFUND,
  PARRY_WINDOW,
  counterDamageScale,
  dodgeDirection,
  isAirLauncherSlot,
  juggleScale,
  resolveIncomingHit,
  selectLockTarget,
} from '../../src/combat/ActionRules';

const UNLOCKED: HeroId[] = ['raj', 'mahi', 'bhasma', 'kaka'];

interface CanonHarness {
  belt: BeltSystem;
  swaps: HeroId[];
  toasts: string[];
  glitches: string[];
  ascend: boolean[];
  warnings: number;
  reverts: number;
}

function makeHarness(): CanonHarness {
  const h = {
    swaps: [] as HeroId[],
    toasts: [] as string[],
    glitches: [] as string[],
    ascend: [] as boolean[],
    warnings: 0,
    reverts: 0,
  } as CanonHarness;
  const callbacks: BeltCallbacks = {
    performSwap: (id: HeroId) => {
      h.swaps.push(id);
      return true;
    },
    onWheelOpenChange: () => undefined,
    onToast: (message) => h.toasts.push(message),
    onMasterControlChange: () => undefined,
    onWheelTick: () => undefined,
    onAscendChange: (on) => h.ascend.push(on),
    onGlitch: (message) => h.glitches.push(message),
    onFormWarning: () => {
      h.warnings += 1;
    },
    onFormRevert: () => {
      h.reverts += 1;
    },
  };
  h.belt = new BeltSystem(callbacks);
  return h;
}

describe('lock-on targeting rules', () => {
  const candidates = [
    { id: 1, x: 4, z: 0, alive: true },
    { id: 2, x: 8, z: 0, alive: true },
    { id: 3, x: 12, z: 0, alive: true },
    { id: 4, x: 1, z: 0, alive: false },
    { id: 5, x: 60, z: 0, alive: true },
  ];

  it('locks the nearest living target inside range', () => {
    expect(selectLockTarget(candidates, 0, 0, null)).toBe(1);
  });

  it('cycles to the next living target when lock-on is pressed again', () => {
    expect(selectLockTarget(candidates, 0, 0, 1)).toBe(2);
    expect(selectLockTarget(candidates, 0, 0, 2)).toBe(3);
  });

  it('returns null when only one target remains (toggle lock off) or none are in range', () => {
    expect(selectLockTarget([{ id: 3, x: 12, z: 0, alive: true }], 0, 0, 3)).toBeNull();
    expect(selectLockTarget([{ id: 1, x: 40, z: 0, alive: true }], 0, 0, null)).toBeNull();
    expect(selectLockTarget([], 0, 0, null)).toBeNull();
  });

  it('ignores dead targets and respects a custom max range', () => {
    expect(selectLockTarget(candidates, 0, 0, null, 2)).toBeNull();
    expect(selectLockTarget(candidates, 0, 0, null, 5)).toBe(1);
  });
});

describe('dodge, parry and guard resolution', () => {
  it('perfect dodge negates damage, opens a counter window and triggers 0.25x slow-mo', () => {
    const result = resolveIncomingHit({
      guarding: false,
      guardHeldTime: 0,
      dodging: true,
      dodgeWindowRemaining: 0.2,
      damage: 30,
      counterActive: false,
    });
    expect(result.outcome).toBe('dodged');
    expect(result.damage).toBe(0);
    expect(result.slowmoMs).toBe(PERFECT_DODGE_SLOWMO_MS);
    expect(result.counterSeconds).toBe(COUNTER_WINDOW);
    expect(result.energyRefund).toBe(10);
    expect(PERFECT_DODGE_SLOWMO_SCALE).toBe(0.25);
  });

  it('a late dodge still takes full damage', () => {
    const result = resolveIncomingHit({
      guarding: false,
      guardHeldTime: 0,
      dodging: true,
      dodgeWindowRemaining: 0,
      damage: 30,
      counterActive: false,
    });
    expect(result.outcome).toBe('hit');
    expect(result.damage).toBe(30);
  });

  it('timed guard inside the parry window negates damage and refunds energy', () => {
    const result = resolveIncomingHit({
      guarding: true,
      guardHeldTime: PARRY_WINDOW,
      dodging: false,
      dodgeWindowRemaining: 0,
      damage: 25,
      counterActive: false,
    });
    expect(result.outcome).toBe('parry');
    expect(result.damage).toBe(0);
    expect(result.energyRefund).toBe(PARRY_ENERGY_REFUND);
    expect(result.counterSeconds).toBe(COUNTER_WINDOW);
  });

  it('held guard outside the parry window reduces damage to 25%', () => {
    const result = resolveIncomingHit({
      guarding: true,
      guardHeldTime: PARRY_WINDOW + 0.3,
      dodging: false,
      dodgeWindowRemaining: 0,
      damage: 20,
      counterActive: false,
    });
    expect(result.outcome).toBe('guarded');
    expect(result.damage).toBe(5);
  });

  it('unguarded hits pass through at full damage', () => {
    const result = resolveIncomingHit({
      guarding: false,
      guardHeldTime: 5,
      dodging: false,
      dodgeWindowRemaining: 0,
      damage: 17,
      counterActive: false,
    });
    expect(result.outcome).toBe('hit');
    expect(result.damage).toBe(17);
  });

  it('prioritises perfect dodge over guard when both overlap', () => {
    const result = resolveIncomingHit({
      guarding: true,
      guardHeldTime: 0,
      dodging: true,
      dodgeWindowRemaining: PERFECT_DODGE_WINDOW,
      damage: 40,
      counterActive: false,
    });
    expect(result.outcome).toBe('dodged');
  });

  it('applies the 1.5x counter-strike bonus only while the window is open', () => {
    expect(counterDamageScale(0.4)).toBe(COUNTER_DAMAGE_MULTIPLIER);
    expect(counterDamageScale(0)).toBe(1);
    expect(COUNTER_DAMAGE_MULTIPLIER).toBe(1.5);
  });

  it('grants the 1.2x juggle bonus only for airborne attacker and target', () => {
    expect(juggleScale(true, true)).toBe(JUGGLE_DAMAGE_MULTIPLIER);
    expect(juggleScale(true, false)).toBe(1);
    expect(juggleScale(false, true)).toBe(1);
    expect(juggleScale(false, false)).toBe(1);
    expect(isAirLauncherSlot('attack2')).toBe(true);
    expect(isAirLauncherSlot('attack1')).toBe(false);
  });

  it('dodges backwards opposite the movement input or facing direction', () => {
    expect(dodgeDirection(1, 0, 0, 1)).toEqual({ x: -1, z: 0 });
    expect(dodgeDirection(0, 0, 0, 1)).toEqual({ x: 0, z: -1 });
    expect(dodgeDirection(0, -1, 1, 0)).toEqual({ x: 0, z: 1 });
    expect(DODGE_DURATION).toBeGreaterThan(0.2);
  });
});

describe('canonical belt rules', () => {
  it('ticks the form timer through active, warning and expired phases', () => {
    const active = tickFormTimer(CANON_FORM_DURATION, 1);
    expect(active.phase).toBe('active');
    expect(active.remaining).toBeCloseTo(CANON_FORM_DURATION - 1, 4);
    const warning = tickFormTimer(CANON_WARNING_SECONDS + 1, 1);
    expect(warning.phase).toBe('warning');
    expect(warning.remaining).toBeCloseTo(CANON_WARNING_SECONDS, 4);
    const expired = tickFormTimer(0.5, 1);
    expect(expired.phase).toBe('expired');
    expect(expired.remaining).toBe(0);
  });

  it('handles zero and negative timesteps without underflow', () => {
    expect(tickFormTimer(10, 0)).toEqual({ remaining: 10, phase: 'active' });
    expect(tickFormTimer(10, -5).remaining).toBe(10);
    expect(tickFormTimer(3, 0.01).phase).toBe('warning');
  });

  it('rolls the 15% mistransformation glitch only outside Master Control', () => {
    expect(CANON_GLITCH_CHANCE).toBe(0.15);
    expect(shouldTriggerGlitch(true, false, 0.05)).toBe(true);
    expect(shouldTriggerGlitch(true, false, 0.15)).toBe(false);
    expect(shouldTriggerGlitch(true, true, 0.01)).toBe(false);
    expect(shouldTriggerGlitch(false, false, 0.01)).toBe(false);
  });

  it('picks an unexpected unlocked hero for a glitch, never the current or requested hero', () => {
    const pick = pickGlitchHero('raj', 'mahi', UNLOCKED, 0);
    expect(pick).toBe('bhasma');
    expect(pickGlitchHero('raj', 'mahi', UNLOCKED, 0.99)).toBe('kaka');
    expect(UNLOCKED).toContain(pick);
  });

  it('falls back to another unlocked hero when only the requested hero is available', () => {
    expect(pickGlitchHero('raj', 'mahi', ['raj', 'mahi'], 0.5)).toBe('mahi');
    expect(pickGlitchHero('raj', 'mahi', ['raj'], 0.5)).toBeNull();
    expect(pickGlitchHero('mahi', 'bhasma', ['raj', 'mahi', 'bhasma', 'naga'], 0.5)).toBe('naga');
  });

  it('encodes recharge, warning pulses and glitch callouts deterministically', () => {
    expect(CANON_RECHARGE_SECONDS).toBeGreaterThan(0);
    expect(rechargeFraction(0, 6)).toBe(1);
    expect(rechargeFraction(3, 6)).toBe(0.5);
    expect(rechargeFraction(9, 6)).toBe(0);
    expect(rechargeFraction(1, 0)).toBe(1);
    expect(timerPulse(0.125, false)).toBe(0);
    expect(timerPulse(0.125, true)).toBeCloseTo(1, 5);
    expect(timerPulse(0, true)).toBeCloseTo(0.5, 5);
    expect(GLITCH_CALLOUTS.length).toBeGreaterThanOrEqual(4);
    expect(glitchCallout(7)).toBe(glitchCallout(7));
    expect(GLITCH_CALLOUTS).toContain(glitchCallout(3));
  });
});

describe('BeltSystem canon integration', () => {
  let h: CanonHarness;

  beforeEach(() => {
    h = makeHarness();
    h.belt.configure({ unlocked: UNLOCKED.slice(), masterControlUnlocked: false, masterControl: false });
    h.belt.setCurrentHero('raj');
  });

  it('defaults to cinematic swaps with canon timer and glitch disabled', () => {
    const state = h.belt.getWheelState();
    expect(state.cinematicTransform).toBe(true);
    expect(state.canonTimerEnabled).toBe(false);
    expect(state.canonGlitchEnabled).toBe(false);
    expect(state.ascended).toBe(false);
    expect(state.ascendedUnlocked).toBe(false);
    expect(state.formTimerRemaining).toBe(0);
    expect(h.belt.getWheelState()).toMatchObject({ lastGlitch: false, canonTimerEnabled: false });
  });

  it('starts the canon form timer on transform, warns, then reverts to Raj on expiry', () => {
    h.belt.setCanonOptions({ canonTimer: true });
    expect(h.belt.requestSwap('mahi')).toBe(true);
    expect(h.belt.formTimerRemaining).toBe(CANON_FORM_DURATION);
    expect(h.belt.formTimerPhase).toBe('active');
    h.belt.update(10, true);
    expect(h.belt.formTimerPhase).toBe('active');
    h.belt.update(10, true);
    expect(h.belt.formTimerPhase).toBe('warning');
    expect(h.warnings).toBe(1);
    h.belt.update(4.5, true);
    expect(h.belt.currentHero).toBe('raj');
    expect(h.belt.selectedIndex).toBe(0);
    expect(h.reverts).toBe(1);
    expect(h.swaps).toEqual(['mahi', 'raj']);
    expect(h.toasts.some((t) => t.includes('reverted to Raj'))).toBe(true);
    expect(h.belt.formTimerRemaining).toBe(0);
  });

  it('does not run the form timer when the canon timer option is off', () => {
    h.belt.requestSwap('mahi');
    h.belt.update(30, true);
    expect(h.belt.currentHero).toBe('mahi');
    expect(h.belt.formTimerRemaining).toBe(0);
  });

  it('glitches into an unexpected unlocked hero outside Master Control', () => {
    h.belt.setCanonOptions({ canonGlitch: true });
    h.belt.random = () => 0.05;
    expect(h.belt.requestSwap('mahi')).toBe(true);
    expect(h.belt.currentHero).toBe('bhasma');
    expect(h.belt.lastGlitch).toBe(true);
    expect(h.belt.lastSwapMode).toBe('glitch');
    expect(h.swaps).toEqual(['bhasma']);
    expect(h.glitches.length).toBe(1);
    expect(h.belt.glitchCount).toBe(1);
    expect(h.belt.getWheelState().lastGlitch).toBe(true);
  });

  it('does not glitch when Master Control is online or the roll misses', () => {
    h.belt.setCanonOptions({ canonGlitch: true });
    h.belt.masterControlUnlocked = true;
    h.belt.toggleMasterControl(true);
    h.belt.random = () => 0.01;
    expect(h.belt.requestSwap('mahi')).toBe(true);
    expect(h.belt.currentHero).toBe('mahi');
    expect(h.belt.lastGlitch).toBe(false);
    expect(h.belt.lastSwapMode).toBe('wheel');
    h.belt.toggleMasterControl(false);
    h.belt.setCurrentHero('raj');
    h.belt.swapCooldown = 0;
    h.belt.energy = 100;
    h.belt.random = () => 0.5;
    expect(h.belt.requestSwap('mahi')).toBe(true);
    expect(h.belt.currentHero).toBe('mahi');
    expect(h.belt.lastGlitch).toBe(false);
  });

  it('quick-swap marks its own swap mode and still respects canon glitch', () => {
    h.belt.setCurrentHero('raj');
    expect(h.belt.quickSwap()).toBe(true);
    expect(h.belt.lastSwapMode).toBe('quick');
    expect(h.belt.currentHero).toBe('mahi');
    h.belt.setCurrentHero('raj');
    h.belt.swapCooldown = 0;
    h.belt.energy = 100;
    h.belt.setCanonOptions({ canonGlitch: true });
    h.belt.random = () => 0.02;
    expect(h.belt.quickSwap()).toBe(true);
    expect(h.belt.lastSwapMode).toBe('glitch');
    expect(h.belt.currentHero).not.toBe('mahi');
    expect(h.belt.lastGlitch).toBe(true);
  });

  it('unlocks and toggles Mahashakti only after it is unlocked', () => {
    expect(h.belt.toggleAscended()).toBe(false);
    expect(h.toasts[h.toasts.length - 1]).toContain('Mahashakti locked');
    expect(h.belt.setAscended(true)).toBe(false);
    h.belt.setAscendedUnlocked(true);
    expect(h.belt.toggleAscended()).toBe(true);
    expect(h.belt.ascended).toBe(true);
    expect(h.ascend).toEqual([true]);
    expect(h.belt.getWheelState().ascended).toBe(true);
    expect(h.belt.toggleAscended()).toBe(false);
    expect(h.belt.ascended).toBe(false);
    expect(h.ascend).toEqual([true, false]);
    h.belt.setAscended(true);
    h.belt.setAscendedUnlocked(false, true);
    expect(h.belt.ascended).toBe(true);
    h.belt.setAscendedUnlocked(false);
    expect(h.belt.ascended).toBe(false);
  });

  it('exposes canon and ascended flags in the radial wheel state', () => {
    h.belt.setCanonOptions({ cinematicTransform: false, canonTimer: true, canonGlitch: true });
    h.belt.setAscendedUnlocked(true);
    h.belt.setAscended(true);
    const state: BeltWheelState = h.belt.getWheelState();
    expect(state.cinematicTransform).toBe(false);
    expect(state.canonTimerEnabled).toBe(true);
    expect(state.canonGlitchEnabled).toBe(true);
    expect(state.ascended).toBe(true);
    expect(state.ascendedUnlocked).toBe(true);
    expect(state.formTimerPhase).toBe('active');
  });
});
