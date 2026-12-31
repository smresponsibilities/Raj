import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { ASSETS, type BossId, type ElementId, type HeroId } from '../assets/manifest';
import { HERO_ORDER } from '../combat/Movesets';
import type { CooldownInfo } from '../combat/CombatSystem';
import type { MoveSlot } from '../combat/CombatTypes';
import type { BeltWheelState } from '../player/BeltSystem';
import type { LightingMode } from '../engine/RendererSetup';
import type { GameAction } from '../engine/InputController';

export type GameMode = 'adventure' | 'sandbox' | 'training';

export interface MissionCardInfo {
  index: number;
  bossId: BossId;
  name: string;
  title: string;
  cleared: boolean;
  unlocked: boolean;
}

export interface MenuState {
  mode: GameMode;
  heroId: HeroId;
  missionIndex: number;
  unlockedHeroes: HeroId[];
  missions: MissionCardInfo[];
  masterControlUnlocked: boolean;
  masterControl: boolean;
  muted: boolean;
}

export interface BossBarInfo {
  id: BossId;
  name: string;
  hp: number;
  maxHp: number;
  phase: number;
  weakness: ElementId;
}

export interface HudCallbacks {
  onStartMode(mode: GameMode, heroId: HeroId, missionIndex: number): void;
  onResume(): void;
  onRestart(): void;
  onReturnToMenu(): void;
  onToggleMasterControl(): void;
  onSpawn(kind: string): void;
  onClearEnemies(): void;
  onRespawnPillars(): void;
  onSetLighting(mode: LightingMode): void;
  onCloseSpawnMenu(): void;
  onBeltConfirm(): void;
  onBeltCancel(): void;
  onBeltSelect(index: number): void;
  onBeltPointer(angle: number): void;
  onBeltMasterToggle(): void;
  onAbility(slot: MoveSlot): void;
  onVirtual(action: GameAction, down: boolean): void;
  onJoystick(x: number, y: number): void;
  onNextMission(): void;
  onRetry(): void;
  onMuteToggle(): void;
  onSkipIntro(): void;
  onOpenPause(): void;
}

interface DamageNumberSlot {
  el: HTMLDivElement;
  active: boolean;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  drift: number;
}

const MAX_DAMAGE_NUMBERS = 22;
const RADAR_WORLD_RADIUS = 24;
const RADAR_SIZE = 132;

const _proj = new Vector3();

const actionLetters: Record<HeroId, string> = {
  raj: 'R',
  mahi: 'M',
  bhasma: 'B',
  kaka: 'K',
  makad_singh: 'MS',
  naga: 'N',
  mayur: 'P',
  avasta: 'A',
};

const slotGlyph = (id: HeroId): string => actionLetters[id];
const elementLabel = (e: ElementId): string => (e === 'none' ? '—' : e.charAt(0).toUpperCase() + e.slice(1));

export class Hud {
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly isTouch: boolean;
  private readonly refs: Record<string, HTMLElement> = {};
  private readonly damageSlots: DamageNumberSlot[] = [];
  private readonly touchButtons = new Map<string, HTMLButtonElement[]>();
  private readonly abilityButtons = new Map<MoveSlot, HTMLButtonElement[]>();
  private readonly beltSlots: HTMLButtonElement[] = [];
  private radarCtx: CanvasRenderingContext2D | null = null;
  private radarTimer = 0;
  private menuState: MenuState | null = null;
  private mapOpen = false;
  private pauseOpen = false;
  private resultOpen = false;
  private lastBeltState: BeltWheelState | null = null;
  private bossIntroOpen = false;
  private beltAngleHandler: ((ev: PointerEvent) => void) | null = null;

  constructor(hudRoot: HTMLElement, uiRoot: HTMLElement, callbacks: HudCallbacks) {
    this.hudRoot = hudRoot;
    this.uiRoot = uiRoot;
    this.callbacks = callbacks;
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    this.isTouch = coarse || (navigator.maxTouchPoints ?? 0) > 0;
    this.buildHud();
    this.buildUiOverlays();
    this.bindTouchControls();
    this.bindBeltWheel();
    this.spawnDamagePool();
  }

  private q<T extends HTMLElement>(selector: string): T {
    const el = this.hudRoot.querySelector(selector) ?? this.uiRoot.querySelector(selector);
    if (!el) throw new Error(`HUD element missing: ${selector}`);
    return el as T;
  }

  private buildHud(): void {
    this.hudRoot.innerHTML = `
      <div class="hud">
        <div class="hud-vignette"></div>
        <div class="hud-cluster hero-cluster glass">
          <div class="hero-portrait" data-ref="hero-glyph">R</div>
          <div class="hero-info">
            <div class="hero-name-row">
              <span class="hero-name" data-ref="hero-name">Raj</span>
              <span class="hero-tag" data-ref="hero-tag">Mystic</span>
            </div>
            <div class="meter hp-meter"><div class="meter-fill hp-fill" data-ref="hp-fill"></div></div>
            <div class="meter energy-meter"><div class="meter-fill energy-fill" data-ref="energy-fill"></div></div>
            <div class="hero-substats">
              <span data-ref="hp-text">100 / 100</span>
              <span data-ref="energy-text">100%</span>
              <span data-ref="form-text"></span>
            </div>
          </div>
        </div>

        <div class="hud-cluster objective-cluster glass">
          <div class="mission-title" data-ref="mission-title">Mystic City</div>
          <div class="mission-sub" data-ref="mission-sub">Awaiting your command</div>
        </div>

        <div class="hud-cluster boss-cluster glass" data-ref="boss-cluster">
          <div class="boss-top-row">
            <span class="boss-name" data-ref="boss-name">Boss</span>
            <span class="boss-phase" data-ref="boss-phase">Phase 1 / 3</span>
          </div>
          <div class="meter boss-hp"><div class="meter-fill" data-ref="boss-hp-fill"></div></div>
          <div class="boss-weakness">
            <span>Telegraphed attacks — dodge the rings</span>
            <span>Weakness: <b data-ref="boss-weakness">—</b></span>
          </div>
        </div>

        <div class="hud-cluster radar-cluster glass">
          <canvas class="radar-canvas" width="264" height="264" data-ref="radar"></canvas>
          <div class="radar-meta" data-ref="radar-meta">Golden Temple Plaza</div>
          <div class="master-badge is-off" data-ref="master-badge">Master Control</div>
        </div>

        <div class="combo-cluster" data-ref="combo-cluster">
          <div class="combo-count" data-ref="combo-count">0</div>
          <div class="combo-label">Hit Combo</div>
          <div class="dps-readout" data-ref="dps-readout"></div>
        </div>

        <div class="ability-dock" data-ref="ability-dock">
          <button class="ability-btn" type="button" data-slot="attack1"><span class="ability-key">J / LMB</span><span class="ability-name" data-slot-name="attack1">Attack</span><span class="ability-cd" data-slot-cd="attack1"></span></button>
          <button class="ability-btn" type="button" data-slot="attack2"><span class="ability-key">K / RMB</span><span class="ability-name" data-slot-name="attack2">Heavy</span><span class="ability-cd" data-slot-cd="attack2"></span></button>
          <button class="ability-btn is-special" type="button" data-slot="special"><span class="ability-key">F</span><span class="ability-name" data-slot-name="special">Special</span><span class="ability-cd" data-slot-cd="special"></span></button>
          <button class="ability-btn is-ultimate" type="button" data-slot="ultimate"><span class="ability-key">R</span><span class="ability-name" data-slot-name="ultimate">Ultimate</span><span class="ability-cd" data-slot-cd="ultimate"></span></button>
        </div>

        <div class="hud-cluster controls-hint glass desktop-only" data-ref="controls-hint">
          <div class="hint-row"><span><b>WASD</b> Move</span><span><b>Shift</b> Sprint</span><span><b>Space</b> Jump ×2</span></div>
          <div class="hint-row"><span><b>E</b> Dash</span><span><b>G</b> Flight / Form / Traverse</span><span><b>Q / Tab</b> Mystical Belt</span></div>
          <div class="hint-row"><span><b>J / LMB</b> Attack</span><span><b>K / RMB</b> Heavy</span><span><b>F</b> Special · <b>R</b> Ultimate</span></div>
          <div class="hint-row"><span><b>V</b> Quick-Swap</span><span><b>M</b> Spawn &amp; World</span><span><b>T</b> Master Control · <b>P</b> Pause</span></div>
        </div>

        <div class="damage-layer" data-ref="damage-layer"></div>
        <div class="toast-stack" data-ref="toast-stack"></div>

        <div class="belt-overlay" data-ref="belt-overlay">
          <div class="time-dilation-badge">Time Dilation · 0.25×</div>
          <div class="belt-wheel" data-ref="belt-wheel">
            <div class="belt-center">
              <span class="belt-hero" data-ref="belt-hero">Raj</span>
              <span class="belt-hint" data-ref="belt-hint">Release Q / Tab to transform</span>
              <span class="belt-cost" data-ref="belt-cost">Cost 20 energy</span>
            </div>
            <button class="belt-master-btn" type="button" data-ref="belt-master-btn">Master Control</button>
          </div>
        </div>

        <div class="boss-intro" data-ref="boss-intro">
          <div class="letterbox letterbox-top"></div>
          <div class="letterbox letterbox-bottom"></div>
          <div class="intro-title-card">
            <div class="intro-kicker" data-ref="intro-kicker">Boss Encounter</div>
            <div class="intro-name" data-ref="intro-name"></div>
            <div class="intro-sub" data-ref="intro-sub"></div>
          </div>
          <button class="intro-skip" type="button" data-ref="intro-skip">Skip ▸</button>
        </div>

        <div class="touch-layer" data-ref="touch-layer">
          <div class="joystick-zone" data-ref="joystick">
            <div class="joystick-knob" data-ref="joystick-knob"></div>
          </div>
          <div class="touch-actions">
            <button class="touch-btn touch-primary" type="button" data-touch="attack1" data-slot="attack1"><span>Strike</span><span class="touch-key">J</span></button>
            <button class="touch-btn" type="button" data-touch="jump"><span>Jump</span><span class="touch-key">SPACE</span></button>
            <button class="touch-btn" type="button" data-touch="attack2" data-slot="attack2"><span>Heavy</span><span class="touch-key">K</span></button>
            <button class="touch-btn touch-belt" type="button" data-touch="belt"><span>Belt</span><span class="touch-key">Q</span></button>
            <button class="touch-btn" type="button" data-touch="special" data-slot="special"><span>Special</span><span class="touch-key">F</span></button>
            <button class="touch-btn" type="button" data-touch="ultimate" data-slot="ultimate"><span>Ultimate</span><span class="touch-key">R</span></button>
            <button class="touch-btn" type="button" data-touch="dash"><span>Dash</span><span class="touch-key">E</span></button>
            <button class="touch-btn" type="button" data-touch="traversal"><span>Flight / Form</span><span class="touch-key">G</span></button>
            <button class="touch-btn" type="button" data-touch="sprint"><span>Sprint</span><span class="touch-key">⇧</span></button>
            <button class="touch-btn" type="button" data-touch="pause"><span>Menu</span><span class="touch-key">☰</span></button>
          </div>
        </div>
      </div>
    `;
    this.refs.heroGlyph = this.q('[data-ref="hero-glyph"]');
    this.refs.heroName = this.q('[data-ref="hero-name"]');
    this.refs.heroTag = this.q('[data-ref="hero-tag"]');
    this.refs.hpFill = this.q('[data-ref="hp-fill"]');
    this.refs.energyFill = this.q('[data-ref="energy-fill"]');
    this.refs.hpText = this.q('[data-ref="hp-text"]');
    this.refs.energyText = this.q('[data-ref="energy-text"]');
    this.refs.formText = this.q('[data-ref="form-text"]');
    this.refs.missionTitle = this.q('[data-ref="mission-title"]');
    this.refs.missionSub = this.q('[data-ref="mission-sub"]');
    this.refs.bossCluster = this.q('[data-ref="boss-cluster"]');
    this.refs.bossName = this.q('[data-ref="boss-name"]');
    this.refs.bossPhase = this.q('[data-ref="boss-phase"]');
    this.refs.bossHpFill = this.q('[data-ref="boss-hp-fill"]');
    this.refs.bossWeakness = this.q('[data-ref="boss-weakness"]');
    this.refs.radar = this.q('[data-ref="radar"]');
    this.refs.masterBadge = this.q('[data-ref="master-badge"]');
    this.refs.radarMeta = this.q('[data-ref="radar-meta"]');
    this.refs.comboCluster = this.q('[data-ref="combo-cluster"]');
    this.refs.comboCount = this.q('[data-ref="combo-count"]');
    this.refs.dpsReadout = this.q('[data-ref="dps-readout"]');
    this.refs.abilityDock = this.q('[data-ref="ability-dock"]');
    this.refs.damageLayer = this.q('[data-ref="damage-layer"]');
    this.refs.toastStack = this.q('[data-ref="toast-stack"]');
    this.refs.beltOverlay = this.q('[data-ref="belt-overlay"]');
    this.refs.beltWheel = this.q('[data-ref="belt-wheel"]');
    this.refs.beltHero = this.q('[data-ref="belt-hero"]');
    this.refs.beltHint = this.q('[data-ref="belt-hint"]');
    this.refs.beltCost = this.q('[data-ref="belt-cost"]');
    this.refs.beltMasterBtn = this.q('[data-ref="belt-master-btn"]');
    this.refs.bossIntro = this.q('[data-ref="boss-intro"]');
    this.refs.introKicker = this.q('[data-ref="intro-kicker"]');
    this.refs.introName = this.q('[data-ref="intro-name"]');
    this.refs.introSub = this.q('[data-ref="intro-sub"]');
    this.refs.introSkip = this.q('[data-ref="intro-skip"]');
    this.refs.touchLayer = this.q('[data-ref="touch-layer"]');
    this.refs.joystick = this.q('[data-ref="joystick"]');
    this.refs.joystickKnob = this.q('[data-ref="joystick-knob"]');
    this.refs.introSkip.style.pointerEvents = 'auto';

    const canvas = this.refs.radar as HTMLCanvasElement;
    this.radarCtx = canvas.getContext('2d');

    if (this.isTouch) this.refs.touchLayer.classList.add('is-active');

    for (const btn of Array.from(this.hudRoot.querySelectorAll('.ability-btn'))) {
      const slot = (btn as HTMLElement).dataset.slot as MoveSlot;
      btn.addEventListener('click', () => this.callbacks.onAbility(slot));
      this.registerAbilityButton(slot, btn as HTMLButtonElement);
    }
    for (const slot of ['attack1', 'attack2', 'special', 'ultimate'] as MoveSlot[]) {
      const nameEl = this.hudRoot.querySelector(`[data-slot-name="${slot}"]`);
      if (nameEl) this.refs[`slotName_${slot}`] = nameEl as HTMLElement;
      const cdEl = this.hudRoot.querySelector(`[data-slot-cd="${slot}"]`);
      if (cdEl) this.refs[`slotCd_${slot}`] = cdEl as HTMLElement;
    }
    this.refs.introSkip.addEventListener('click', () => this.callbacks.onSkipIntro());
  }

  private registerAbilityButton(slot: MoveSlot, btn: HTMLButtonElement): void {
    const list = this.abilityButtons.get(slot) ?? [];
    list.push(btn);
    this.abilityButtons.set(slot, list);
  }

  private buildUiOverlays(): void {
    this.uiRoot.innerHTML = `
      <div class="overlay" data-overlay="menu">
        <div class="menu-panel glass">
          <h1 class="menu-title">MY NAME IS RAJ</h1>
          <p class="menu-sub">Mystic City awaits · choose your path and your hero</p>
          <div class="mode-grid">
            <button class="mode-card" type="button" data-mode="adventure">
              <h3>Adventure</h3>
              <p>Four boss missions. Defeat Asudhama, Kaalicharan, Vizukama and Zohak to unlock Master Control.</p>
            </button>
            <button class="mode-card" type="button" data-mode="sandbox">
              <h3>Sandbox</h3>
              <p>Free roam the Golden Temple Plaza. Master Control, M Spawn &amp; World menu, breakable pillars.</p>
            </button>
            <button class="mode-card" type="button" data-mode="training">
              <h3>Training</h3>
              <p>Respawning dummy, combo counter, live DPS meter and rapid-fire ultimates.</p>
            </button>
          </div>
          <div class="menu-section-label" data-menu-label="heroes">Choose your hero</div>
          <div class="hero-grid" data-menu="hero-grid"></div>
          <div data-menu="mission-section">
            <div class="menu-section-label">Boss missions</div>
            <div class="mission-grid" data-menu="mission-grid"></div>
          </div>
          <div class="menu-actions">
            <button class="btn btn-primary" type="button" data-menu-action="start">Enter the City</button>
            <button class="btn btn-ghost" type="button" data-menu-action="mute">Sound: On</button>
          </div>
          <div class="menu-footer-hints">
            <span><b>WASD</b> move</span><span><b>Shift</b> sprint</span><span><b>Space</b> jump</span><span><b>Q / Tab</b> belt wheel</span><span><b>V</b> quick-swap</span><span><b>P</b> pause</span>
          </div>
        </div>
      </div>

      <div class="overlay" data-overlay="pause">
        <div class="menu-panel glass" style="width:min(520px,92vw)">
          <div class="result-kicker">Paused</div>
          <h2 class="menu-title" data-pause="title">MYSTIC CITY</h2>
          <p class="menu-sub" data-pause="sub">Take a breath</p>
          <div class="pause-stats" data-pause="stats"></div>
          <div class="menu-actions">
            <button class="btn btn-primary" type="button" data-pause-action="resume">Resume</button>
            <button class="btn" type="button" data-pause-action="restart">Restart</button>
            <button class="btn" type="button" data-pause-action="master">Master Control</button>
            <button class="btn" type="button" data-pause-action="mute">Sound: On</button>
            <button class="btn btn-ghost" type="button" data-pause-action="menu">Main Menu</button>
          </div>
        </div>
      </div>

      <div class="overlay" data-overlay="spawn">
        <div class="menu-panel glass" style="width:min(620px,94vw)">
          <div class="result-kicker">Sandbox</div>
          <h2 class="menu-title">SPAWN &amp; WORLD</h2>
          <p class="menu-sub">Press M to open or close this menu</p>
          <div class="spawn-section">
            <div class="spawn-section-title">Spawn</div>
            <div class="spawn-btn-row">
              <button class="btn btn-small" type="button" data-spawn="scout">Demon Scout</button>
              <button class="btn btn-small" type="button" data-spawn="squad">Scout Squad ×3</button>
              <button class="btn btn-small" type="button" data-spawn="dummy">Training Dummy</button>
              <button class="btn btn-small" type="button" data-spawn="asudhama">Asudhama</button>
              <button class="btn btn-small" type="button" data-spawn="kaalicharan">Kaalicharan</button>
              <button class="btn btn-small" type="button" data-spawn="vizukama">Vizukama</button>
              <button class="btn btn-small" type="button" data-spawn="zohak">Zohak</button>
            </div>
          </div>
          <div class="spawn-section">
            <div class="spawn-section-title">World</div>
            <div class="spawn-btn-row">
              <button class="btn btn-small" type="button" data-world="sunset">Lighting: Sunset</button>
              <button class="btn btn-small" type="button" data-world="day">Lighting: Day</button>
              <button class="btn btn-small" type="button" data-world="night">Lighting: Night</button>
              <button class="btn btn-small" type="button" data-world="master">Toggle Master Control</button>
              <button class="btn btn-small" type="button" data-world="pillars">Respawn Pillars</button>
              <button class="btn btn-small" type="button" data-world="clear">Clear Enemies</button>
            </div>
          </div>
          <div class="menu-actions">
            <button class="btn btn-primary" type="button" data-world="close">Resume Roaming</button>
          </div>
        </div>
      </div>

      <div class="overlay" data-overlay="result">
        <div class="menu-panel glass" style="width:min(560px,92vw)">
          <div class="result-kicker" data-result="kicker">Mission Complete</div>
          <h2 class="menu-title" data-result="title">Victory</h2>
          <p class="menu-sub" data-result="sub">The seal is broken</p>
          <div class="result-reward" data-result="reward"></div>
          <div class="menu-actions" data-result="actions"></div>
        </div>
      </div>
    `;

    this.uiRoot.querySelectorAll('.mode-card').forEach((el) => {
      el.addEventListener('click', () => {
        const mode = (el as HTMLElement).dataset.mode as GameMode;
        if (!this.menuState) return;
        this.menuState.mode = mode;
        this.refreshMenu();
      });
    });
    const start = this.uiRoot.querySelector('[data-menu-action="start"]');
    start?.addEventListener('click', () => {
      if (!this.menuState) return;
      this.callbacks.onStartMode(this.menuState.mode, this.menuState.heroId, this.menuState.missionIndex);
      this.hideMenu();
    });
    this.uiRoot.querySelector('[data-menu-action="mute"]')?.addEventListener('click', () => this.callbacks.onMuteToggle());
    this.uiRoot.querySelectorAll('[data-pause-action]').forEach((el) => {
      el.addEventListener('click', () => {
        const action = (el as HTMLElement).dataset.pauseAction;
        if (action === 'resume') this.callbacks.onResume();
        else if (action === 'restart') this.callbacks.onRestart();
        else if (action === 'master') this.callbacks.onToggleMasterControl();
        else if (action === 'mute') this.callbacks.onMuteToggle();
        else if (action === 'menu') this.callbacks.onReturnToMenu();
      });
    });
    this.uiRoot.querySelectorAll('[data-spawn]').forEach((el) => {
      el.addEventListener('click', () => this.callbacks.onSpawn((el as HTMLElement).dataset.spawn ?? 'scout'));
    });
    this.uiRoot.querySelectorAll('[data-world]').forEach((el) => {
      el.addEventListener('click', () => {
        const world = (el as HTMLElement).dataset.world;
        if (world === 'sunset' || world === 'day' || world === 'night') this.callbacks.onSetLighting(world);
        else if (world === 'master') this.callbacks.onToggleMasterControl();
        else if (world === 'pillars') this.callbacks.onRespawnPillars();
        else if (world === 'clear') this.callbacks.onClearEnemies();
        else if (world === 'close') this.callbacks.onCloseSpawnMenu();
      });
    });
  }

  private bindTouchControls(): void {
    const joystick = this.refs.joystick;
    const knob = this.refs.joystickKnob;
    let activeId: number | null = null;
    let centerX = 0;
    let centerY = 0;
    let radius = 44;
    const update = (ev: PointerEvent): void => {
      const dx = ev.clientX - centerX;
      const dy = ev.clientY - centerY;
      const len = Math.hypot(dx, dy);
      const clamped = Math.min(len, radius);
      const nx = len > 0.001 ? (dx / len) * (clamped / radius) : 0;
      const ny = len > 0.001 ? (dy / len) * (clamped / radius) : 0;
      knob.style.transform = `translate(${nx * radius}px, ${ny * radius}px)`;
      this.callbacks.onJoystick(nx, -ny);
    };
    joystick.addEventListener('pointerdown', (ev) => {
      activeId = ev.pointerId;
      joystick.setPointerCapture(ev.pointerId);
      const rect = joystick.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
      radius = rect.width * 0.34;
      update(ev);
      ev.stopPropagation();
    });
    joystick.addEventListener('pointermove', (ev) => {
      if (activeId !== ev.pointerId) return;
      update(ev);
      ev.stopPropagation();
    });
    const endJoy = (ev: PointerEvent): void => {
      if (activeId !== ev.pointerId) return;
      activeId = null;
      knob.style.transform = 'translate(0px, 0px)';
      this.callbacks.onJoystick(0, 0);
    };
    joystick.addEventListener('pointerup', endJoy);
    joystick.addEventListener('pointercancel', endJoy);

    for (const btn of Array.from(this.hudRoot.querySelectorAll('.touch-btn'))) {
      const el = btn as HTMLButtonElement;
      const action = el.dataset.touch as string;
      const down = (ev: PointerEvent): void => {
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.add('is-held');
        if (action === 'attack1' || action === 'attack2' || action === 'special' || action === 'ultimate') {
          this.callbacks.onAbility(action);
        } else if (action === 'sprint') {
          this.callbacks.onVirtual('sprint', true);
        } else {
          this.callbacks.onVirtual(action as GameAction, true);
        }
        try {
          el.setPointerCapture(ev.pointerId);
        } catch (err) {
          console.warn('[Hud] pointer capture unavailable', err);
        }
      };
      const up = (ev: PointerEvent): void => {
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.remove('is-held');
        if (action === 'sprint') this.callbacks.onVirtual('sprint', false);
        else if (action !== 'attack1' && action !== 'attack2' && action !== 'special' && action !== 'ultimate') {
          this.callbacks.onVirtual(action as GameAction, false);
        }
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      const list = this.touchButtons.get(action) ?? [];
      list.push(el);
      this.touchButtons.set(action, list);
      if (action === 'attack1' || action === 'attack2' || action === 'special' || action === 'ultimate') {
        this.registerAbilityButton(action as MoveSlot, el);
      }
    }
  }

  private bindBeltWheel(): void {
    const overlay = this.refs.beltOverlay;
    overlay.addEventListener('pointerdown', (ev) => {
      if (ev.target === overlay) this.callbacks.onBeltCancel();
    });
    this.refs.beltMasterBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onBeltMasterToggle();
    });
    for (let i = 0; i < HERO_ORDER.length; i++) {
      const id = HERO_ORDER[i];
      const angle = -Math.PI / 2 + (i / HERO_ORDER.length) * Math.PI * 2;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'belt-slot';
      btn.dataset.beltIndex = String(i);
      btn.style.left = `${50 + Math.cos(angle) * 37}%`;
      btn.style.top = `${50 + Math.sin(angle) * 37}%`;
      btn.innerHTML = `<span class="slot-glyph">${slotGlyph(id)}</span><span class="slot-name">${ASSETS[id].name}</span>`;
      btn.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        this.callbacks.onBeltSelect(i);
        this.callbacks.onBeltConfirm();
      });
      this.refs.beltWheel.appendChild(btn);
      this.beltSlots.push(btn);
    }
    const wheel = this.refs.beltWheel;
    this.beltAngleHandler = (ev: PointerEvent) => {
      if (!this.lastBeltState?.open) return;
      const rect = wheel.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = ev.clientX - cx;
      const dy = ev.clientY - cy;
      if (Math.hypot(dx, dy) < rect.width * 0.16) return;
      this.callbacks.onBeltPointer(Math.atan2(dy, dx));
    };
    wheel.addEventListener('pointermove', this.beltAngleHandler);
  }

  private spawnDamagePool(): void {
    for (let i = 0; i < MAX_DAMAGE_NUMBERS; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-number';
      el.style.opacity = '0';
      this.refs.damageLayer.appendChild(el);
      this.damageSlots.push({ el, active: false, x: 0, y: 0, z: 0, life: 0, maxLife: 1, drift: 0 });
    }
  }

  setHudVisible(visible: boolean): void {
    this.hudRoot.style.opacity = visible ? '1' : '0';
  }

  updateHero(state: {
    heroId: HeroId;
    hp: number;
    maxHp: number;
    energy: number;
    maxEnergy: number;
    masterControl: boolean;
    masterControlUnlocked: boolean;
    flying: boolean;
    formScale: number;
    inWater: boolean;
  }): void {
    const entry = ASSETS[state.heroId];
    this.refs.heroGlyph.textContent = slotGlyph(state.heroId);
    this.refs.heroName.textContent = entry.name;
    this.refs.heroTag.textContent = elementLabel(entry.element);
    this.refs.hpFill.style.width = `${Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100))}%`;
    this.refs.energyFill.style.width = `${Math.max(0, Math.min(100, (state.energy / state.maxEnergy) * 100))}%`;
    this.refs.hpText.textContent = `${Math.ceil(state.hp)} / ${state.maxHp}`;
    this.refs.energyText.textContent = `${Math.round(state.energy)}%`;
    let form = '';
    if (state.flying) form = 'Flight';
    else if (state.formScale > 1.2) form = 'Giant';
    else if (state.formScale < 0.8) form = 'Mini';
    else if (state.inWater) form = 'Water';
    this.refs.formText.textContent = form;
    this.refs.masterBadge.textContent = state.masterControlUnlocked
      ? state.masterControl
        ? 'Master Control ON'
        : 'Master Control ready'
      : 'Master Control locked';
    this.refs.masterBadge.classList.toggle('is-off', !state.masterControl);
  }

  setObjective(title: string, sub: string): void {
    this.refs.missionTitle.textContent = title;
    this.refs.missionSub.textContent = sub;
  }

  setBoss(info: BossBarInfo | null): void {
    if (!info) {
      this.refs.bossCluster.classList.remove('is-visible');
      return;
    }
    this.refs.bossCluster.classList.add('is-visible');
    this.refs.bossName.textContent = info.name;
    this.refs.bossPhase.textContent = `Phase ${info.phase} / 3`;
    this.refs.bossHpFill.style.width = `${Math.max(0, Math.min(100, (info.hp / info.maxHp) * 100))}%`;
    this.refs.bossWeakness.textContent = elementLabel(info.weakness);
  }

  updateCooldowns(infos: CooldownInfo[], heroId: HeroId, energy: number): void {
    void heroId;
    for (const info of infos) {
      const nameEl = this.refs[`slotName_${info.slot}`];
      if (nameEl) nameEl.textContent = info.name;
      const cdEl = this.refs[`slotCd_${info.slot}`];
      if (cdEl) cdEl.textContent = info.cooldown > 0 ? info.cooldown.toFixed(1) : '';
      const buttons = this.abilityButtons.get(info.slot) ?? [];
      const cooling = info.cooldown > 0;
      const locked = energy < info.cost && info.cost > 0;
      for (const btn of buttons) {
        btn.classList.toggle('is-cooling', cooling);
        btn.classList.toggle('is-locked', locked);
      }
    }
  }

  updateBelt(state: BeltWheelState): void {
    const wasOpen = this.lastBeltState?.open ?? false;
    this.lastBeltState = state;
    const overlay = this.refs.beltOverlay;
    overlay.classList.toggle('is-open', state.open);
    if (state.open && !wasOpen) {
      overlay.style.pointerEvents = 'auto';
    }
    if (!state.open) return;
    const selectedId = HERO_ORDER[state.selectedIndex];
    this.refs.beltHero.textContent = ASSETS[selectedId].name;
    this.refs.beltCost.textContent = state.masterControl
      ? 'Master Control · Free'
      : `${state.swapCost} energy · ${Math.round(state.energy)} available`;
    this.refs.beltHint.textContent = state.unlocked.includes(selectedId)
      ? 'Click or release Q / Tab to transform'
      : 'Locked — win boss missions in Adventure';
    for (let i = 0; i < this.beltSlots.length; i++) {
      const slot = this.beltSlots[i];
      slot.classList.toggle('is-selected', i === state.selectedIndex);
      slot.classList.toggle('is-current', HERO_ORDER[i] === state.currentHero);
      slot.classList.toggle('is-locked', !state.unlocked.includes(HERO_ORDER[i]));
    }
    const masterBtn = this.refs.beltMasterBtn;
    masterBtn.classList.toggle('is-on', state.masterControl);
    masterBtn.textContent = state.masterControlUnlocked
      ? state.masterControl
        ? 'Master Control: ON (T)'
        : 'Enable Master Control (T)'
      : 'Master Control locked';
  }

  setCombo(count: number, visible: boolean, dps?: number): void {
    this.refs.comboCluster.classList.toggle('is-visible', visible && count > 0);
    if (count > 0) this.refs.comboCount.textContent = String(count);
    if (typeof dps === 'number') this.refs.dpsReadout.textContent = `DPS ${dps.toFixed(0)}`;
  }

  spawnDamageNumber(worldPos: Vector3, amount: number, crit: boolean, isPlayer: boolean, weakness: boolean): void {
    let slot: DamageNumberSlot | null = null;
    for (const candidate of this.damageSlots) {
      if (!candidate.active) {
        slot = candidate;
        break;
      }
    }
    if (!slot) slot = this.damageSlots[0];
    slot.active = true;
    slot.x = worldPos.x;
    slot.y = worldPos.y;
    slot.z = worldPos.z;
    slot.maxLife = isPlayer ? 0.9 : crit || weakness ? 0.95 : 0.75;
    slot.life = slot.maxLife;
    slot.drift = ((slot.x * 37 + slot.z * 59) % 1) * 24 - 12;
    slot.el.textContent = `${isPlayer ? '-' : ''}${Math.max(1, Math.round(amount))}${weakness ? '!' : ''}`;
    slot.el.className = `dmg-number${crit ? ' is-crit' : ''}${isPlayer ? ' is-player' : ''}`;
    slot.el.style.opacity = '1';
  }

  updateDamageNumbers(camera: PerspectiveCamera, dt: number): void {
    const width = this.hudRoot.clientWidth || window.innerWidth;
    const height = this.hudRoot.clientHeight || window.innerHeight;
    for (const slot of this.damageSlots) {
      if (!slot.active) continue;
      slot.life -= dt;
      if (slot.life <= 0) {
        slot.active = false;
        slot.el.style.opacity = '0';
        continue;
      }
      const t = 1 - slot.life / slot.maxLife;
      _proj.set(slot.x, slot.y + 0.5 + t * 1.4, slot.z);
      _proj.project(camera);
      if (_proj.z > 1 || _proj.z < -1) {
        slot.el.style.opacity = '0';
        continue;
      }
      const sx = (_proj.x * 0.5 + 0.5) * width + slot.drift * t;
      const sy = (-_proj.y * 0.5 + 0.5) * height;
      slot.el.style.transform = `translate(-50%, -50%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${(1 + (1 - t) * 0.2).toFixed(2)})`;
      slot.el.style.left = '0px';
      slot.el.style.top = '0px';
      slot.el.style.opacity = String(Math.min(1, slot.life / (slot.maxLife * 0.4)));
    }
  }

  toast(message: string, warn = false): void {
    const el = document.createElement('div');
    el.className = `toast${warn ? ' is-warn' : ''}`;
    el.textContent = message;
    this.refs.toastStack.appendChild(el);
    while (this.refs.toastStack.children.length > 4) {
      this.refs.toastStack.removeChild(this.refs.toastStack.children[0]);
    }
    window.setTimeout(() => {
      if (el.parentElement) el.parentElement.removeChild(el);
    }, 2400);
  }

  showBossIntro(name: string, title: string, subtitle: string): void {
    this.bossIntroOpen = true;
    this.refs.introKicker.textContent = title;
    this.refs.introName.textContent = name;
    this.refs.introSub.textContent = subtitle;
    this.refs.bossIntro.classList.add('is-visible');
  }

  hideBossIntro(): void {
    this.bossIntroOpen = false;
    this.refs.bossIntro.classList.remove('is-visible');
  }

  get isBossIntroVisible(): boolean {
    return this.bossIntroOpen;
  }

  updateRadar(
    dt: number,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    enemies: { x: number; z: number; alive: boolean }[],
    boss: { x: number; z: number; alive: boolean } | null,
    pillars: { x: number; z: number; broken: boolean }[],
    footprints: { x: number; z: number; hx: number; hz: number; kind: string }[],
  ): void {
    this.radarTimer += dt;
    if (this.radarTimer < 0.066) return;
    this.radarTimer = 0;
    const ctx = this.radarCtx;
    if (!ctx) return;
    const size = 264;
    const half = size / 2;
    const scale = (half - 10) / RADAR_WORLD_RADIUS;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();
    const bg = ctx.createRadialGradient(half, half, 10, half, half, half);
    bg.addColorStop(0, 'rgba(44, 30, 66, 0.85)');
    bg.addColorStop(1, 'rgba(8, 6, 16, 0.95)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(244, 196, 105, 0.3)';
    ctx.lineWidth = 2;
    for (let rr = 8; rr <= RADAR_WORLD_RADIUS; rr += 8) {
      ctx.beginPath();
      ctx.arc(half, half, rr * scale, 0, Math.PI * 2);
      ctx.strokeStyle = rr === RADAR_WORLD_RADIUS ? 'rgba(244, 196, 105, 0.7)' : 'rgba(244, 196, 105, 0.16)';
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(95, 216, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, size);
    ctx.moveTo(0, half);
    ctx.lineTo(size, half);
    ctx.stroke();
    // Water pool & footprints
    ctx.fillStyle = 'rgba(53, 183, 255, 0.5)';
    ctx.beginPath();
    ctx.arc(half + (-17.4) * scale, half + 4.2 * scale, 2.9 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(160, 110, 70, 0.36)';
    for (const fp of footprints) {
      if (fp.kind !== 'roof') continue;
      const fx = half + fp.x * scale;
      const fy = half + fp.z * scale;
      ctx.fillRect(fx - Math.max(3, fp.hx * scale), fy - Math.max(3, fp.hz * scale), Math.max(6, fp.hx * 2 * scale), Math.max(6, fp.hz * 2 * scale));
    }
    // Pillars
    for (const p of pillars) {
      ctx.fillStyle = p.broken ? 'rgba(140, 130, 150, 0.45)' : 'rgba(244, 196, 105, 0.85)';
      ctx.beginPath();
      ctx.arc(half + p.x * scale, half + p.z * scale, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Enemies
    for (const e of enemies) {
      if (!e.alive) continue;
      ctx.fillStyle = '#ff5a6e';
      ctx.beginPath();
      ctx.arc(half + e.x * scale, half + e.z * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (boss && boss.alive) {
      ctx.fillStyle = '#ff5a8a';
      ctx.beginPath();
      ctx.arc(half + boss.x * scale, half + boss.z * scale, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 140, 180, 0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Player arrow (north = -Z at top)
    const px = half + playerX * scale;
    const py = half + playerZ * scale;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // North marker
    ctx.fillStyle = 'rgba(247, 236, 216, 0.75)';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 26);
    ctx.restore();
  }

  showMenu(state: MenuState): void {
    this.menuState = { ...state, missions: state.missions.map((m) => ({ ...m })) };
    this.refreshMenu();
    this.setOverlay('menu', true);
    this.setOverlay('pause', false);
    this.setOverlay('result', false);
    this.pauseOpen = false;
    this.resultOpen = false;
  }

  hideMenu(): void {
    this.setOverlay('menu', false);
  }

  private refreshMenu(): void {
    const state = this.menuState;
    if (!state) return;
    for (const card of Array.from(this.uiRoot.querySelectorAll('.mode-card'))) {
      (card as HTMLElement).classList.toggle('is-active', (card as HTMLElement).dataset.mode === state.mode);
    }
    const heroLabel = this.uiRoot.querySelector('[data-menu-label="heroes"]');
    if (heroLabel) heroLabel.textContent = state.mode === 'adventure' ? 'Heroes (Adventure starts as Raj; unlock more in the Belt)' : 'Choose your hero';
    const heroGrid = this.uiRoot.querySelector('[data-menu="hero-grid"]');
    if (heroGrid) {
      heroGrid.innerHTML = '';
      for (const id of HERO_ORDER) {
        const unlocked = state.mode !== 'adventure' || state.unlockedHeroes.includes(id);
        const entry = ASSETS[id];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `hero-card${id === state.heroId ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}`;
        btn.dataset.hero = id;
        btn.innerHTML = `<span class="card-glyph">${slotGlyph(id)}</span><span class="card-name">${entry.name}</span><span class="card-meta">${elementLabel(entry.element)}${entry.weakness !== 'none' ? ` · weak ${elementLabel(entry.weakness)}` : ''}</span>`;
        btn.addEventListener('click', () => {
          if (!this.menuState) return;
          if (this.menuState.mode === 'adventure' && !this.menuState.unlockedHeroes.includes(id)) return;
          this.menuState.heroId = id;
          this.refreshMenu();
        });
        heroGrid.appendChild(btn);
      }
    }
    const missionSection = this.uiRoot.querySelector('[data-menu="mission-section"]') as HTMLElement | null;
    if (missionSection) missionSection.style.display = state.mode === 'adventure' ? 'block' : 'none';
    const missionGrid = this.uiRoot.querySelector('[data-menu="mission-grid"]');
    if (missionGrid) {
      missionGrid.innerHTML = '';
      for (const mission of state.missions) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mission-card${mission.cleared ? ' is-cleared' : ''}${mission.unlocked ? '' : ' is-locked'}${mission.index === state.missionIndex ? ' is-active' : ''}`;
        btn.dataset.mission = String(mission.index);
        btn.innerHTML = `<b>${mission.cleared ? '✓ ' : ''}${mission.name}</b><span>${mission.title} · ${mission.unlocked ? (mission.cleared ? 'Cleared' : 'Available') : 'Locked'}</span>`;
        btn.addEventListener('click', () => {
          if (!this.menuState) return;
          if (!this.menuState.missions[mission.index]?.unlocked) return;
          this.menuState.missionIndex = mission.index;
          this.refreshMenu();
        });
        missionGrid.appendChild(btn);
      }
    }
    const muteBtn = this.uiRoot.querySelector('[data-menu-action="mute"]');
    if (muteBtn) muteBtn.textContent = state.muted ? 'Sound: Off' : 'Sound: On';
    const startBtn = this.uiRoot.querySelector('[data-menu-action="start"]');
    if (startBtn) {
      const mission = state.missions.find((m) => m.index === state.missionIndex);
      startBtn.textContent = state.mode === 'adventure' ? `Start ${mission ? mission.name : 'Mission'}` : state.mode === 'sandbox' ? 'Enter Sandbox' : 'Enter Training';
    }
  }

  showPause(open: boolean, info?: { title: string; sub: string; stats: { label: string; value: string }[]; masterControlUnlocked: boolean; masterControl: boolean; muted: boolean }): void {
    this.pauseOpen = open;
    this.setOverlay('pause', open);
    if (!open || !info) return;
    const titleEl = this.uiRoot.querySelector('[data-pause="title"]');
    if (titleEl) titleEl.textContent = info.title;
    const subEl = this.uiRoot.querySelector('[data-pause="sub"]');
    if (subEl) subEl.textContent = info.sub;
    const statsEl = this.uiRoot.querySelector('[data-pause="stats"]');
    if (statsEl) {
      statsEl.innerHTML = info.stats.map((s) => `<div><span>${s.label}</span><b>${s.value}</b></div>`).join('');
    }
    const masterBtn = this.uiRoot.querySelector('[data-pause-action="master"]');
    if (masterBtn) {
      masterBtn.textContent = info.masterControlUnlocked
        ? info.masterControl
          ? 'Master Control: ON'
          : 'Enable Master Control'
        : 'Master Control Locked';
    }
    const muteBtn = this.uiRoot.querySelector('[data-pause-action="mute"]');
    if (muteBtn) muteBtn.textContent = info.muted ? 'Sound: Off' : 'Sound: On';
  }

  showSpawnMenu(open: boolean): void {
    this.mapOpen = open;
    this.setOverlay('spawn', open);
  }

  showResult(kind: 'victory' | 'defeat', title: string, sub: string, reward: string, buttons: { label: string; action: 'next' | 'retry' | 'menu'; primary?: boolean }[]): void {
    this.resultOpen = true;
    const overlay = this.uiRoot.querySelector('[data-overlay="result"]');
    if (!overlay) return;
    const kicker = overlay.querySelector('[data-result="kicker"]');
    if (kicker) kicker.textContent = kind === 'victory' ? 'Mission Complete' : 'Defeated';
    const titleEl = overlay.querySelector('[data-result="title"]');
    if (titleEl) titleEl.textContent = title;
    const subEl = overlay.querySelector('[data-result="sub"]');
    if (subEl) subEl.textContent = sub;
    const rewardEl = overlay.querySelector('[data-result="reward"]');
    if (rewardEl) rewardEl.textContent = reward;
    const actions = overlay.querySelector('[data-result="actions"]');
    if (actions) {
      actions.innerHTML = '';
      for (const b of buttons) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn${b.primary ? ' btn-primary' : ''}`;
        btn.textContent = b.label;
        btn.addEventListener('click', () => {
          this.hideResult();
          if (b.action === 'next') this.callbacks.onNextMission();
          else if (b.action === 'retry') this.callbacks.onRetry();
          else this.callbacks.onReturnToMenu();
        });
        actions.appendChild(btn);
      }
    }
    this.setOverlay('result', true);
  }

  hideResult(): void {
    this.resultOpen = false;
    this.setOverlay('result', false);
  }

  get isAnyOverlayOpen(): boolean {
    return this.pauseOpen || this.resultOpen || this.mapOpen || this.menuState !== null;
  }

  setOverlay(name: string, open: boolean): void {
    const el = this.uiRoot.querySelector(`[data-overlay="${name}"]`);
    if (el) el.classList.toggle('is-open', open);
    if (name === 'menu' && !open) this.menuState = null;
    if (name === 'result' && !open) this.resultOpen = false;
    if (name === 'pause' && !open) this.pauseOpen = false;
    if (name === 'spawn' && !open) this.mapOpen = false;
  }

  isOverlayOpen(name: string): boolean {
    if (name === 'menu') return this.menuState !== null;
    if (name === 'pause') return this.pauseOpen;
    if (name === 'result') return this.resultOpen;
    if (name === 'spawn') return this.mapOpen;
    return false;
  }
}
