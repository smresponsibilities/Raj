import { yantraDial } from './Yantra';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { ASSETS, BOSS_IDS, type BossId, type ElementId, type HeroId } from '../assets/manifest';
import { HERO_ORDER } from '../combat/Movesets';
import type { CooldownInfo } from '../combat/CombatSystem';
import type { MoveSlot } from '../combat/CombatTypes';
import type { BeltWheelState } from '../player/BeltSystem';
import type { LightingMode } from '../engine/RendererSetup';
import type { GameAction } from '../engine/InputController';
import type { ArenaTeamSetup, BattleSimState } from '../arena/BattleSim';
import type { GameSettings, GraphicsPreset, RendererMode, ResolutionScale } from '../state/SaveManager';
import type { WeatherMode } from '../world/WeatherRules';
import { QUESTS, QUEST_ORDER, type QuestId, type QuestMedal } from '../world/QuestRules';
import type { SideQuestSnapshot } from '../world/SideQuestManager';
import type { PhotoDirectorMode } from '../camera/PhotoDirector';
import type { RecorderState } from '../camera/ClipRecorder';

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
  onSetWeather(mode: WeatherMode): void;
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
  onStartBattle(teamA: ArenaTeamSetup, teamB: ArenaTeamSetup): void;
  onArenaAction(action: 'stop' | 'aspect' | 'hud' | 'snapshot'): void;
  onArenaExit(): void;
  onStartQuest(id: QuestId): void;
  onCancelQuest(): void;
  onOpenQuests(): void;
  onSettingsToggle(key: 'cinematicTransform' | 'canonTimer' | 'canonGlitch'): void;
  onGraphicsPreset(preset: GraphicsPreset): void;
  onRendererMode(mode: RendererMode): void;
  onResolutionScale(scale: ResolutionScale): void;
  onPhotoAction(action: 'freeze' | 'slowmo' | 'aspect' | 'hud' | 'snapshot' | 'reset' | 'exit' | 'record' | 'saveClip' | 'shareClip'): void;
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

const portrait = (id: HeroId): string =>
  `<img class="form-portrait" alt="" src="${import.meta.env.BASE_URL}assets/portraits/${id}.webp">`;
const elementLabel = (e: ElementId): string => (e === 'none' ? '—' : e.charAt(0).toUpperCase() + e.slice(1));

export class Hud {
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly isTouch: boolean;
  private readonly refs: Record<string, HTMLElement> = {};
  private readonly damageSlots: DamageNumberSlot[] = [];
  private readonly healthBars: HTMLDivElement[] = [];
  private readonly touchButtons = new Map<string, HTMLButtonElement[]>();
  private readonly abilityButtons = new Map<MoveSlot, HTMLButtonElement[]>();
  private readonly beltSlots: HTMLButtonElement[] = [];
  private radarCtx: CanvasRenderingContext2D | null = null;
  private radarTimer = 0;
  private menuState: MenuState | null = null;
  private mapOpen = false;
  private pauseOpen = false;
  private resultOpen = false;
  private settingsOpen = false;
  private questsOpen = false;
  private settingsState: GameSettings = {
    cinematicTransform: true,
    canonTimer: false,
    canonGlitch: false,
    graphicsPreset: 'high',
    rendererMode: 'auto',
    resolutionScale: 'native',
  };
  private lastBeltState: BeltWheelState | null = null;
  private bossIntroOpen = false;
  private beltAngleHandler: ((ev: PointerEvent) => void) | null = null;
  private missionBannerTimer = 0;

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
        <div class="hud-cluster hero-cluster glass" data-ref="player-hud">
          <div class="hero-portrait" data-ref="hero-glyph">R</div>
          <div class="hero-info">
            <div class="hero-name-row">
              <span class="hero-name" data-ref="hero-name">Raj</span>
              <span class="hero-tag" data-ref="hero-tag">Mystic</span>
              <span class="style-rank" data-ref="style-rank" data-rank="D">STYLE D</span>
            </div>
            <div class="meter hp-meter"><div class="hp-trail" data-ref="hp-trail"></div><div class="meter-fill hp-fill" data-ref="hp-fill"></div></div>
            <div class="meter energy-meter"><div class="meter-fill energy-fill" data-ref="energy-fill"></div></div>
            <div class="hero-substats">
              <span data-ref="hp-text">100 / 100</span>
              <span data-ref="energy-text">100%</span>
              <span data-ref="form-text"></span>
            </div>
            <div class="canon-timer" data-ref="canon-timer"><div class="canon-timer-fill" data-ref="canon-timer-fill"></div><span class="canon-timer-label" data-ref="canon-timer-label"></span></div>
          </div>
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

        <div class="right-rail" data-ref="right-rail">
          <button class="drawer-toggle" type="button" data-ref="drawer-toggle" aria-label="Utility menu" aria-expanded="false">≡</button>
          <div class="hud-cluster radar-cluster glass" data-ref="radar-cluster">
            <canvas class="radar-canvas" width="264" height="264" data-ref="radar"></canvas>
            <div class="radar-meta" data-ref="radar-meta">Golden Temple Plaza</div>
            <div class="master-badge is-off" data-ref="master-badge">Master Control</div>
          </div>
          <div class="utility-drawer glass" data-ref="utility-drawer">
            <button class="drawer-item" type="button" data-drawer="menu">Menu<span>Pause &amp; options</span></button>
            <button class="drawer-item" type="button" data-drawer="photo">Photo / Shorts<span>Director mode</span></button>
            <button class="drawer-item" type="button" data-drawer="quests">Quests<span>Side trials</span></button>
            <button class="drawer-item" type="button" data-drawer="settings">Settings<span>World &amp; belt</span></button>
          </div>
        </div>

        <div class="combo-cluster" data-ref="combo-cluster">
          <div class="combo-count" data-ref="combo-count">0</div>
          <div class="combo-label">Hit Combo</div>
          <div class="dps-readout" data-ref="dps-readout"></div>
        </div>

        <div class="ability-dock" data-ref="ability-dock">
          <button class="ability-btn" type="button" data-slot="attack1"><span class="ability-key">J / LMB</span><span class="ability-name" data-slot-name="attack1">Attack</span><span class="ability-cd" data-slot-cd="attack1"></span></button>
          <button class="ability-btn" type="button" data-slot="attack2"><span class="ability-key">K / RMB</span><span class="ability-name" data-slot-name="attack2">Heavy</span><span class="ability-cd" data-slot-cd="attack2"></span></button>
          <button class="ability-btn is-special" type="button" data-slot="special"><span class="ability-key">C</span><span class="ability-name" data-slot-name="special">Special</span><span class="ability-cd" data-slot-cd="special"></span></button>
          <button class="ability-btn is-ultimate" type="button" data-slot="ultimate"><span class="ability-key">R</span><span class="ability-name" data-slot-name="ultimate">Ultimate</span><span class="ability-cd" data-slot-cd="ultimate"></span></button>
        </div>

        <div class="quick-actions" data-ref="quick-actions">
          <button class="quick-btn" type="button" data-quick="lockOn"><span>Lock-On</span><kbd>F</kbd></button>
          <button class="quick-btn" type="button" data-quick="dodge"><span>Dodge</span><kbd>Ctrl</kbd></button>
          <button class="quick-btn" type="button" data-quick="guard"><span>Guard</span><kbd>X</kbd></button>
          <button class="quick-btn quick-ascend" type="button" data-quick="ascend" data-ref="ascend-btn"><span>Ascend</span><kbd>U</kbd></button>
          <button class="quick-btn" type="button" data-quick="photo" data-ref="photo-btn"><span>Photo</span><kbd>P</kbd></button>
          <button class="quick-btn" type="button" data-quick="quests"><span>Quests</span></button>
        </div>

        <div class="hud-cluster controls-hint glass desktop-only" data-ref="controls-hint">
          <div class="hint-row"><span><b>WASD</b> Move</span><span><b>Shift</b> Sprint</span><span><b>Space</b> Jump ×2</span></div>
          <div class="hint-row"><span><b>E</b> Dash</span><span><b>Ctrl</b> Dodge</span><span><b>X</b> Guard / Parry</span><span><b>F</b> Lock-On</span></div>
          <div class="hint-row"><span><b>J / LMB</b> Attack</span><span><b>K / RMB</b> Heavy</span><span><b>C</b> Special · <b>R</b> Ultimate · <b>U</b> Ascend</span></div>
          <div class="hint-row"><span><b>G</b> Flight / Form</span><span><b>Q / Tab</b> Belt · <b>V</b> Quick-Swap</span><span><b>M</b> World · <b>P</b> Photo · <b>Esc</b> Pause</span></div>
        </div>

        <div class="quest-tracker" data-ref="quest-tracker">
          <div class="quest-name" data-ref="quest-name"></div>
          <div class="quest-meta"><span data-ref="quest-progress"></span><span data-ref="quest-time"></span></div>
          <div class="meter quest-meter"><div class="meter-fill" data-ref="quest-fill"></div></div>
        </div>

        <div class="damage-layer" data-ref="damage-layer"></div>
        <div class="notification-band" data-ref="notification-band">
          <div class="mission-banner" data-ref="mission-banner">
            <span class="mission-title" data-ref="mission-title">Mystic City</span>
            <span class="mission-sub" data-ref="mission-sub">Awaiting your command</span>
          </div>
          <div class="toast-stack" data-ref="toast-stack"></div>
        </div>

        <div class="belt-overlay" data-ref="belt-overlay">
          <div class="time-dilation-badge">Time Dilation · 0.25×</div>
          <div class="belt-wheel" data-ref="belt-wheel">
            ${yantraDial()}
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
          <div class="touch-actions" data-ref="touch-actions">
            <button class="touch-btn touch-util touch-belt" type="button" data-touch="belt" aria-label="Mystical Belt"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3"/></svg></span><span class="touch-label">Belt</span></button>
            <button class="touch-btn touch-util" type="button" data-touch="lockOn" aria-label="Lock on"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.8"/><path d="M12 5V2M12 22v-3M5 12H2M22 12h-3"/></svg></span><span class="touch-label">Lock</span></button>
            <button class="touch-btn touch-util touch-ascend" type="button" data-touch="ascend" aria-label="Ascend"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14l6-6 6 6"/><path d="M6 19l6-6 6 6"/></svg></span><span class="touch-label">Ascend</span></button>
            <button class="touch-btn touch-primary" type="button" data-touch="attack1" data-slot="attack1" aria-label="Strike"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5"/><path d="M13 5h6v6"/><path d="M5 13l6 6"/></svg></span><span class="touch-label">Strike</span></button>
            <button class="touch-btn touch-arc" type="button" data-touch="attack2" data-slot="attack2" aria-label="Heavy"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19l8-8"/><path d="M11 4l9 9-3 3-9-9z"/></svg></span><span class="touch-label">Heavy</span></button>
            <button class="touch-btn touch-arc" type="button" data-touch="special" data-slot="special" aria-label="Special"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 6L20 11l-5.8 2.2L12 20l-2.2-6.8L4 11l5.8-2z"/></svg></span><span class="touch-label">Special</span></button>
            <button class="touch-btn touch-arc" type="button" data-touch="ultimate" data-slot="ultimate" aria-label="Ultimate"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/><circle cx="12" cy="12" r="2.2"/></svg></span><span class="touch-label">Ultimate</span></button>
            <button class="touch-btn touch-arc" type="button" data-touch="dodge" aria-label="Tap to dodge, hold to guard"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l6 6-6 6"/><path d="M13 6l6 6-6 6"/></svg></span><span class="touch-label">Dodge</span></button>
            <button class="touch-btn touch-arc" type="button" data-touch="jump" data-ref="touch-jump" aria-label="Jump or hold to fly"><span class="t-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5"/><path d="M6 11l6-6 6 6"/></svg></span><span class="touch-label">Jump</span></button>
          </div>
        </div>
      </div>
    `;
    this.refs.heroGlyph = this.q('[data-ref="hero-glyph"]');
    this.refs.heroName = this.q('[data-ref="hero-name"]');
    this.refs.heroTag = this.q('[data-ref="hero-tag"]');
    this.refs.styleRank = this.q('[data-ref="style-rank"]');
    this.refs.playerHud = this.q('[data-ref="player-hud"]');
    this.refs.hpTrail = this.q('[data-ref="hp-trail"]');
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
    this.refs.canonTimer = this.q('[data-ref="canon-timer"]');
    this.refs.canonTimerFill = this.q('[data-ref="canon-timer-fill"]');
    this.refs.canonTimerLabel = this.q('[data-ref="canon-timer-label"]');
    this.refs.questTracker = this.q('[data-ref="quest-tracker"]');
    this.refs.questName = this.q('[data-ref="quest-name"]');
    this.refs.questProgress = this.q('[data-ref="quest-progress"]');
    this.refs.questTime = this.q('[data-ref="quest-time"]');
    this.refs.questFill = this.q('[data-ref="quest-fill"]');
    this.refs.quickActions = this.q('[data-ref="quick-actions"]');
    this.refs.ascendBtn = this.q('[data-ref="ascend-btn"]');
    this.refs.missionBanner = this.q('[data-ref="mission-banner"]');
    this.refs.drawerToggle = this.q('[data-ref="drawer-toggle"]');
    this.refs.utilityDrawer = this.q('[data-ref="utility-drawer"]');
    this.refs.touchActions = this.q('[data-ref="touch-actions"]');
    this.refs.touchJump = this.q('[data-ref="touch-jump"]');
    this.refs.introSkip.style.pointerEvents = 'auto';

    // Collapsed utility drawer (Menu / Photo / Quests / Settings) — never clutters combat.
    this.refs.drawerToggle.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.toggleUtilityDrawer(!this.refs.utilityDrawer.classList.contains('is-open'));
    });
    for (const item of Array.from(this.hudRoot.querySelectorAll('.drawer-item'))) {
      item.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const action = (item as HTMLElement).dataset.drawer ?? '';
        this.toggleUtilityDrawer(false);
        if (action === 'menu') {
          this.callbacks.onVirtual('pause', true);
          window.setTimeout(() => this.callbacks.onVirtual('pause', false), 80);
        } else if (action === 'photo') {
          this.callbacks.onVirtual('photo', true);
          window.setTimeout(() => this.callbacks.onVirtual('photo', false), 80);
        } else if (action === 'quests') {
          this.callbacks.onOpenQuests();
        } else if (action === 'settings') {
          this.showSettings(true, this.settingsState);
        }
      });
    }

    for (const btn of Array.from(this.hudRoot.querySelectorAll('.quick-btn'))) {
      const el = btn as HTMLButtonElement;
      const action = el.dataset.quick ?? '';
      if (action === 'quests') {
        el.addEventListener('click', () => this.callbacks.onOpenQuests());
        continue;
      }
      const down = (ev: PointerEvent): void => {
        ev.preventDefault();
        el.classList.add('is-held');
        this.callbacks.onVirtual(action as GameAction, true);
        try {
          el.setPointerCapture(ev.pointerId);
        } catch (err) {
          console.warn('[Hud] quick pointer capture unavailable', err);
        }
      };
      const up = (ev: PointerEvent): void => {
        ev.preventDefault();
        el.classList.remove('is-held');
        this.callbacks.onVirtual(action as GameAction, false);
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    }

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
              <p>Four boss missions. Defeat Asudhama, Kaalicharan, Vizzukama and Zohak to unlock Master Control.</p>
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
            <button class="btn" type="button" data-pause-action="settings">Settings</button>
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
              <button class="btn btn-small" type="button" data-spawn="vizukama">Vizzukama</button>
              <button class="btn btn-small" type="button" data-spawn="zohak">Zohak</button>
            </div>
          </div>
          <div class="spawn-section">
            <div class="spawn-section-title">World</div>
            <div class="spawn-btn-row">
              <button class="btn btn-small" type="button" data-world="sunset">Lighting: Sunset</button>
              <button class="btn btn-small" type="button" data-world="day">Lighting: Day</button>
              <button class="btn btn-small" type="button" data-world="night">Lighting: Night</button>
              <button class="btn btn-small" type="button" data-weather="clear">Weather: Clear</button>
              <button class="btn btn-small" type="button" data-weather="monsoon">Weather: Monsoon Rain</button>
              <button class="btn btn-small" type="button" data-weather="eclipse">Weather: Demon Eclipse</button>
              <button class="btn btn-small" type="button" data-world="master">Toggle Master Control</button>
              <button class="btn btn-small" type="button" data-world="pillars">Respawn Pillars</button>
              <button class="btn btn-small" type="button" data-world="clear">Clear Enemies</button>
            </div>
          </div>
          <div class="spawn-section">
            <div class="spawn-section-title">VS Battle · AI-vs-AI Arena</div>
            <div class="vs-grid">
              <label class="vs-field">Team A
                <select data-vs-select="a"></select>
              </label>
              <label class="vs-field">Team B
                <select data-vs-select="b"></select>
              </label>
              <label class="vs-check"><input type="checkbox" data-vs-ascended="a" /> Ascended A</label>
              <label class="vs-check"><input type="checkbox" data-vs-ascended="b" /> Ascended B</label>
            </div>
            <div class="spawn-btn-row">
              <button class="btn btn-small btn-primary" type="button" data-vs-start="1">Start VS Battle</button>
            </div>
          </div>
          <div class="spawn-section">
            <div class="spawn-section-title">Side Quests</div>
            <div class="spawn-btn-row">
              <button class="btn btn-small" type="button" data-quest-start="rings">Rooftop Speed Rings</button>
              <button class="btn btn-small" type="button" data-quest-start="rescue">Villager Rescue</button>
              <button class="btn btn-small" type="button" data-quest-start="bounty">Mini-Boss Bounty</button>
              <button class="btn btn-small" type="button" data-quest-start="blitz">Pillar Smash Blitz</button>
              <button class="btn btn-small" type="button" data-quest-start="kavach">Kavach Temple Steps</button>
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

      <div class="overlay" data-overlay="settings">
        <div class="menu-panel glass" style="width:min(560px,92vw)">
          <div class="result-kicker">Settings</div>
          <h2 class="menu-title">WORLD &amp; BELT</h2>
          <p class="menu-sub">Saved automatically on this device</p>
          <div class="settings-list">
            <button class="settings-row" type="button" data-setting="cinematicTransform"><span>Cinematic Transformation</span><b data-setting-value="cinematicTransform">ON</b></button>
            <button class="settings-row" type="button" data-setting="canonTimer"><span>Canon Form Timer</span><b data-setting-value="canonTimer">OFF</b></button>
            <button class="settings-row" type="button" data-setting="canonGlitch"><span>Canon Mistransformation Glitch</span><b data-setting-value="canonGlitch">OFF</b></button>
            <div class="settings-row is-static"><span>Graphics Preset</span>
              <span class="settings-preset-row">
                <button class="btn btn-small" type="button" data-graphics="high">High</button>
                <button class="btn btn-small" type="button" data-graphics="medium">Medium</button>
                <button class="btn btn-small" type="button" data-graphics="mobile">Mobile</button>
              </span>
            </div>
            <div class="settings-row is-static"><span>Renderer</span>
              <span class="settings-preset-row">
                <button class="btn btn-small" type="button" data-renderer="auto">Auto WebGPU</button>
                <button class="btn btn-small" type="button" data-renderer="webgl2">Compatibility WebGL2</button>
              </span>
            </div>
            <div class="settings-row is-static"><span>Resolution Scale</span>
              <span class="settings-preset-row">
                <button class="btn btn-small" type="button" data-resolution="0.75">0.75x</button>
                <button class="btn btn-small" type="button" data-resolution="1.0">1.0x</button>
                <button class="btn btn-small" type="button" data-resolution="native">Native</button>
              </span>
            </div>
            <div class="settings-row is-static"><span>Credits</span><b>3D environments &amp; HDRI lighting powered by Poly Haven (CC0)</b></div>
          </div>
          <div class="menu-actions">
            <button class="btn btn-primary" type="button" data-settings-close="1">Done</button>
          </div>
        </div>
      </div>

      <div class="overlay" data-overlay="quests">
        <div class="menu-panel glass" style="width:min(640px,94vw)">
          <div class="result-kicker">Living City</div>
          <h2 class="menu-title">SIDE QUESTS</h2>
          <p class="menu-sub">Five trials across Mystic City · medals are saved</p>
          <div class="quest-grid" data-quest-grid></div>
          <div class="menu-actions">
            <button class="btn" type="button" data-quest-cancel="1">Abandon Active Quest</button>
            <button class="btn btn-ghost" type="button" data-quest-close="1">Close</button>
          </div>
        </div>
      </div>

      <div class="arena-hud" data-ref="arena-hud">
        <div class="arena-top">
          <div class="arena-team arena-a">
            <div class="arena-team-name" data-ref="arena-a-name">Team A</div>
            <div class="meter arena-meter"><div class="meter-fill" data-ref="arena-a-fill"></div></div>
          </div>
          <div class="arena-mid">
            <div class="arena-kicker">AI VS AI ARENA</div>
            <div class="arena-timer" data-ref="arena-timer">0.0s</div>
          </div>
          <div class="arena-team arena-b">
            <div class="arena-team-name" data-ref="arena-b-name">Team B</div>
            <div class="meter arena-meter"><div class="meter-fill" data-ref="arena-b-fill"></div></div>
          </div>
        </div>
        <div class="arena-roster" data-ref="arena-roster"></div>
        <div class="arena-winner" data-ref="arena-winner"></div>
        <div class="arena-controls">
          <button class="btn btn-small" type="button" data-arena-action="aspect">9:16 Frame</button>
          <button class="btn btn-small" type="button" data-arena-action="hud">Hide HUD</button>
          <button class="btn btn-small" type="button" data-arena-action="snapshot">Snapshot PNG</button>
          <button class="btn btn-small btn-primary" type="button" data-arena-action="stop">Exit Arena</button>
        </div>
      </div>

      <div class="photo-overlay" data-ref="photo-overlay">
        <div class="photo-bar">
          <span class="photo-title">PHOTO &amp; 9:16 SHORTS DIRECTOR</span>
          <div class="photo-controls">
            <button class="btn btn-small" type="button" data-photo-action="slowmo">Slow-Mo 0.2×</button>
            <button class="btn btn-small" type="button" data-photo-action="freeze">Freeze Frame</button>
            <button class="btn btn-small" type="button" data-photo-action="aspect">9:16 Mask</button>
            <button class="btn btn-small" type="button" data-photo-action="hud">Hide HUD</button>
            <button class="btn btn-small" type="button" data-photo-action="reset">Reset Cam</button>
            <button class="btn btn-small photo-record-btn" type="button" data-photo-action="record"><span class="rec-dot"></span><span data-ref="record-label">Record Clip</span></button>
            <span class="record-timer" data-ref="record-timer">0:00.0</span>
            <button class="btn btn-small" type="button" data-photo-action="saveClip">Save Clip</button>
            <button class="btn btn-small" type="button" data-photo-action="shareClip">Share Clip</button>
            <button class="btn btn-small btn-primary" type="button" data-photo-action="snapshot">Snapshot PNG</button>
            <button class="btn btn-small" type="button" data-photo-action="exit">Exit (P)</button>
          </div>
          <div class="photo-hint">Drag to orbit · WASD dolly/orbit · P exit · Freeze = still frame</div>
        </div>
      </div>

      <div class="frame-916" data-ref="frame-916">
        <div class="frame-916-box"></div>
        <div class="frame-916-label">9:16 · YT SHORTS FRAMING</div>
      </div>

      <div class="snapshot-flash" data-ref="snapshot-flash"></div>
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
        else if (action === 'settings') this.setOverlay('settings', true);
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
    this.uiRoot.querySelectorAll('[data-weather]').forEach((el) => {
      el.addEventListener('click', () => {
        const mode = (el as HTMLElement).dataset.weather as WeatherMode;
        this.callbacks.onSetWeather(mode);
      });
    });

    // VS Battle team selects: every hero, boss and the Demon Squad.
    const teamOptions = [
      ...HERO_ORDER.map((id) => `<option value="hero:${id}">${ASSETS[id].name}</option>`),
      ...BOSS_IDS.map((id) => `<option value="boss:${id}">${ASSETS[id].name} (Boss)</option>`),
      '<option value="squad:demon_scout">Demon Squad ×3</option>',
    ].join('');
    for (const key of ['a', 'b']) {
      const select = this.uiRoot.querySelector(`[data-vs-select="${key}"]`) as HTMLSelectElement | null;
      if (select) {
        select.innerHTML = teamOptions;
        select.value = key === 'a' ? 'hero:raj' : 'hero:mahi';
      }
    }
    this.uiRoot.querySelector('[data-vs-start]')?.addEventListener('click', () => {
      const teamA = this.readTeamSetup('a', 'hero', 'raj');
      const teamB = this.readTeamSetup('b', 'hero', 'mahi');
      this.callbacks.onStartBattle(teamA, teamB);
    });
    this.uiRoot.querySelectorAll('[data-quest-start]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = (el as HTMLElement).dataset.questStart as QuestId;
        this.setOverlay('quests', false);
        this.callbacks.onStartQuest(id);
      });
    });

    const questGrid = this.uiRoot.querySelector('[data-quest-grid]');
    if (questGrid) {
      questGrid.innerHTML = '';
      for (const id of QUEST_ORDER) {
        const def = QUESTS[id];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quest-card';
        btn.dataset.questPick = id;
        btn.innerHTML = `<b>${def.name}</b><span>${def.description}</span><em>${def.duration}s · ${def.objective}</em>`;
        btn.addEventListener('click', () => {
          this.setOverlay('quests', false);
          this.callbacks.onStartQuest(id);
        });
        questGrid.appendChild(btn);
      }
    }
    this.uiRoot.querySelector('[data-quest-cancel]')?.addEventListener('click', () => {
      this.callbacks.onCancelQuest();
      this.setOverlay('quests', false);
    });
    this.uiRoot.querySelector('[data-quest-close]')?.addEventListener('click', () => this.setOverlay('quests', false));

    this.uiRoot.querySelectorAll('[data-setting]').forEach((el) => {
      el.addEventListener('click', () => {
        const key = (el as HTMLElement).dataset.setting as 'cinematicTransform' | 'canonTimer' | 'canonGlitch';
        this.callbacks.onSettingsToggle(key);
      });
    });
    this.uiRoot.querySelectorAll('[data-graphics]').forEach((el) => {
      el.addEventListener('click', () => {
        this.callbacks.onGraphicsPreset((el as HTMLElement).dataset.graphics as GraphicsPreset);
      });
    });
    this.uiRoot.querySelectorAll('[data-renderer]').forEach((el) => {
      el.addEventListener('click', () => {
        this.callbacks.onRendererMode((el as HTMLElement).dataset.renderer as RendererMode);
      });
    });
    this.uiRoot.querySelectorAll('[data-resolution]').forEach((el) => {
      el.addEventListener('click', () => {
        this.callbacks.onResolutionScale((el as HTMLElement).dataset.resolution as ResolutionScale);
      });
    });
    this.uiRoot.querySelector('[data-settings-close]')?.addEventListener('click', () => this.setOverlay('settings', false));

    this.uiRoot.querySelectorAll('[data-arena-action]').forEach((el) => {
      el.addEventListener('click', () => {
        const action = (el as HTMLElement).dataset.arenaAction as 'stop' | 'aspect' | 'hud' | 'snapshot';
        if (action === 'stop') this.callbacks.onArenaExit();
        else this.callbacks.onArenaAction(action);
      });
    });
    this.uiRoot.querySelectorAll('[data-photo-action]').forEach((el) => {
      el.addEventListener('click', () => {
        const action = (el as HTMLElement).dataset.photoAction as
          | 'freeze'
          | 'slowmo'
          | 'aspect'
          | 'hud'
          | 'snapshot'
          | 'reset'
          | 'exit'
          | 'record'
          | 'saveClip'
          | 'shareClip';
        this.callbacks.onPhotoAction(action);
      });
    });
    this.applySettings(this.settingsState);
  }

  private readTeamSetup(key: 'a' | 'b', fallbackKind: 'hero' | 'boss' | 'squad', fallbackId: string): ArenaTeamSetup {
    const select = this.uiRoot.querySelector(`[data-vs-select="${key}"]`) as HTMLSelectElement | null;
    const check = this.uiRoot.querySelector(`[data-vs-ascended="${key}"]`) as HTMLInputElement | null;
    const raw = select?.value ?? `${fallbackKind}:${fallbackId}`;
    const [kind, id] = raw.split(':');
    const typedKind = kind === 'boss' || kind === 'squad' ? kind : 'hero';
    return { kind: typedKind, id: id || fallbackId, ascended: Boolean(check?.checked) };
  }

  private toggleUtilityDrawer(open: boolean): void {
    this.refs.utilityDrawer.classList.toggle('is-open', open);
    this.refs.drawerToggle.classList.toggle('is-active', open);
    this.refs.drawerToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  private bindTouchControls(): void {
    const joystick = this.refs.joystick;
    const knob = this.refs.joystickKnob;
    let activeId: number | null = null;
    let centerX = 0;
    let centerY = 0;
    let radius = 44;
    let sprinting = false;
    const setSprint = (on: boolean): void => {
      if (on === sprinting) return;
      sprinting = on;
      joystick.classList.toggle('is-sprinting', on);
      this.callbacks.onVirtual('sprint', on);
    };
    const update = (ev: PointerEvent): void => {
      const dx = ev.clientX - centerX;
      const dy = ev.clientY - centerY;
      const len = Math.hypot(dx, dy);
      const clamped = Math.min(len, radius);
      const nx = len > 0.001 ? (dx / len) * (clamped / radius) : 0;
      const ny = len > 0.001 ? (dy / len) * (clamped / radius) : 0;
      knob.style.transform = `translate(${nx * radius}px, ${ny * radius}px)`;
      this.callbacks.onJoystick(nx, -ny);
      // Push past 80% radius to auto-sprint (no separate Sprint button).
      setSprint(Math.hypot(nx, ny) >= 0.8);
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
      setSprint(false);
      this.callbacks.onJoystick(0, 0);
    };
    joystick.addEventListener('pointerup', endJoy);
    joystick.addEventListener('pointercancel', endJoy);

    const abilitySlots = new Set(['attack1', 'attack2', 'special', 'ultimate']);
    for (const btn of Array.from(this.hudRoot.querySelectorAll('.touch-btn'))) {
      const el = btn as HTMLButtonElement;
      const action = el.dataset.touch as string;
      let holdTimer = 0;
      let longFired = false;
      let guardFired = false;
      const pulse = (a: GameAction): void => {
        this.callbacks.onVirtual(a, true);
        window.setTimeout(() => this.callbacks.onVirtual(a, false), 70);
      };
      const down = (ev: PointerEvent): void => {
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.add('is-held');
        longFired = false;
        guardFired = false;
        if (abilitySlots.has(action)) {
          this.callbacks.onAbility(action as MoveSlot);
        } else if (action === 'dodge') {
          // Tap = dodge; hold = guard (with perfect-parry window).
          holdTimer = window.setTimeout(() => {
            guardFired = true;
            el.classList.add('is-guard');
            this.callbacks.onVirtual('guard', true);
          }, 240);
        } else if (action === 'jump') {
          // Hold = flight / form traversal (Kaka, Mayur, Bhasma hover/fly), tap = jump.
          this.callbacks.onVirtual('jump', true);
          holdTimer = window.setTimeout(() => {
            longFired = true;
            this.callbacks.onVirtual('traversal', true);
          }, 300);
        } else if (action === 'belt') {
          this.callbacks.onVirtual('belt', true);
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
        el.classList.remove('is-guard');
        window.clearTimeout(holdTimer);
        if (abilitySlots.has(action)) {
          // ability cast fired on pointerdown
        } else if (action === 'dodge') {
          if (guardFired) this.callbacks.onVirtual('guard', false);
          else pulse('dodge');
        } else if (action === 'jump') {
          this.callbacks.onVirtual('jump', false);
          if (longFired) this.callbacks.onVirtual('traversal', false);
        } else if (action === 'belt') {
          this.callbacks.onVirtual('belt', false);
        } else {
          this.callbacks.onVirtual(action as GameAction, false);
        }
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      const list = this.touchButtons.get(action) ?? [];
      list.push(el);
      this.touchButtons.set(action, list);
      if (abilitySlots.has(action)) {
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
      btn.innerHTML = `<span class="slot-glyph">${portrait(id)}</span><span class="slot-name">${ASSETS[id].name}</span>`;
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
    ascended?: boolean;
    counter?: boolean;
    guarding?: boolean;
  }): void {
    const entry = ASSETS[state.heroId];
    if (this.refs.heroGlyph.dataset.hero !== state.heroId) {
      this.refs.heroGlyph.dataset.hero = state.heroId;
      this.refs.heroGlyph.innerHTML = portrait(state.heroId);
    }
    this.refs.heroName.textContent = entry.name;
    this.refs.heroTag.textContent = elementLabel(entry.element);
    this.refs.hpFill.style.width = `${Math.max(0, Math.min(100, (state.hp / state.maxHp) * 100))}%`;
    this.refs.hpTrail.style.width = this.refs.hpFill.style.width;
    this.refs.hpFill.classList.toggle('is-critical', state.hp <= state.maxHp * .25);
    this.refs.energyFill.style.width = `${Math.max(0, Math.min(100, (state.energy / state.maxEnergy) * 100))}%`;
    this.refs.hpText.textContent = `${Math.ceil(state.hp)} / ${state.maxHp}`;
    this.refs.energyText.textContent = `${Math.round(state.energy)}%`;
    let form = '';
    if (state.counter) form = 'Counter';
    else if (state.guarding) form = 'Guard';
    else if (state.ascended) form = 'Mahashakti';
    else if (state.flying) form = 'Flight';
    else if (state.formScale > 1.4) form = 'Giant';
    else if (state.formScale < 0.7) form = 'Mini';
    else if (state.inWater) form = 'Water';
    this.refs.formText.textContent = form;
    const jumpLabel = this.refs.touchJump?.querySelector('.touch-label');
    if (jumpLabel) {
      const flightHero = state.heroId === 'kaka' || state.heroId === 'mayur' || state.heroId === 'bhasma';
      jumpLabel.textContent = flightHero ? 'Fly' : 'Jump';
      this.refs.touchJump.classList.toggle('is-flight', flightHero);
    }
    this.refs.masterBadge.textContent = state.masterControlUnlocked
      ? state.masterControl
        ? 'Master Control ON'
        : 'Master Control ready'
      : 'Master Control locked';
    this.refs.masterBadge.classList.toggle('is-off', !state.masterControl);
  }

  /** Updates the Mahashakti Ascended quick button. */
  setAscendedState(active: boolean, unlocked: boolean, label: string): void {
    const btn = this.refs.ascendBtn;
    if (!btn) return;
    btn.classList.toggle('is-on', active);
    btn.classList.toggle('is-locked', !unlocked);
    const span = btn.querySelector('span');
    if (span) span.textContent = unlocked ? (active ? label : 'Ascend') : 'Ascend 🔒';
    for (const el of Array.from(this.hudRoot.querySelectorAll('.touch-btn[data-touch="ascend"]'))) {
      el.classList.toggle('is-on', active);
      el.classList.toggle('is-locked', !unlocked);
      // Ascend pill is only rendered when unlocked / charged.
      el.classList.toggle('is-unlocked', unlocked);
    }
  }

  /** Canonical active-form timer bar (hidden unless Canon Form Timer is on). */
  updateCanonTimer(info: { enabled: boolean; remaining: number; phase: 'active' | 'warning' | 'expired' }): void {
    const el = this.refs.canonTimer;
    if (!el) return;
    const visible = info.enabled && info.remaining > 0;
    el.classList.toggle('is-visible', visible);
    el.classList.toggle('is-warning', info.phase === 'warning');
    el.classList.toggle('is-expired', info.phase === 'expired');
    if (!visible) return;
    const pct = Math.max(0, Math.min(100, (info.remaining / 24) * 100));
    this.refs.canonTimerFill.style.width = `${pct}%`;
    this.refs.canonTimerLabel.textContent = `Canon form ${info.remaining.toFixed(1)}s${info.phase === 'warning' ? ' · reverting soon!' : ''}`;
  }

  /** Quest tracker strip (active side quest). */
  setQuestTracker(snapshot: SideQuestSnapshot | null): void {
    const el = this.refs.questTracker;
    if (!el) return;
    const active = snapshot !== null && snapshot.activeQuest !== null;
    el.classList.toggle('is-visible', active);
    if (!active || !snapshot || !snapshot.activeQuest) return;
    const def = QUESTS[snapshot.activeQuest];
    this.refs.questName.textContent = def.name;
    this.refs.questProgress.textContent = `${snapshot.progress} / ${snapshot.total}`;
    const t = Math.max(0, snapshot.timeLeft);
    this.refs.questTime.textContent = `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`;
    this.refs.questFill.style.width = `${Math.max(0, Math.min(100, (snapshot.timeLeft / Math.max(0.01, snapshot.duration)) * 100))}%`;
  }

  applySettings(settings: GameSettings): void {
    this.settingsState = { ...settings };
    const map: [string, boolean][] = [
      ['cinematicTransform', settings.cinematicTransform],
      ['canonTimer', settings.canonTimer],
      ['canonGlitch', settings.canonGlitch],
    ];
    for (const [key, on] of map) {
      const valueEl = this.uiRoot.querySelector(`[data-setting-value="${key}"]`);
      if (valueEl) valueEl.textContent = on ? 'ON' : 'OFF';
      const row = this.uiRoot.querySelector(`[data-setting="${key}"]`);
      if (row) row.classList.toggle('is-on', on);
    }
    for (const el of Array.from(this.uiRoot.querySelectorAll('[data-graphics]'))) {
      (el as HTMLElement).classList.toggle('is-active', (el as HTMLElement).dataset.graphics === settings.graphicsPreset);
    }
    for (const el of Array.from(this.uiRoot.querySelectorAll('[data-renderer]'))) {
      (el as HTMLElement).classList.toggle('is-active', (el as HTMLElement).dataset.renderer === settings.rendererMode);
    }
    for (const el of Array.from(this.uiRoot.querySelectorAll('[data-resolution]'))) {
      (el as HTMLElement).classList.toggle('is-active', (el as HTMLElement).dataset.resolution === settings.resolutionScale);
    }
  }

  showSettings(open: boolean, settings?: GameSettings): void {
    if (settings) this.applySettings(settings);
    this.setOverlay('settings', open);
  }

  openQuests(): void {
    this.setOverlay('quests', true);
  }

  setPhotoMode(state: {
    mode: PhotoDirectorMode;
    frozen: boolean;
    slowmo: boolean;
    aspect916: boolean;
    hudHidden: boolean;
  }): void {
    const overlay = this.refs.photoOverlay ?? this.uiRoot.querySelector('[data-ref="photo-overlay"]');
    if (overlay) overlay.classList.toggle('is-open', state.mode === 'photo');
    const mask = this.uiRoot.querySelector('[data-ref="frame-916"]');
    if (mask) mask.classList.toggle('is-visible', state.aspect916);
    this.hudRoot.classList.toggle('is-hud-hidden', state.hudHidden);
    const toggleBtn = (action: string, on: boolean): void => {
      const el = this.uiRoot.querySelector(`[data-photo-action="${action}"]`);
      if (el) el.classList.toggle('is-active', on);
    };
    toggleBtn('freeze', state.frozen);
    toggleBtn('slowmo', state.slowmo && state.mode === 'photo');
    toggleBtn('aspect', state.aspect916);
    toggleBtn('hud', state.hudHidden);
  }

  flashSnapshot(): void {
    const flash = this.uiRoot.querySelector('[data-ref="snapshot-flash"]');
    if (!flash) return;
    flash.classList.remove('is-flashing');
    void (flash as HTMLElement).offsetWidth;
    flash.classList.add('is-flashing');
  }

  /** Live 9:16 Shorts recorder UI: timer, record/stop label and Save/Share enablement. */
  setRecorderState(state: RecorderState): void {
    const overlay = this.uiRoot.querySelector('[data-ref="photo-overlay"]');
    const recBtn = this.uiRoot.querySelector('[data-photo-action="record"]');
    const label = this.uiRoot.querySelector('[data-ref="record-label"]');
    const timer = this.uiRoot.querySelector('[data-ref="record-timer"]') as HTMLElement | null;
    const saveBtn = this.uiRoot.querySelector('[data-photo-action="saveClip"]') as HTMLButtonElement | null;
    const shareBtn = this.uiRoot.querySelector('[data-photo-action="shareClip"]') as HTMLButtonElement | null;
    const active = state.recording || state.paused;
    const ms = active ? state.elapsedMs : state.lastDurationMs;
    const secs = Math.max(0, ms / 1000);
    const mins = Math.floor(secs / 60);
    const rem = (secs % 60).toFixed(1).padStart(4, '0');
    if (timer) {
      timer.textContent = state.paused ? `⏸ ${mins}:${rem}` : `${mins}:${rem}`;
      timer.classList.toggle('is-recording', active);
    }
    if (recBtn) recBtn.classList.toggle('is-recording', active);
    if (label) label.textContent = state.recording ? 'Stop Clip' : 'Record Clip';
    const hasClip = state.clips > 0 && state.lastBytes > 0;
    if (saveBtn) saveBtn.disabled = !hasClip;
    if (shareBtn) shareBtn.disabled = !hasClip;
    if (overlay) overlay.classList.toggle('is-recording', active);
  }

  showArena(teamA: string, teamB: string): void {
    const hud = this.uiRoot.querySelector('[data-ref="arena-hud"]');
    if (!hud) return;
    hud.classList.add('is-open');
    const a = this.uiRoot.querySelector('[data-ref="arena-a-name"]');
    const b = this.uiRoot.querySelector('[data-ref="arena-b-name"]');
    if (a) a.textContent = teamA;
    if (b) b.textContent = teamB;
    const winner = this.uiRoot.querySelector('[data-ref="arena-winner"]');
    if (winner) {
      winner.textContent = '';
      winner.classList.remove('is-visible');
    }
  }

  hideArena(): void {
    const hud = this.uiRoot.querySelector('[data-ref="arena-hud"]');
    if (hud) hud.classList.remove('is-open');
  }

  updateArena(state: (BattleSimState & { teamNames: [string, string] }) | null): void {
    if (!state) return;
    const sumTeam = (team: 0 | 1): { hp: number; maxHp: number } => {
      let hp = 0;
      let maxHp = 0;
      for (const f of state.fighters) {
        if (f.team !== team) continue;
        hp += f.hp;
        maxHp += f.maxHp;
      }
      return { hp, maxHp };
    };
    const a = sumTeam(0);
    const b = sumTeam(1);
    const fillA = this.uiRoot.querySelector('[data-ref="arena-a-fill"]') as HTMLElement | null;
    const fillB = this.uiRoot.querySelector('[data-ref="arena-b-fill"]') as HTMLElement | null;
    if (fillA) fillA.style.width = `${Math.max(0, Math.min(100, (a.hp / Math.max(1, a.maxHp)) * 100))}%`;
    if (fillB) fillB.style.width = `${Math.max(0, Math.min(100, (b.hp / Math.max(1, b.maxHp)) * 100))}%`;
    const nameA = this.uiRoot.querySelector('[data-ref="arena-a-name"]');
    const nameB = this.uiRoot.querySelector('[data-ref="arena-b-name"]');
    if (nameA) nameA.textContent = state.teamNames[0];
    if (nameB) nameB.textContent = state.teamNames[1];
    const timer = this.uiRoot.querySelector('[data-ref="arena-timer"]');
    if (timer) timer.textContent = `${state.elapsed.toFixed(1)}s`;
    const roster = this.uiRoot.querySelector('[data-ref="arena-roster"]');
    if (roster) {
      roster.innerHTML = state.fighters
        .map(
          (f) =>
            `<div class="arena-chip ${f.team === 0 ? 'is-a' : 'is-b'}${f.hp <= 0 ? ' is-dead' : ''}">` +
            `<span class="arena-chip-name">${f.name}</span>` +
            `<span class="arena-chip-hp">${f.hp}/${f.maxHp}</span>` +
            `<span class="meter arena-chip-meter"><span class="meter-fill" style="width:${Math.max(0, Math.min(100, (f.hp / Math.max(1, f.maxHp)) * 100))}%"></span></span>` +
            `</div>`,
        )
        .join('');
    }
    const winner = this.uiRoot.querySelector('[data-ref="arena-winner"]');
    if (winner) {
      if (state.finished) {
        winner.textContent =
          state.winner === 0 || state.winner === 1
            ? `WINNER: ${state.teamNames[state.winner]}`
            : 'DRAW — BOTH TEAMS DOWN';
        winner.classList.add('is-visible');
      } else {
        winner.textContent = '';
        winner.classList.remove('is-visible');
      }
    }
  }

  setObjective(title: string, sub: string): void {
    this.refs.missionTitle.textContent = title;
    this.refs.missionSub.textContent = sub;
    // Mission banner lives in the upper-middle notification safe zone and
    // fades cleanly after 2.6s so it never sits behind the touch controls.
    const banner = this.refs.missionBanner;
    banner.classList.remove('is-visible');
    void banner.offsetWidth;
    banner.classList.add('is-visible');
    window.clearTimeout(this.missionBannerTimer);
    this.missionBannerTimer = window.setTimeout(() => {
      banner.classList.remove('is-visible');
    }, 2600);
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
    this.refs.beltWheel.style.setProperty('--yantra-bearing', `${360 * state.selectedIndex / HERO_ORDER.length}deg`);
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
    const rank = count >= 18 ? 'S' : count >= 12 ? 'A' : count >= 7 ? 'B' : count >= 3 ? 'C' : 'D';
    const chip = this.refs.styleRank;
    if (chip) {
      chip.textContent = `STYLE ${rank}`;
      chip.dataset.rank = rank;
      chip.classList.toggle('is-hot', count >= 3);
    }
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

  updateHealthBars(camera: PerspectiveCamera, targets: readonly {
    active: boolean; alive: boolean; root: {position: Vector3} | null; height: number;
    hp: number; maxHp: number; controlled: boolean; state: string; dummy: boolean;
  }[]): void {
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      let bar = this.healthBars[i];
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'enemy-health';
        bar.innerHTML = '<i></i><b></b>';
        this.refs.damageLayer.appendChild(bar);
        this.healthBars.push(bar);
      }
      bar.hidden = true;
      if (!target.active || !target.alive || !target.root) continue;
      const distance = camera.position.distanceTo(target.root.position);
      if (distance > 22 || (distance > 12 && target.hp === target.maxHp && !target.dummy)) continue;
      _proj.copy(target.root.position);
      _proj.y += target.height + .25;
      _proj.project(camera);
      if (Math.abs(_proj.z) > 1 || Math.abs(_proj.x) > .95 || Math.abs(_proj.y) > .92) continue;
      bar.hidden = false;
      bar.style.left = (50 + _proj.x * 50) + '%';
      bar.style.top = (50 - _proj.y * 50) + '%';
      bar.style.setProperty('--remaining', String(target.hp / target.maxHp));
      bar.classList.toggle('windup', target.state === 'telegraph');
      bar.classList.toggle('ally', target.controlled);
      bar.lastChild!.textContent = target.state === 'telegraph' ? '!' : String(Math.ceil(target.hp));
    }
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

  showTransformation(message: string): void {
    const badge = this.refs.heroName.closest('.hero-cluster');
    if (!badge) return;
    badge.querySelector('.form-callout')?.remove();
    const callout = document.createElement('div');
    callout.className = 'toast form-callout';
    callout.textContent = message;
    badge.appendChild(callout);
    window.setTimeout(() => callout.remove(), 2500);
  }

  toast(message: string, warn = false): void {
    const el = document.createElement('div');
    const bossToast = /boss/i.test(message);
    el.className = `toast${warn ? ' is-warn' : ''}${bossToast ? ' boss-toast' : ''}`;
    el.textContent = message;
    this.refs.toastStack.appendChild(el);
    while (this.refs.toastStack.children.length > 4) {
      this.refs.toastStack.removeChild(this.refs.toastStack.children[0]);
    }
    window.setTimeout(() => {
      if (el.parentElement) el.parentElement.removeChild(el);
    }, 2500);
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
        btn.innerHTML = `<span class="card-glyph">${portrait(id)}</span><span class="card-name">${entry.name}</span><span class="card-meta">${elementLabel(entry.element)}${entry.weakness !== 'none' ? ` · weak ${elementLabel(entry.weakness)}` : ''}</span>`;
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
    if (name === 'settings') this.settingsOpen = open;
    if (name === 'quests') this.questsOpen = open;
  }

  isOverlayOpen(name: string): boolean {
    if (name === 'menu') return this.menuState !== null;
    if (name === 'pause') return this.pauseOpen;
    if (name === 'result') return this.resultOpen;
    if (name === 'spawn') return this.mapOpen;
    if (name === 'settings') return this.settingsOpen;
    if (name === 'quests') return this.questsOpen;
    return false;
  }
}
