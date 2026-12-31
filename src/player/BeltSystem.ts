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
import {
  CANON_FORM_DURATION,
  CANON_WARNING_SECONDS,
  glitchCallout,
  pickGlitchHero,
  shouldTriggerGlitch,
  tickFormTimer,
  timerPulse,
  type FormTimerPhase,
} from '../combat/BeltCanonRules';
import { damp } from '../engine/MathUtil';

export interface BeltCallbacks {
  performSwap(targetId: HeroId): boolean;
  onWheelOpenChange(open: boolean): void;
  onToast(message: string, warn?: boolean): void;
  onMasterControlChange(on: boolean): void;
  onWheelTick(): void;
  onAscendChange?(on: boolean): void;
  onGlitch?(message: string): void;
  onFormWarning?(): void;
  onFormRevert?(): void;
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
  ascended: boolean;
  ascendedUnlocked: boolean;
  canonTimerEnabled: boolean;
  canonGlitchEnabled: boolean;
  formTimerRemaining: number;
  formTimerPhase: FormTimerPhase;
  formWarningPulse: number;
  cinematicTransform: boolean;
  lastGlitch: boolean;
}

/**
 * Mystical Belt: radial hero wheel with slow-motion time dilation, energy and
 * cooldown costs, Master Control toggle and mid-combo/mid-air quick-swap.
 * V2 adds the cinematic/instant swap toggle, Mahashakti Ascended mode, the
 * canonical form timer and the optional 15% mistransformation glitch.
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

  cinematicTransform = true;
  canonTimerEnabled = false;
  canonGlitchEnabled = false;
  ascended = false;
  ascendedUnlocked = false;
  lastSwapMode: 'wheel' | 'quick' | 'glitch' = 'wheel';
  lastGlitch = false;
  formTimerRemaining = 0;
  formTimerPhase: FormTimerPhase = 'active';
  formWarningPulse = 0;
  glitchCount = 0;
  random: () => number = Math.random;

  private callbacks: BeltCallbacks;
  private readonly tickState = { energy: ENERGY_MAX, swapCooldown: 0, regenEnabled: true };
  private pulseElapsed = 0;

  constructor(callbacks: BeltCallbacks) {
    this.callbacks = callbacks;
  }

  configure(options: { unlocked: HeroId[]; masterControlUnlocked: boolean; masterControl: boolean }): void {
    this.unlocked = options.unlocked.slice();
    this.masterControlUnlocked = options.masterControlUnlocked;
    this.masterControl = options.masterControlUnlocked ? options.masterControl : false;
    this.energy = ENERGY_MAX;
    this.swapCooldown = 0;
    this.formTimerRemaining = 0;
    this.formTimerPhase = 'active';
    this.closeWheel();
    this.selectedIndex = Math.max(0, HERO_ORDER.indexOf(this.currentHero));
  }

  setCanonOptions(options: { cinematicTransform?: boolean; canonTimer?: boolean; canonGlitch?: boolean }): void {
    if (options.cinematicTransform !== undefined) this.cinematicTransform = options.cinematicTransform;
    if (options.canonTimer !== undefined) {
      this.canonTimerEnabled = options.canonTimer;
      if (!options.canonTimer) {
        this.formTimerRemaining = 0;
        this.formTimerPhase = 'active';
      }
    }
    if (options.canonGlitch !== undefined) this.canonGlitchEnabled = options.canonGlitch;
  }

  setAscendedUnlocked(unlocked: boolean, keepActive = false): void {
    this.ascendedUnlocked = unlocked;
    if (!unlocked && !keepActive) this.ascended = false;
  }

  setAscended(on: boolean): boolean {
    if (on && !this.ascendedUnlocked) {
      this.callbacks.onToast('Mahashakti locked — defeat Zohak (or enter Sandbox)', true);
      return false;
    }
    if (this.ascended === on) return this.ascended;
    this.ascended = on;
    this.callbacks.onAscendChange?.(on);
    this.callbacks.onToast(on ? 'Mahashakti Ascended form!' : 'Ascended form released');
    this.callbacks.onWheelTick();
    return this.ascended;
  }

  toggleAscended(force?: boolean): boolean {
    const next = force ?? !this.ascended;
    if (next && !this.ascendedUnlocked) {
      this.callbacks.onToast('Mahashakti locked — defeat Zohak (or enter Sandbox)', true);
      return false;
    }
    return this.setAscended(next);
  }

  private rollGlitch(requested: HeroId): HeroId | null {
    if (!shouldTriggerGlitch(this.canonGlitchEnabled, this.masterControl, this.random())) return null;
    const pick = pickGlitchHero(this.currentHero, requested, this.unlocked, this.random());
    return pick;
  }

  private startFormTimer(): void {
    if (!this.canonTimerEnabled) return;
    this.formTimerRemaining = CANON_FORM_DURATION;
    this.formTimerPhase = 'active';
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
    const raw = Math.round((angle + Math.PI / 2) / ((Math.PI * 2) / n));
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
      ascended: this.ascended,
      ascendedUnlocked: this.ascendedUnlocked,
      canonTimerEnabled: this.canonTimerEnabled,
      canonGlitchEnabled: this.canonGlitchEnabled,
      formTimerRemaining: this.formTimerRemaining,
      formTimerPhase: this.formTimerPhase,
      formWarningPulse: this.formWarningPulse,
      cinematicTransform: this.cinematicTransform,
      lastGlitch: this.lastGlitch,
    };
  }

  requestSwap(targetId: HeroId): boolean {
    if (targetId === this.currentHero) {
      this.callbacks.onToast('Already transformed', true);
      return false;
    }
    if (!this.isUnlocked(targetId)) {
      this.callbacks.onToast('Locked in Adventure', true);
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
    const glitchTarget = this.rollGlitch(targetId);
    const actualId = glitchTarget ?? targetId;
    const cost = this.masterControl ? 0 : SWAP_ENERGY_COST;
    const before = this.energy;
    this.lastGlitch = glitchTarget !== null;
    this.lastSwapMode = this.lastGlitch ? 'glitch' : 'wheel';
    const swapped = this.callbacks.performSwap(actualId);
    if (!swapped) {
      this.energy = before;
      this.lastGlitch = false;
      return false;
    }
    this.energy = Math.max(0, before - cost);
    this.swapCooldown = this.masterControl ? 0.25 : SWAP_COOLDOWN;
    this.currentHero = actualId;
    if (this.lastGlitch) {
      this.glitchCount += 1;
      this.callbacks.onGlitch?.(glitchCallout(this.glitchCount * 7 + Math.floor(this.random() * 100)));
    }
    this.startFormTimer();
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
      const glitchTarget = this.rollGlitch(candidate);
      const actualId = glitchTarget ?? candidate;
      const cost = this.masterControl ? 0 : QUICK_SWAP_ENERGY_COST;
      const before = this.energy;
      this.lastGlitch = glitchTarget !== null;
      this.lastSwapMode = this.lastGlitch ? 'glitch' : 'quick';
      if (!this.callbacks.performSwap(actualId)) return false;
      this.energy = Math.max(0, before - cost);
      this.swapCooldown = this.masterControl ? 0.15 : 0.4;
      this.currentHero = actualId;
      this.selectedIndex = Math.max(0, HERO_ORDER.indexOf(actualId));
      if (this.lastGlitch) {
        this.glitchCount += 1;
        this.callbacks.onGlitch?.(glitchCallout(this.glitchCount * 11 + Math.floor(this.random() * 100)));
      }
      this.startFormTimer();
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

    if (this.canonTimerEnabled && this.formTimerRemaining > 0) {
      const prevPhase = this.formTimerPhase;
      const tick = tickFormTimer(this.formTimerRemaining, dt);
      this.formTimerRemaining = tick.remaining;
      this.formTimerPhase = tick.phase;
      this.pulseElapsed += dt;
      this.formWarningPulse = timerPulse(this.pulseElapsed, tick.phase === 'warning' && tick.remaining <= CANON_WARNING_SECONDS);
      if (tick.phase === 'warning' && prevPhase !== 'warning') {
        this.callbacks.onFormWarning?.();
      }
      if (tick.phase === 'expired') {
        this.formTimerRemaining = 0;
        this.formTimerPhase = 'expired';
        const reverted = this.currentHero !== 'raj';
        if (reverted && this.callbacks.performSwap('raj')) {
          this.currentHero = 'raj';
          this.selectedIndex = 0;
          this.swapCooldown = 0.5;
          this.callbacks.onToast('Canon form timer expired — reverted to Raj', true);
          this.callbacks.onFormRevert?.();
          this.callbacks.onWheelTick();
        }
      }
    } else {
      this.formWarningPulse = 0;
    }
  }

  spendEnergy(amount: number): boolean {
    if (amount <= 0) return true;
    if (this.energy < amount) return false;
    this.energy -= amount;
    return true;
  }
}
