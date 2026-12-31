import { describe, expect, it, beforeEach } from 'vitest';
import { BeltSystem, type BeltCallbacks } from '../../src/player/BeltSystem';
import { ENERGY_MAX, QUICK_SWAP_ENERGY_COST, SWAP_ENERGY_COST } from '../../src/combat/CombatRules';
import type { HeroId } from '../../src/assets/manifest';

interface Harness {
  belt: BeltSystem;
  swaps: HeroId[];
  toasts: string[];
  openStates: boolean[];
  masterStates: boolean[];
  allowSwap: boolean;
}

function makeHarness(): Harness {
  const harness = {
    swaps: [] as HeroId[],
    toasts: [] as string[],
    openStates: [] as boolean[],
    masterStates: [] as boolean[],
    allowSwap: true,
  } as Harness;
  const callbacks: BeltCallbacks = {
    performSwap: (id: HeroId) => {
      if (!harness.allowSwap) return false;
      harness.swaps.push(id);
      return true;
    },
    onWheelOpenChange: (open) => harness.openStates.push(open),
    onToast: (msg) => harness.toasts.push(msg),
    onMasterControlChange: (on) => harness.masterStates.push(on),
    onWheelTick: () => undefined,
  };
  harness.belt = new BeltSystem(callbacks);
  return harness;
}

describe('Mystical Belt system', () => {
  let h: Harness;

  beforeEach(() => {
    h = makeHarness();
    h.belt.configure({
      unlocked: ['raj', 'mahi', 'bhasma', 'kaka'],
      masterControlUnlocked: false,
      masterControl: false,
    });
    h.belt.setCurrentHero('raj');
  });

  it('spends energy and starts a cooldown on a normal swap', () => {
    const ok = h.belt.requestSwap('mahi');
    expect(ok).toBe(true);
    expect(h.belt.currentHero).toBe('mahi');
    expect(h.belt.energy).toBe(ENERGY_MAX - SWAP_ENERGY_COST);
    expect(h.belt.swapCooldown).toBeGreaterThan(0);
    expect(h.swaps).toEqual(['mahi']);
  });

  it('blocks locked heroes and cooldown/energy failures with feedback', () => {
    expect(h.belt.requestSwap('avasta')).toBe(false);
    expect(h.toasts[h.toasts.length - 1]).toContain('Locked');
    h.belt.requestSwap('mahi');
    expect(h.belt.requestSwap('bhasma')).toBe(false);
    expect(h.toasts[h.toasts.length - 1]).toBe('Belt recharging');
    h.belt.energy = 5;
    h.belt.swapCooldown = 0;
    expect(h.belt.requestSwap('bhasma')).toBe(false);
    expect(h.toasts[h.toasts.length - 1]).toBe('Not enough energy');
  });

  it('quick-swaps to the next unlocked hero at a reduced cost', () => {
    const ok = h.belt.quickSwap();
    expect(ok).toBe(true);
    expect(h.belt.currentHero).toBe('mahi');
    expect(h.belt.energy).toBe(ENERGY_MAX - QUICK_SWAP_ENERGY_COST);
    expect(h.swaps).toEqual(['mahi']);
  });

  it('rolls back the energy cost when the player controller refuses a swap', () => {
    h.allowSwap = false;
    const before = h.belt.energy;
    expect(h.belt.requestSwap('mahi')).toBe(false);
    expect(h.belt.energy).toBe(before);
    expect(h.belt.currentHero).toBe('raj');
  });

  it('unlocks free instant swaps with Master Control', () => {
    expect(h.belt.toggleMasterControl(true)).toBe(false);
    h.belt.masterControlUnlocked = true;
    expect(h.belt.toggleMasterControl(true)).toBe(true);
    h.belt.swapCooldown = 5;
    expect(h.belt.requestSwap('avasta')).toBe(false); // still locked/unowned
    expect(h.belt.quickSwap()).toBe(true);
    expect(h.belt.energy).toBe(ENERGY_MAX);
    expect(h.belt.swapCooldown).toBeLessThan(0.5);
    h.belt.setCurrentHero('raj');
    expect(h.belt.requestSwap('kaka')).toBe(true);
    expect(h.belt.energy).toBe(ENERGY_MAX);
  });

  it('opens the radial wheel, dilates time to 0.25x and restores on close', () => {
    h.belt.openWheel();
    expect(h.belt.open).toBe(true);
    expect(h.openStates).toEqual([true]);
    h.belt.update(0.5, true);
    expect(h.belt.slowmo).toBeCloseTo(0.25, 2);
    h.belt.closeWheel();
    h.belt.update(0.5, true);
    expect(h.belt.slowmo).toBeCloseTo(1, 2);
    expect(h.openStates).toEqual([true, false]);
  });

  it('selects wheel slots from pointer angles and cycles with wrap-around', () => {
    h.belt.selectByAngle(-Math.PI / 2);
    expect(h.belt.selectedIndex).toBe(0);
    h.belt.selectByAngle(Math.PI / 2);
    expect(h.belt.selectedIndex).toBe(4);
    h.belt.cycle(-1);
    expect(h.belt.selectedIndex).toBe(3);
    h.belt.selectIndex(-3);
    expect(h.belt.selectedIndex).toBe(5);
  });
});
