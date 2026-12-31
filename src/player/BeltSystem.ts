import type { HeroId } from '../assets/manifest';
import { HERO_ORDER } from '../combat/Movesets';
import {
  BELT_SLOWMO_SCALE,
  ENERGY_MAX,
  QUICK_SWAP_ENERGY_COST,
  SWAP_COOLDOWN,
  SWAP_ENERGY_COST,
  canAffordSwap,
  tickBeltTimers,
} from '../combat/CombatRules';
import { damp } from '../engine/MathUtil';

export interface BeltCallbacks {
  performSwap(targetId: HeroId): boolean;
  onWheelOpenChange(open: boolean): void;
  onToast(message: string, warn?: boolean): void;
  onMasterControlChange(on: boolean): void;
  onWheelTick(): void;
}

export interface BeltWheelState {
  open: boolean;
  selectedIndex: number;
  currentHero: HeroId;
  energy: number;
  maxEnergy: number;
  unlocked: HeroId[];
  masterControl: boolean;
  masterControlUnlocked: boolean;
  slowmo: number;
  swapCooldown: number;
  swapCost: number;
}

/**
 * Mystical Belt: radial hero wheel with slow-motion time dilation, energy and
 * cooldown costs, Master Control toggle and mid-combo/mid-air quick-swap.
 * Swaps never touch velocity — the player controller preserves momentum.
 */
export class BeltSystem {
  energy = ENERGY_MAX;
  swapCooldown = 0;
  open = false;
  selectedIndex = 0;
  currentHero: HeroId = 'raj';
  unlocked: HeroId[] = ['raj', 'mahi', 'bhasma', 'kaka'];
  masterControl = false;
  masterControlUnlocked = false;
  slowmo = 1;

  private callbacks: BeltCallbacks;
  private readonly tickState = { energy: ENERGY_MAX, swapCooldown: 0, regenEnabled: true };

  constructor(callbacks: BeltCallbacks) {
    this.callbacks = callbacks;
  }

  configure(options: { unlocked: HeroId[]; masterControlUnlocked: boolean; masterControl: boolean }): void {
    this.unlocked = options.unlocked.slice();
    this.masterControlUnlocked = options.masterControlUnlocked;
    this.masterControl = options.masterControlUnlocked ? options.masterControl : false;
    this.energy = ENERGY_MAX;
    this.swapCooldown = 0;
    this.closeWheel();
    this.selectedIndex = Math.max(0, HERO_ORDER.indexOf(this.currentHero));
  }

  setCurrentHero(id: HeroId): void {
    this.currentHero = id;
    this.selectedIndex = Math.max(0, HERO_ORDER.indexOf(id));
  }

  openWheel(): void {
    if (this.open) return;
    this.open = true;
    this.selectedIndex = Math.max(0, HERO_ORDER.indexOf(this.currentHero));
    this.callbacks.onWheelOpenChange(true);
    this.callbacks.onWheelTick();
  }

  closeWheel(): void {
    if (!this.open) return;
    this.open = false;
    this.callbacks.onWheelOpenChange(false);
    this.callbacks.onWheelTick();
  }

  toggleWheel(): void {
    if (this.open) this.closeWheel();
    else this.openWheel();
  }

  selectIndex(index: number): void {
    const n = HERO_ORDER.length;
    this.selectedIndex = ((index % n) + n) % n;
    this.callbacks.onWheelTick();
  }

  /** Selects the slot closest to a pointer angle (radians, 0 = +X, clockwise). */
  selectByAngle(angle: number): void {
    const n = HERO_ORDER.length;
    const step = (Math.PI * 2) / n;
    const raw = Math.round((angle + Math.PI / 2) / step);
    this.selectIndex(((raw % n) + n) % n);
  }

  cycle(delta: number): void {
    this.selectIndex(this.selectedIndex + delta);
  }

  isUnlocked(id: HeroId): boolean {
    return this.unlocked.includes(id);
  }

  get swapCost(): number {
    return this.masterControl ? 0 : SWAP_ENERGY_COST;
  }

  getWheelState(): BeltWheelState {
    return {
      open: this.open,
      selectedIndex: this.selectedIndex,
      currentHero: this.currentHero,
      energy: this.energy,
      maxEnergy: ENERGY_MAX,
      unlocked: this.unlocked,
      masterControl: this.masterControl,
      masterControlUnlocked: this.masterControlUnlocked,
      slowmo: this.slowmo,
      swapCooldown: this.swapCooldown,
      swapCost: this.swapCost,
    };
  }

  requestSwap(targetId: HeroId): boolean {
    if (targetId === this.currentHero) {
      this.callbacks.onToast('Already transformed', true);
      return false;
    }
    const check = canAffordSwap(
      this.energy,
      this.swapCooldown,
      targetId,
      this.currentHero,
      this.unlocked,
      this.masterControl,
    );
    if (!check.allowed) {
      this.callbacks.onToast(check.reason, true);
      return false;
    }
    const cost = this.masterControl ? 0 : SWAP_ENERGY_COST;
    const before = this.energy;
    const swapped = this.callbacks.performSwap(targetId);
    if (!swapped) {
      this.energy = before;
      return false;
    }
    this.energy = Math.max(0, before - cost);
    this.swapCooldown = this.masterControl ? 0.25 : SWAP_COOLDOWN;
    this.currentHero = targetId;
    this.closeWheel();
    return true;
  }

  confirmSelection(): boolean {
    const target = HERO_ORDER[this.selectedIndex];
    return this.requestSwap(target);
  }

  /** DMC-style mid-combo / mid-air quick-swap to the next unlocked hero. */
  quickSwap(): boolean {
    const n = HERO_ORDER.length;
    const start = Math.max(0, HERO_ORDER.indexOf(this.currentHero));
    for (let step = 1; step <= n; step++) {
      const candidate = HERO_ORDER[(start + step) % n];
      if (!this.isUnlocked(candidate)) continue;
      if (!this.masterControl) {
        if (this.swapCooldown > 0) {
          this.callbacks.onToast('Belt recharging', true);
          return false;
        }
        if (this.energy < QUICK_SWAP_ENERGY_COST) {
          this.callbacks.onToast('Not enough energy', true);
          return false;
        }
      }
      const cost = this.masterControl ? 0 : QUICK_SWAP_ENERGY_COST;
      const before = this.energy;
      if (!this.callbacks.performSwap(candidate)) return false;
      this.energy = Math.max(0, before - cost);
      this.swapCooldown = this.masterControl ? 0.15 : 0.4;
      this.currentHero = candidate;
      this.selectedIndex = (start + step) % n;
      this.callbacks.onWheelTick();
      return true;
    }
    this.callbacks.onToast('No heroes unlocked', true);
    return false;
  }

  toggleMasterControl(force?: boolean): boolean {
    if (!this.masterControlUnlocked) {
      this.callbacks.onToast('Defeat Zohak to unlock Master Control', true);
      return false;
    }
    const next = force ?? !this.masterControl;
    this.masterControl = next;
    if (next) this.energy = ENERGY_MAX;
    this.callbacks.onMasterControlChange(next);
    this.callbacks.onToast(next ? 'Master Control ONLINE — free swaps' : 'Master Control offline');
    this.callbacks.onWheelTick();
    return this.masterControl;
  }

  update(dt: number, playerAlive: boolean): void {
    this.tickState.energy = this.energy;
    this.tickState.swapCooldown = this.swapCooldown;
    this.tickState.regenEnabled = playerAlive;
    tickBeltTimers(this.tickState, dt, this.masterControl);
    this.energy = Math.min(ENERGY_MAX, this.tickState.energy);
    this.swapCooldown = this.tickState.swapCooldown;
    const targetScale = this.open ? BELT_SLOWMO_SCALE : 1;
    this.slowmo = damp(this.slowmo, targetScale, 12, dt);
    if (Math.abs(this.slowmo - targetScale) < 0.01) this.slowmo = targetScale;
  }

  spendEnergy(amount: number): boolean {
    if (amount <= 0) return true;
    if (this.energy < amount) return false;
    this.energy -= amount;
    return true;
  }
}
