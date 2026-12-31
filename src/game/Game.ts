import * as THREE from 'three/webgpu';
import { ASSETS, BOSS_IDS, HERO_IDS, type BossId, type HeroId } from '../assets/manifest';
import { AssetLoader, type CharacterInstance } from '../engine/AssetLoader';
import { createRenderContext, type LightingMode, type RenderContext } from '../engine/RendererSetup';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { InputController, type GameAction } from '../engine/InputController';
import { SpringArm } from '../engine/SpringArm';
import { buildMysticCity, type CityWorldHandle } from '../world/MysticCityBuilder';
import { PlayerController } from '../player/PlayerController';
import { BeltSystem } from '../player/BeltSystem';
import { VfxManager } from '../vfx/VfxManager';
import { CombatSystem, type Damageable } from '../combat/CombatSystem';
import { EnemyManager } from '../enemies/EnemyManager';
import { BossManager, BOSS_CONFIGS, BOSS_ORDER } from '../bosses/BossManager';
import { BossIntroDirector } from '../cinematics/BossIntroDirector';
import { AudioEngine } from '../audio/AudioEngine';
import { Hud, type GameMode, type HudCallbacks, type MenuState, type MissionCardInfo } from '../ui/Hud';
import { HERO_ORDER, MOVESETS, getMoveset } from '../combat/Movesets';
import type { MoveSlot } from '../combat/CombatTypes';
import { FIXED_STEP, MAX_FRAME_DELTA, clamp, lerp } from '../engine/MathUtil';
import type { GameDebugApi } from '../types/debug';

interface SaveData {
  cleared: boolean[];
  unlockedMissions: number;
  unlockedHeroes: HeroId[];
  masterControlUnlocked: boolean;
  masterControl: boolean;
}

const SAVE_KEY = 'raj_mystic_city_save_v1';
const START_HEROES: HeroId[] = ['raj', 'mahi', 'bhasma', 'kaka'];
const UNLOCK_BY_MISSION: HeroId[] = ['makad_singh', 'naga', 'mayur', 'avasta'];
const BOSS_ARENA_POS = { x: 0, z: -7.5 };
const RADAR_RATE = 12;

function defaultSave(): SaveData {
  return {
    cleared: [false, false, false, false],
    unlockedMissions: 0,
    unlockedHeroes: START_HEROES.slice(),
    masterControlUnlocked: false,
    masterControl: false,
  };
}

function clampDelta(dt: number): number {
  return clamp(dt, 0, MAX_FRAME_DELTA);
}

/**
 * Root game orchestrator. Owns the Three.js r188 RenderContext, Rapier physics
 * world, Mystic City, player controller, combat, VFX, enemy squads, bosses,
 * boss intros, HUD, procedural audio and all three game modes.
 */
export class Game {
  rendererLabel = 'pending';
  private readonly canvas: HTMLCanvasElement;
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;

  private ctx!: RenderContext;
  private loader!: AssetLoader;
  private physics!: PhysicsWorld;
  private city!: CityWorldHandle;
  private springArm!: SpringArm;
  private input!: InputController;
  private belt!: BeltSystem;
  private vfx!: VfxManager;
  private combat!: CombatSystem;
  private enemies!: EnemyManager;
  private bosses!: BossManager;
  private intro!: BossIntroDirector;
  private hud!: Hud;
  private audio!: AudioEngine;
  private player!: PlayerController;
  private timer!: THREE.Timer;
  private heroInstances = new Map<HeroId, CharacterInstance>();

  private state: 'menu' | 'playing' | 'result' = 'menu';
  private mode: GameMode = 'adventure';
  private missionIndex = 0;
  private selectedHero: HeroId = 'raj';
  private activeHeroId: HeroId = 'raj';
  private currentLighting: LightingMode = 'sunset';
  private introActive = false;
  private hitstopMs = 0;
  private accumulator = 0;
  private alpha = 0;
  private hudTimer = 0;
  private menuTime = 0;
  private comboDisplayTimer = 0;
  private dpsAccum = 0;
  private dpsTimer = 0;
  private dpsValue = 0;
  private trainingDamageTotal = 0;
  private missionClearPending = false;
  private missionClearTimer = 0;
  private defeatShown = false;
  private reviveTimer = 0;
  private dashTrailTimer = 0;
  private flightTrailActive = false;
  private pendingAbility: MoveSlot | null = null;
  private targetScratch: Damageable[] = [];
  private radarEnemies: { x: number; z: number; alive: boolean }[] = [];
  private radarPillars: { x: number; z: number; broken: boolean }[] = [];
  private bossRadar: { x: number; z: number; alive: boolean } | null = null;
  private renderFeet = new THREE.Vector3();
  private audioUnlockHandler: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private frameCount = 0;
  private fps = 60;
  private frameMsAvg = 16.7;
  private savedForMode = defaultSave();
  private debugApi: GameDebugApi;

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.hudRoot = hudRoot;
    this.uiRoot = uiRoot;
    this.debugApi = {
      ready: false,
      getState: () => this.getStateSnapshot(),
      setMode: (mode, opts) => this.debugSetMode(mode, opts),
      startMission: (index) => this.debugStartMission(index),
      swapHero: async (id) => this.debugSwapHero(id),
      press: (action) => this.input.setVirtual(action as GameAction, true),
      release: (action) => this.input.setVirtual(action as GameAction, false),
      skipIntro: () => this.intro.skip(),
      defeatBoss: () => this.bosses.killActive(),
      setMasterControl: (on) => {
        this.belt.toggleMasterControl(on);
      },
      spawnMenu: (open) => this.setSpawnMenu(open),
      spawnEnemy: (kind, count) => this.debugSpawnEnemy(kind, count),
      clearEnemies: () => this.clearEnemies(),
      setLighting: (mode) => this.setLighting(mode as LightingMode),
      vramSnapshot: () => this.vramSnapshot(),
      getEnemyStates: () => this.enemies.getStates(),
      getBossState: () => this.bosses.getBossState(),
      getPillars: () => this.city.getPillarStates(),
      teleport: (x, z) => {
        this.player.teleport(clamp(x, -23, 23), 0, clamp(z, -23, 23), this.player.yaw);
      },
      breakPillar: (index) => {
        this.city.breakPillar(index, new THREE.Vector3(0, 0, 1), 6);
      },
      damageBoss: (amount) => {
        const boss = this.bosses.active;
        if (boss && boss.alive) {
          boss.takeDamage(amount, 'none', { knockbackX: 0, knockbackZ: 0, stun: 0, crit: false, heavy: false });
        }
      },
    };
  }

  getDebugApi(): GameDebugApi {
    return this.debugApi;
  }

  async init(onProgress?: (label: string, progress: number) => void): Promise<void> {
    const report = (label: string, p: number): void => onProgress?.(label, p);
    report('Initialising WebGPU renderer…', 0.08);
    this.ctx = await createRenderContext(this.canvas, { lighting: 'sunset', fov: 58, shadowExtent: 28 });
    this.rendererLabel = this.ctx.backendLabel;
    this.timer = new THREE.Timer();
    this.loader = new AssetLoader();
    report('Igniting Rapier3D physics…', 0.16);
    this.physics = await PhysicsWorld.create();

    report('Raising the Golden Temple Plaza…', 0.26);
    this.city = await buildMysticCity(this.loader, this.physics);

    report('Loading the 8 hero forms…', 0.42);
    for (let i = 0; i < HERO_ORDER.length; i++) {
      const id = HERO_ORDER[i];
      const inst = await this.loader.instantiateCharacter(id);
      this.heroInstances.set(id, inst);
      report(`Loading ${ASSETS[id].name}…`, 0.42 + (i + 1) * 0.055);
    }

    this.savedForMode = this.loadSave();
    this.springArm = new SpringArm(this.ctx.camera);
    this.springArm.setObstacles(this.city.obstacles);
    this.springArm.setSpec(ASSETS.raj.camera, true);
    this.springArm.reset();
    this.input = new InputController(this.canvas);
    this.audio = new AudioEngine();
    this.vfx = new VfxManager(this.ctx.scene);
    this.hud = new Hud(this.hudRoot, this.uiRoot, this.buildHudCallbacks());
    this.hud.setHudVisible(false);

    this.player = new PlayerController({
      assets: this.loader,
      scene: this.ctx.scene,
      physics: this.physics,
      city: this.city,
      springArm: this.springArm,
      callbacks: {
        onJump: (pos, isDouble) => this.onPlayerJump(pos, isDouble),
        onLand: (pos, impact) => this.onPlayerLand(pos, impact),
        onDash: (kind, pos, dir, duration) => this.onPlayerDash(kind, pos, dir, duration),
        onFormChange: (scale) => this.onPlayerFormChange(scale),
        onFlightChange: (active) => this.onPlayerFlightChange(active),
        onDeath: () => this.onPlayerDeath(),
        onCameraSpec: (id) => this.onCameraSpec(id),
        onTransform: (oldId, newId, pos) => this.onPlayerTransform(oldId, newId, pos),
        onWaterState: () => undefined,
      },
      heroInstances: this.heroInstances,
    });
    this.player.teleport(this.city.playerStart.x, 0, this.city.playerStart.z, Math.PI);

    this.combat = new CombatSystem({
      scene: this.ctx.scene,
      player: this.player,
      city: this.city,
      vfx: this.vfx,
      hooks: {
        onHitstop: (ms) => {
          this.hitstopMs = Math.max(this.hitstopMs, Math.min(90, ms));
        },
        onShake: (amount, dx, dz) => this.vfx.addShake(amount, dx, dz),
        onDamageNumber: (pos, amount, crit, isPlayer, weakness) =>
          this.onDamageNumber(pos, amount, crit, isPlayer, weakness),
        onCombo: () => {
          this.comboDisplayTimer = 2.4;
        },
        onEnemyKilled: (target) => this.onEnemyKilled(target),
        onPlayerDamaged: () => undefined,
        onSound: (name, intensity) => this.audio.play(name, intensity ?? 1),
        spendEnergy: (amount) => this.spendEnergy(amount),
      },
      getTargets: () => this.targetScratch,
    });

    report('Summoning the demon squads…', 0.72);
    this.enemies = new EnemyManager({
      assets: this.loader,
      scene: this.ctx.scene,
      city: this.city,
      vfx: this.vfx,
      combat: this.combat,
      hooks: {
        onSound: (name, intensity) => this.audio.play(name, intensity ?? 1),
        onEnemyKilled: () => undefined,
      },
    });
    await this.enemies.init();

    this.bosses = new BossManager({
      assets: this.loader,
      scene: this.ctx.scene,
      combat: this.combat,
      vfx: this.vfx,
      hooks: {
        onSound: (name, intensity) => this.audio.play(name, intensity ?? 1),
        onToast: (msg, warn) => this.hud.toast(msg, warn),
        onBossDefeated: (id) => this.onBossDefeated(id),
        onPhaseChange: (id, phase) => this.onBossPhaseChange(id, phase),
        summonScouts: (count) => this.enemies.spawnMany(count),
      },
    });

    this.intro = new BossIntroDirector({
      onIntroStart: (id, name, title, subtitle) => {
        this.hud.showBossIntro(name, title, subtitle);
        this.audio.play('roar', 1);
        const boss = this.bosses.active;
        if (boss) {
          this.vfx.addShake(0.55, 0, 0);
          this.ctx.setShadowFocus(boss.pos.x, boss.pos.z);
        }
        void id;
      },
      onIntroEnd: () => {
        this.hud.hideBossIntro();
        this.audio.play('transform', 0.7);
      },
      onIntroComplete: () => {
        this.introActive = false;
        this.bosses.beginFight();
        this.state = 'playing';
        this.input.flushPresses();
        this.audio.setAmbienceMode('boss');
        this.hud.toast('Boss fight!');
      },
    });

    this.belt = new BeltSystem({
      performSwap: (targetId) => this.player.swapHero(targetId),
      onWheelOpenChange: (open) => {
        this.audio.play(open ? 'belt' : 'ui', 0.6);
        if (open) this.pendingAbility = null;
        if (this.hud) this.hud.updateBelt(this.belt.getWheelState());
      },
      onToast: (message, warn) => this.hud.toast(message, warn),
      onMasterControlChange: (on) => this.onMasterControlChanged(on),
      onWheelTick: () => this.audio.play('ui', 0.25),
    });
    this.selectedHero = 'raj';
    this.belt.configure({ unlocked: this.savedForMode.unlockedHeroes, masterControlUnlocked: false, masterControl: false });
    this.belt.setCurrentHero('raj');

    this.audioUnlockHandler = () => this.audio.unlock();
    window.addEventListener('pointerdown', this.audioUnlockHandler, { passive: true });
    window.addEventListener('keydown', this.audioUnlockHandler);
    const parent = this.canvas.parentElement ?? document.body;
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(parent);
    window.addEventListener('resize', () => this.handleResize());
    this.handleResize();

    // URL parameters: ?mode=sandbox&hero=kaka&mission=0&intro=0&lighting=night
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    const heroParam = params.get('hero') as HeroId | null;
    const missionParam = params.get('mission');
    const introParam = params.get('intro');
    const lightingParam = params.get('lighting') as LightingMode | null;
    const autoMode: GameMode | null =
      modeParam === 'adventure' || modeParam === 'sandbox' || modeParam === 'training' ? modeParam : null;

    if (autoMode) {
      const mission = missionParam !== null ? Math.max(0, Math.min(3, Number(missionParam) || 0)) : this.savedForMode.unlockedMissions;
      const hero = heroParam && ASSETS[heroParam] && ASSETS[heroParam].kind === 'hero' ? heroParam : 'raj';
      if (lightingParam === 'sunset' || lightingParam === 'day' || lightingParam === 'night') {
        this.currentLighting = lightingParam;
      }
      await this.enterMode(autoMode, hero, mission, {
        skipIntro: introParam === '0',
        lighting: this.currentLighting,
      });
    } else {
      this.enterMenu();
    }

    report('Ready', 1);
    this.debugApi.ready = true;
  }

  start(): void {
    void this.ctx.renderer.setAnimationLoop(() => this.frame());
  }

  private handleResize(): void {
    if (!this.ctx) return;
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth ?? window.innerWidth;
    const h = parent?.clientHeight ?? window.innerHeight;
    this.ctx.resize(w, h);
  }

  private buildHudCallbacks(): HudCallbacks {
    return {
      onStartMode: (mode, hero, mission) => {
        void this.enterMode(mode, hero, mission, { skipIntro: false });
      },
      onResume: () => this.resumeFromPause(),
      onRestart: () => {
        void this.enterMode(this.mode, this.activeHeroId, this.missionIndex, { skipIntro: true });
      },
      onReturnToMenu: () => this.enterMenu(),
      onToggleMasterControl: () => this.belt.toggleMasterControl(),
      onSpawn: (kind) => {
        void this.handleSpawnMenu(kind);
      },
      onClearEnemies: () => this.clearEnemies(),
      onRespawnPillars: () => {
        this.city.resetPillars();
        this.hud.toast('Pillars restored');
        this.audio.play('transform', 0.5);
      },
      onSetLighting: (mode) => this.setLighting(mode),
      onCloseSpawnMenu: () => this.setSpawnMenu(false),
      onBeltConfirm: () => {
        if (this.state === 'playing') this.belt.confirmSelection();
      },
      onBeltCancel: () => this.belt.closeWheel(),
      onBeltSelect: (index) => this.belt.selectIndex(index),
      onBeltPointer: (angle) => this.belt.selectByAngle(angle),
      onBeltMasterToggle: () => this.belt.toggleMasterControl(),
      onAbility: (slot) => this.queueAbility(slot),
      onVirtual: (action, down) => this.input.setVirtual(action, down),
      onJoystick: (x, y) => this.input.setMoveAxis(x, y),
      onNextMission: () => this.handleNextMission(),
      onRetry: () => {
        void this.enterMode(this.mode, this.activeHeroId, this.missionIndex, { skipIntro: true });
      },
      onMuteToggle: () => {
        const muted = this.audio.toggleMute();
        this.hud.toast(muted ? 'Sound muted' : 'Sound on');
        this.refreshPauseMenu();
      },
      onSkipIntro: () => this.intro.skip(),
      onOpenPause: () => this.openPause(),
    };
  }

  // ---------- Save data ----------
  private loadSave(): SaveData {
    const base = defaultSave();
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const cleared = Array.isArray(parsed.cleared) && parsed.cleared.length === 4
        ? parsed.cleared.map((v) => Boolean(v))
        : base.cleared;
      const unlockedHeroes = START_HEROES.slice();
      if (Array.isArray(parsed.unlockedHeroes)) {
        for (const id of parsed.unlockedHeroes) {
          if (typeof id === 'string' && HERO_IDS.includes(id as HeroId) && !unlockedHeroes.includes(id as HeroId)) {
            unlockedHeroes.push(id as HeroId);
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        if (cleared[i] && i < UNLOCK_BY_MISSION.length) {
          const hero = UNLOCK_BY_MISSION[i];
          if (!unlockedHeroes.includes(hero)) unlockedHeroes.push(hero);
        }
      }
      const unlockedMissions = clamp(Number(parsed.unlockedMissions) || 0, 0, 3);
      const masterControlUnlocked = Boolean(parsed.masterControlUnlocked) || cleared[3];
      return {
        cleared,
        unlockedMissions,
        unlockedHeroes,
        masterControlUnlocked,
        masterControl: masterControlUnlocked ? Boolean(parsed.masterControl) : false,
      };
    } catch (err) {
      console.warn('[Game] save load failed', err);
      return base;
    }
  }

  private writeSave(): void {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(this.savedForMode));
    } catch (err) {
      console.warn('[Game] save write failed', err);
    }
  }

  private buildMenuState(): MenuState {
    const save = this.savedForMode;
    const missions: MissionCardInfo[] = BOSS_ORDER.map((bossId, index) => ({
      index,
      bossId,
      name: `Mission ${index + 1} · ${ASSETS[bossId].name}`,
      title: BOSS_CONFIGS[bossId].title,
      cleared: save.cleared[index] ?? false,
      unlocked: index <= save.unlockedMissions,
    }));
    const hero = save.unlockedHeroes.includes(this.selectedHero) ? this.selectedHero : 'raj';
    return {
      mode: this.mode,
      heroId: hero,
      missionIndex: Math.min(this.missionIndex, 3),
      unlockedHeroes: save.unlockedHeroes,
      missions,
      masterControlUnlocked: save.masterControlUnlocked,
      masterControl: save.masterControl,
      muted: this.audio.isMuted,
    };
  }

  // ---------- Mode flow ----------
  private enterMenu(): void {
    this.state = 'menu';
    this.introActive = false;
    this.intro.dispose();
    this.bosses.despawn();
    this.enemies.clear(true);
    this.combat.clearCombat();
    this.city.resetPillars();
    this.player.resetForHero('raj', this.city.playerStart.x, this.city.playerStart.z);
    this.hud.hideBossIntro();
    this.hud.hideResult();
    this.hud.showPause(false);
    this.hud.showSpawnMenu(false);
    this.hud.setBoss(null);
    this.hud.setHudVisible(false);
    this.hud.showMenu(this.buildMenuState());
    this.belt.closeWheel();
    this.ctx.setLighting('sunset');
    this.currentLighting = 'sunset';
    this.audio.setAmbienceMode('viewer');
    this.input.flushPresses();
  }

  private async enterMode(
    mode: GameMode,
    heroId: HeroId,
    missionIndex: number,
    options: { skipIntro?: boolean; lighting?: LightingMode } = {},
  ): Promise<void> {
    this.hud.hideMenu();
    this.hud.hideResult();
    this.hud.showPause(false);
    this.hud.showSpawnMenu(false);
    this.hud.hideBossIntro();
    this.intro.dispose();
    this.introActive = false;
    this.bosses.despawn();
    this.enemies.clear(true);
    this.combat.clearCombat();
    this.city.resetPillars();
    this.hitstopMs = 0;
    this.accumulator = 0;
    this.alpha = 0;
    this.comboDisplayTimer = 0;
    this.dpsAccum = 0;
    this.dpsTimer = 0;
    this.dpsValue = 0;
    this.trainingDamageTotal = 0;
    this.missionClearPending = false;
    this.missionClearTimer = 0;
    this.defeatShown = false;
    this.reviveTimer = 0;
    this.pendingAbility = null;
    this.flightTrailActive = false;
    this.vfx.setTrail(0, null);
    this.vfx.setTrail(1, null);
    this.vfx.setTrail(2, null);

    const save = this.savedForMode;
    this.mode = mode;
    this.missionIndex = mode === 'adventure' ? clamp(missionIndex, 0, 3) : 0;
    let hero: HeroId = HERO_IDS.includes(heroId) ? heroId : 'raj';
    let beltUnlocked: HeroId[] = HERO_ORDER.slice();
    let masterUnlocked = true;
    let masterOn = false;

    if (mode === 'adventure') {
      if (this.missionIndex > save.unlockedMissions) this.missionIndex = save.unlockedMissions;
      beltUnlocked = save.unlockedHeroes.slice();
      if (!beltUnlocked.includes(hero)) hero = 'raj';
      masterUnlocked = save.masterControlUnlocked;
      masterOn = save.masterControlUnlocked ? save.masterControl : false;
    } else if (mode === 'sandbox') {
      masterUnlocked = true;
      masterOn = true;
    } else {
      masterUnlocked = true;
      masterOn = true;
    }
    this.activeHeroId = hero;
    this.selectedHero = hero;
    this.belt.configure({ unlocked: beltUnlocked, masterControlUnlocked: masterUnlocked, masterControl: masterOn });
    this.belt.setCurrentHero(hero);
    this.belt.closeWheel();

    this.combat.setTrainingMode(mode === 'training');
    this.combat.resetCooldowns();
    this.combat.resetCombo();
    this.enemies.clear(true);

    const lighting: LightingMode = options.lighting ?? 'sunset';
    this.ctx.setLighting(lighting);
    this.currentLighting = lighting;

    const startX = mode === 'training' ? 0 : this.city.playerStart.x;
    const startZ = mode === 'training' ? 6.5 : this.city.playerStart.z;
    this.player.resetForHero(hero, startX, startZ);
    this.player.invuln = 1.2;
    this.player.setCinematic(false);
    this.springArm.reset();
    this.springArm.setSpec(ASSETS[hero].camera, true);
    this.springArm.yaw = 0;
    this.springArm.pitch = 0.24;
    this.ctx.setShadowFocus(startX, startZ);
    this.input.flushPresses();
    this.input.setMoveAxis(0, 0);

    this.hud.setHudVisible(true);
    this.hud.setBoss(null);
    this.hud.updateBelt(this.belt.getWheelState());
    this.state = 'playing';
    this.pendingAbility = null;

    if (mode === 'adventure') {
      const bossId = BOSS_ORDER[this.missionIndex];
      const config = BOSS_CONFIGS[bossId];
      this.bosses.setDifficultyScale(1);
      this.hud.setObjective(`Mission ${this.missionIndex + 1} · ${ASSETS[bossId].name}`, config.title);
      this.audio.setAmbienceMode('boss');
      const skip = options.skipIntro ?? false;
      await this.bosses.startBoss(bossId, { intro: !skip, x: BOSS_ARENA_POS.x, z: BOSS_ARENA_POS.z });
      if (skip) {
        this.bosses.beginFight();
        this.introActive = false;
        this.hud.toast(`${ASSETS[bossId].name} — ${config.title}`);
      } else {
        this.introActive = true;
        this.intro.start(
          bossId,
          ASSETS[bossId].name,
          'Boss Encounter',
          config.title,
          new THREE.Vector3(BOSS_ARENA_POS.x, 0, BOSS_ARENA_POS.z),
          ASSETS[bossId].height,
        );
        this.belt.closeWheel();
      }
    } else if (mode === 'sandbox') {
      this.hud.setObjective('Sandbox — Golden Temple Plaza', 'M: Spawn & World · T: Master Control · Q: Belt');
      this.audio.setAmbienceMode('sandbox');
      this.bosses.setDifficultyScale(0.85);
      this.hud.toast('Sandbox: press M for Spawn & World');
    } else {
      this.hud.setObjective('Training Grounds', 'Respawning dummy · combo counter · live DPS · rapid ultimate');
      this.audio.setAmbienceMode('training');
      this.enemies.spawnDummy(0, 0);
      this.hud.toast('Training: rapid ultimates enabled');
    }
    this.audio.play('belt', 0.7);
    this.updateHud(false);
  }

  private handleNextMission(): void {
    if (this.mode === 'adventure') {
      if (this.missionIndex < 3) {
        const unlocked = this.savedForMode.unlockedHeroes;
        const hero = unlocked.includes(this.selectedHero) ? this.selectedHero : 'raj';
        void this.enterMode('adventure', hero, this.missionIndex + 1, { skipIntro: false });
      } else {
        void this.enterMode('sandbox', 'avasta', 0, { skipIntro: true });
      }
    } else {
      void this.enterMode(this.mode, this.selectedHero, this.missionIndex, { skipIntro: true });
    }
  }

  private openPause(): void {
    if (this.state !== 'playing' || this.introActive || this.hud.isOverlayOpen('result')) return;
    this.belt.closeWheel();
    this.refreshPauseMenu();
    this.hud.showPause(true, {
      title: this.mode === 'adventure' ? `Mission ${this.missionIndex + 1}` : this.mode === 'sandbox' ? 'SANDBOX' : 'TRAINING',
      sub: `${ASSETS[this.player.heroId].name} · ${this.rendererLabel}`,
      stats: this.pauseStats(),
      masterControlUnlocked: this.belt.masterControlUnlocked,
      masterControl: this.belt.masterControl,
      muted: this.audio.isMuted,
    });
    this.audio.play('ui', 0.6);
    this.input.flushPresses();
  }

  private pauseStats(): { label: string; value: string }[] {
    const p = this.city.getPillarStates();
    return [
      { label: 'Mode', value: this.mode },
      { label: 'Hero', value: ASSETS[this.player.heroId].name },
      { label: 'Pillars broken', value: `${p.broken} / ${p.total}` },
      { label: 'Enemies', value: String(this.enemies.aliveCount) },
      { label: 'Renderer', value: this.rendererLabel },
      { label: 'FPS', value: this.fps.toFixed(0) },
    ];
  }

  private refreshPauseMenu(): void {
    if (!this.hud.isOverlayOpen('pause')) return;
    this.hud.showPause(true, {
      title: this.mode === 'adventure' ? `Mission ${this.missionIndex + 1}` : this.mode === 'sandbox' ? 'SANDBOX' : 'TRAINING',
      sub: `${ASSETS[this.player.heroId].name} · ${this.rendererLabel}`,
      stats: this.pauseStats(),
      masterControlUnlocked: this.belt.masterControlUnlocked,
      masterControl: this.belt.masterControl,
      muted: this.audio.isMuted,
    });
  }

  private resumeFromPause(): void {
    this.hud.showPause(false);
    this.hud.showSpawnMenu(false);
    this.input.flushPresses();
    this.audio.play('ui', 0.6);
  }

  private setSpawnMenu(open: boolean): void {
    if (this.mode !== 'sandbox' || this.state !== 'playing') {
      this.hud.showSpawnMenu(false);
      return;
    }
    this.hud.showSpawnMenu(open);
    if (!open) this.input.flushPresses();
    this.audio.play('ui', 0.5);
  }

  private async handleSpawnMenu(kind: string): Promise<void> {
    if (this.mode !== 'sandbox') return;
    if (kind === 'scout') {
      this.spawnScoutNearPlayer();
    } else if (kind === 'squad') {
      this.enemies.spawnMany(3);
      this.hud.toast('Scout squad incoming');
    } else if (kind === 'dummy') {
      this.enemies.spawnDummy(
        this.player.pos.x + Math.sin(this.player.yaw) * 4,
        this.player.pos.z + Math.cos(this.player.yaw) * 4,
      );
      this.hud.toast('Training dummy spawned');
    } else if (kind === 'asudhama' || kind === 'kaalicharan' || kind === 'vizukama' || kind === 'zohak') {
      await this.bosses.startBoss(kind, { intro: false, x: 0, z: -6 });
      this.bosses.beginFight();
      this.hud.toast(`${ASSETS[kind].name} enters the plaza`);
    }
    this.audio.play('belt', 0.5);
  }

  private spawnScoutNearPlayer(): void {
    const x = clamp(this.player.pos.x + Math.sin(this.player.yaw) * 6, -18, 18);
    const z = clamp(this.player.pos.z + Math.cos(this.player.yaw) * 6, -18, 18);
    const spawned = this.enemies.spawn(x, z);
    if (!spawned) this.hud.toast('Squad limit reached', true);
  }

  private clearEnemies(): void {
    this.enemies.clear(true);
    this.bosses.despawn();
    this.hud.setBoss(null);
    this.hud.toast('Area cleared');
  }

  private setLighting(mode: LightingMode): void {
    if (mode !== 'sunset' && mode !== 'day' && mode !== 'night') return;
    this.currentLighting = mode;
    this.ctx.setLighting(mode);
    this.hud.toast(`Lighting: ${mode}`);
    this.audio.play('ui', 0.4);
  }

  private queueAbility(slot: MoveSlot): void {
    if (this.state !== 'playing' || this.introActive) return;
    if (this.belt.open) return;
    this.pendingAbility = slot;
  }

  private spendEnergy(amount: number): boolean {
    if (this.mode === 'training') return true;
    return this.belt.spendEnergy(amount);
  }

  private onMasterControlChanged(on: boolean): void {
    if (this.mode === 'adventure' && this.belt.masterControlUnlocked) {
      this.savedForMode.masterControl = on;
      this.writeSave();
    }
    this.refreshPauseMenu();
    void on;
  }

  // ---------- Player callbacks ----------
  private onPlayerJump(pos: THREE.Vector3, isDouble: boolean): void {
    this.audio.play('jump', isDouble ? 0.75 : 0.5);
    if (isDouble) {
      this.vfx.spawnShockwave(pos, 0x5fd8ff, 1.5, 0.3, 0, 0.2);
      this.vfx.spawnParticles(pos, 0x5fd8ff, 8, 4.5, 0.35, 0.4);
    }
  }

  private onPlayerLand(pos: THREE.Vector3, impact: number): void {
    this.audio.play('land', clamp(impact / 14, 0.3, 1));
    this.vfx.spawnShockwave(pos, 0xd8b98a, 0.9 + Math.min(1.6, impact * 0.06), 0.22, 0, 0.2);
    if (impact > 10) this.vfx.addShake(0.16, 0, 0);
  }

  private onPlayerDash(kind: string, pos: THREE.Vector3, dir: THREE.Vector3, duration: number): void {
    const color = MOVESETS[this.player.heroId].moves.attack1.color;
    this.audio.play('dash', 0.75);
    this.vfx.spawnShockwave(pos, color, 1.7, 0.3, 0, 0.25);
    this.vfx.spawnParticles(pos, color, 10, 4.8, 0.34, 0.5, dir);
    void kind;
    const root = this.player.getRoot();
    if (root) this.vfx.setTrail(0, root, color, 0.2, new THREE.Vector3(0, 1.0, 0));
    this.dashTrailTimer = duration + 0.1;
  }

  private onPlayerFormChange(scale: number): void {
    const color = MOVESETS[this.player.heroId].moves.attack1.color;
    this.audio.play('transform', 0.8);
    this.vfx.spawnTransformFlash(this.player.pos, color);
    this.vfx.addShake(0.4, 0, 0);
    const mult = scale > 1.2 ? 1.32 : scale < 0.8 ? 0.82 : 1;
    this.springArm.targetDistance = this.springArm.baseDistance * mult;
    this.springArm.targetFov = this.springArm.baseFov + (scale > 1.2 ? 4 : scale < 0.8 ? -2 : 0);
    this.hud.toast(scale > 1.2 ? 'Makad Singh: Giant Form' : 'Makad Singh: Mini Form');
  }

  private onPlayerFlightChange(active: boolean): void {
    this.audio.play(active ? 'dash' : 'land', 0.7);
    this.vfx.spawnShockwave(this.player.pos, 0x6fd8ff, 2.4, 0.4, 0, 0.3);
    this.hud.toast(active ? 'Kaka: Flight engaged — Space ascend, Shift descend' : 'Kaka: Flight disengaged');
  }

  private onPlayerDeath(): void {
    this.audio.play('defeat', 0.9);
    this.vfx.addShake(0.6, 0, 0);
    this.belt.closeWheel();
    if (this.mode !== 'adventure') this.reviveTimer = 1.6;
  }

  private onCameraSpec(id: HeroId): void {
    const cam = ASSETS[id].camera;
    this.springArm.setSpec({ distance: cam.distance, height: cam.height, fov: cam.fov }, false);
    this.springArm.reset();
  }

  private onPlayerTransform(oldId: HeroId, newId: HeroId, pos: THREE.Vector3): void {
    const color = MOVESETS[newId].moves.attack1.color;
    this.vfx.spawnTransformFlash(pos, color);
    this.audio.play('transform', 1);
    this.vfx.addShake(0.35, 0, 0);
    const root = this.player.getRoot();
    if (root) this.vfx.setTrail(0, root, color, 0.18, new THREE.Vector3(0, 1.0, 0));
    this.dashTrailTimer = 0.45;
    const moveName = getMoveset(newId).moves.attack1.name;
    this.hud.toast(`${ASSETS[newId].name}${oldId === newId ? '' : ' — ' + moveName}`);
    this.belt.setCurrentHero(newId);
    this.activeHeroId = newId;
    this.comboDisplayTimer = 2.4;
  }

  private onDamageNumber(pos: THREE.Vector3, amount: number, crit: boolean, isPlayer: boolean, weakness: boolean): void {
    this.hud.spawnDamageNumber(pos, amount, crit, isPlayer, weakness);
    if (!isPlayer) {
      this.comboDisplayTimer = 2.4;
      this.dpsAccum += amount;
      this.trainingDamageTotal += amount;
    }
  }

  private onEnemyKilled(_target: Damageable): void {
    // Combat hooks already play the defeat cue; mission progression flows through the boss manager.
  }

  private onBossPhaseChange(id: BossId, phase: number): void {
    this.hud.toast(`${ASSETS[id].name} enters Phase ${phase}`, true);
    this.audio.play('roar', 0.8);
    this.vfx.addShake(0.6, 0, 0);
  }

  private onBossDefeated(id: BossId): void {
    if (this.mode !== 'adventure') {
      this.hud.toast(`${ASSETS[id].name} defeated!`);
      this.audio.play('victory', 0.8);
      return;
    }
    if (this.missionClearPending) return;
    this.missionClearPending = true;
    this.missionClearTimer = 1.8;
    this.audio.play('victory', 1);
    this.hud.toast(`${ASSETS[id].name} defeated!`);
  }

  private completeMission(): void {
    const save = this.savedForMode;
    const idx = this.missionIndex;
    save.cleared[idx] = true;
    const unlockHero = UNLOCK_BY_MISSION[idx];
    let reward = `Unlocked hero: ${ASSETS[unlockHero].name}`;
    if (!save.unlockedHeroes.includes(unlockHero)) save.unlockedHeroes.push(unlockHero);
    save.unlockedMissions = Math.max(save.unlockedMissions, Math.min(3, idx + 1));
    if (idx === 3) {
      save.masterControlUnlocked = true;
      reward = 'Master Control unlocked — all 8 heroes and free swaps are yours';
    }
    this.writeSave();
    this.state = 'result';
    this.belt.closeWheel();
    this.bosses.despawn();
    this.enemies.clear(true);
    this.combat.clearCombat();
    this.hud.showResult(
      'victory',
      `${ASSETS[BOSS_ORDER[idx]].name} Defeated`,
      BOSS_CONFIGS[BOSS_ORDER[idx]].title,
      reward,
      idx < 3
        ? [
            { label: 'Next Mission', action: 'next', primary: true },
            { label: 'Main Menu', action: 'menu' },
          ]
        : [
            { label: 'Enter Sandbox', action: 'next', primary: true },
            { label: 'Main Menu', action: 'menu' },
          ],
    );
    this.input.flushPresses();
  }

  private showDefeatResult(): void {
    if (this.defeatShown) return;
    this.defeatShown = true;
    this.state = 'result';
    this.belt.closeWheel();
    this.hud.showResult(
      'defeat',
      'Defeated',
      `${ASSETS[BOSS_ORDER[this.missionIndex]].name} still stands`,
      '',
      [
        { label: 'Retry', action: 'retry', primary: true },
        { label: 'Main Menu', action: 'menu' },
      ],
    );
    this.input.flushPresses();
  }

  // ---------- Debug hooks ----------
  private getStateSnapshot(): Record<string, unknown> {
    return {
      mode: this.mode,
      state: this.state,
      missionIndex: this.missionIndex,
      heroId: this.player?.heroId ?? 'raj',
      x: this.player ? Number(this.player.pos.x.toFixed(2)) : 0,
      y: this.player ? Number(this.player.pos.y.toFixed(2)) : 0,
      z: this.player ? Number(this.player.pos.z.toFixed(2)) : 0,
      vx: this.player ? Number(this.player.velocity.x.toFixed(2)) : 0,
      vy: this.player ? Number(this.player.velocity.y.toFixed(2)) : 0,
      vz: this.player ? Number(this.player.velocity.z.toFixed(2)) : 0,
      hp: this.player?.hp ?? 0,
      grounded: this.player?.grounded ?? false,
      flying: this.player?.flying ?? false,
      formScale: this.player?.formScale ?? 1,
      energy: this.belt?.energy ?? 0,
      masterControl: this.belt?.masterControl ?? false,
      masterControlUnlocked: this.belt?.masterControlUnlocked ?? false,
      beltOpen: this.belt?.open ?? false,
      slowmo: this.belt ? Number(this.belt.slowmo.toFixed(3)) : 1,
      movesCast: this.combat?.totalMovesCast ?? 0,
      ultimateCooldown: this.combat
        ? Number((this.combat.getCooldowns(this.player?.heroId ?? 'raj').find((c) => c.slot === 'ultimate')?.cooldown ?? 0).toFixed(2))
        : 0,
      trainingMode: this.combat?.trainingMode ?? false,
      playerDead: this.player?.dead ?? false,
      vfxActive: this.vfx?.getActiveCounts() ?? null,
      introActive: this.introActive,
      paused: this.hud ? this.hud.isOverlayOpen('pause') : false,
      spawnMenuOpen: this.hud ? this.hud.isOverlayOpen('spawn') : false,
      menuOpen: this.hud ? this.hud.isOverlayOpen('menu') : false,
      resultOpen: this.hud ? this.hud.isOverlayOpen('result') : false,
      combo: this.combat?.getComboCount() ?? 0,
      dps: Number(this.dpsValue.toFixed(1)),
      trainingDamage: this.trainingDamageTotal,
      enemiesAlive: this.enemies?.aliveCount ?? 0,
      pillars: this.city?.getPillarStates() ?? { total: 0, broken: 0, debris: 0 },
      boss: this.bosses?.getBossState() ?? null,
      lighting: this.currentLighting,
      unlockedHeroes: this.mode === 'adventure' ? this.savedForMode.unlockedHeroes.slice() : HERO_ORDER.slice(),
      cleared: this.savedForMode.cleared.slice(),
      renderer: this.rendererLabel,
      fps: Number(this.fps.toFixed(1)),
      frame: this.frameCount,
    };
  }

  private async debugSetMode(mode: string, opts?: Record<string, string | number | boolean>): Promise<void> {
    if (mode !== 'adventure' && mode !== 'sandbox' && mode !== 'training') return;
    const hero = typeof opts?.hero === 'string' ? (opts.hero as HeroId) : this.selectedHero;
    const mission = typeof opts?.mission === 'number' ? opts.mission : this.missionIndex;
    const skipIntro = opts?.skipIntro === true || opts?.intro === false;
    const lighting = typeof opts?.lighting === 'string' ? (opts.lighting as LightingMode) : undefined;
    await this.enterMode(mode, hero, mission, { skipIntro, lighting });
  }

  private async debugStartMission(index: number): Promise<void> {
    await this.enterMode('adventure', this.player?.heroId ?? 'raj', index, { skipIntro: false });
  }

  private async debugSwapHero(id: string): Promise<boolean> {
    if (!HERO_IDS.includes(id as HeroId)) return false;
    return this.belt.requestSwap(id as HeroId);
  }

  private debugSpawnEnemy(kind: string, count = 1): void {
    if (kind === 'dummy') {
      this.enemies.spawnDummy(
        this.player.pos.x + Math.sin(this.player.yaw) * 4,
        this.player.pos.z + Math.cos(this.player.yaw) * 4,
      );
      return;
    }
    if (kind === 'scout') {
      for (let i = 0; i < count; i++) this.spawnScoutNearPlayer();
      return;
    }
    if (kind === 'squad') {
      this.enemies.spawnMany(Math.max(1, count));
      return;
    }
    if (kind === 'asudhama' || kind === 'kaalicharan' || kind === 'vizukama' || kind === 'zohak') {
      void this.bosses.startBoss(kind, { intro: false, x: 0, z: -6 }).then(() => this.bosses.beginFight());
    }
  }

  private vramSnapshot(): {
    geometries: number;
    textures: number;
    registryGeometries: number;
    registryTextures: number;
    calls: number;
    triangles: number;
  } {
    const info = this.ctx.renderer.info;
    const reg = this.loader.getRegistryStats();
    return {
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      registryGeometries: reg.geometries,
      registryTextures: reg.textures,
      calls: info.render.calls,
      triangles: info.render.triangles,
    };
  }

  // ---------- Frame loop ----------
  private frame(): void {
    this.timer.update();
    const dtRaw = clampDelta(this.timer.getDelta());
    const dtReal = Number.isFinite(dtRaw) ? dtRaw : FIXED_STEP;
    this.frameCount += 1;
    const frameMs = dtReal * 1000;
    this.frameMsAvg = this.frameMsAvg * 0.92 + frameMs * 0.08;
    this.fps = this.frameMsAvg > 0 ? 1000 / this.frameMsAvg : 60;

    if (this.state === 'menu') {
      this.menuTime += dtReal;
      this.player.menuIdle(dtReal);
      const radius = 19;
      this.ctx.camera.position.set(Math.sin(this.menuTime * 0.09) * radius, 8.2, Math.cos(this.menuTime * 0.09) * radius + 1.5);
      this.ctx.camera.lookAt(0, 3.4, -7.5);
      this.ctx.camera.updateMatrixWorld();
      this.ctx.setShadowFocus(0, -4);
      this.city.updateLods(this.ctx.camera);
      this.vfx.update(dtReal);
      this.ctx.render();
      return;
    }

    this.handleRealtimeInput();

    const overlaysPaused =
      this.hud.isOverlayOpen('pause') || this.hud.isOverlayOpen('spawn') || this.hud.isOverlayOpen('result');

    if (this.introActive) {
      if (
        this.input.takePressed('jump') ||
        this.input.takePressed('confirm') ||
        this.input.takePressed('attack1') ||
        this.input.takePressed('pause')
      ) {
        this.intro.skip();
      }
      this.bosses.fixedUpdate(dtReal, this.player.pos, false);
      this.city.update(dtReal);
      this.hudTimer += dtReal;
      if (this.hudTimer > 0.08) {
        this.hudTimer = 0;
        this.updateHud(false);
      }
      const boss = this.bosses.active;
      if (boss) this.ctx.setShadowFocus(boss.pos.x, boss.pos.z);
      this.renderFeet.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
      this.springArm.update(dtReal, this.renderFeet, this.input, false);
      this.springArm.applyToCamera();
      this.intro.update(dtReal, this.ctx.camera);
      this.vfx.update(dtReal);
      this.player.syncRender(1);
      this.enemies.syncRender(1, this.ctx.camera.position, this.ctx.camera);
      this.bosses.syncRender(1);
      this.combat.syncRender(1);
      this.hud.updateDamageNumbers(this.ctx.camera, dtReal);
      this.ctx.camera.updateMatrixWorld();
      this.city.updateLods(this.ctx.camera);
      this.ctx.render();
      return;
    }

    if (!overlaysPaused && this.hitstopMs > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - dtReal * 1000);
    } else if (!overlaysPaused) {
      const scale = this.belt.slowmo;
      this.accumulator += dtReal * scale;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < 5) {
        this.fixedStep(FIXED_STEP);
        this.accumulator -= FIXED_STEP;
        steps += 1;
      }
      if (steps === 5) this.accumulator = 0;
      this.alpha = clamp(this.accumulator / FIXED_STEP, 0, 1);
    } else if (this.input.takePressed('confirm') && this.hud.isOverlayOpen('pause')) {
      this.resumeFromPause();
    }

    this.springArm.update(dtReal, this.interpolatedFeet(), this.input, !overlaysPaused && this.state === 'playing');
    this.player.syncRender(this.alpha);
    this.enemies.syncRender(this.alpha, this.ctx.camera.position, this.ctx.camera);
    this.bosses.syncRender(this.alpha);
    this.combat.syncRender(this.alpha);
    this.springArm.applyToCamera();
    this.ctx.setShadowFocus(this.player.pos.x, this.player.pos.z);
    this.vfx.update(overlaysPaused ? dtReal * 0.25 : dtReal, this.ctx.camera);
    this.updateTrails(dtReal);
    this.city.update(dtReal);
    this.hud.updateDamageNumbers(this.ctx.camera, dtReal);
    this.ctx.camera.updateMatrixWorld();
    this.city.updateLods(this.ctx.camera);

    this.hudTimer += dtReal;
    if (this.hudTimer > 0.08) {
      this.hudTimer = 0;
      this.updateHud(true);
    }
    if (this.belt.open) this.hud.updateBelt(this.belt.getWheelState());

    this.ctx.render();
  }

  private interpolatedFeet(): THREE.Vector3 {
    const a = clamp(this.alpha, 0, 1);
    this.renderFeet.set(
      lerp(this.player.prevPos.x, this.player.pos.x, a),
      lerp(this.player.prevPos.y, this.player.pos.y, a),
      lerp(this.player.prevPos.z, this.player.pos.z, a),
    );
    return this.renderFeet;
  }

  private handleRealtimeInput(): void {
    if (this.state !== 'playing') return;
    if (this.input.takePressed('pause')) {
      if (this.belt.open) {
        this.belt.closeWheel();
      } else if (this.hud.isOverlayOpen('spawn')) {
        this.setSpawnMenu(false);
      } else if (this.hud.isOverlayOpen('pause')) {
        this.resumeFromPause();
      } else if (!this.hud.isOverlayOpen('result')) {
        this.openPause();
      }
    }
    if (this.input.takePressed('menu') && !this.hud.isOverlayOpen('pause') && !this.hud.isOverlayOpen('result')) {
      if (this.mode === 'sandbox') {
        this.setSpawnMenu(!this.hud.isOverlayOpen('spawn'));
      } else {
        this.hud.toast('Spawn & World menu is available in Sandbox', true);
      }
    }
    if (this.hud.isOverlayOpen('pause') || this.hud.isOverlayOpen('spawn')) {
      this.input.consumeLook();
    }
  }

  private fixedStep(dt: number): void {
    if (this.state !== 'playing') return;
    this.rebuildTargets();

    // ----- Belt & global actions -----
    if (this.input.takePressed('belt')) {
      this.belt.toggleWheel();
    }
    if (this.belt.open) {
      if (this.input.takePressed('left') || this.input.takePressed('back')) this.belt.cycle(-1);
      if (this.input.takePressed('right') || this.input.takePressed('forward')) this.belt.cycle(1);
      if (this.input.takePressed('confirm')) this.belt.confirmSelection();
    } else {
      if (this.input.takePressed('quickSwap')) this.belt.quickSwap();
      if (this.input.takePressed('masterControl')) this.belt.toggleMasterControl();
      if (!this.player.dead) {
        if (this.pendingAbility) {
          const slot = this.pendingAbility;
          this.pendingAbility = null;
          this.combat.tryPlayerMove(slot);
        }
        if (this.input.takePressed('attack1')) this.combat.tryPlayerMove('attack1');
        if (this.input.takePressed('attack2')) this.combat.tryPlayerMove('attack2');
        if (this.input.takePressed('special')) this.combat.tryPlayerMove('special');
        if (this.input.takePressed('ultimate')) this.combat.tryPlayerMove('ultimate');
      } else {
        this.input.takePressed('attack1');
        this.input.takePressed('attack2');
        this.input.takePressed('special');
        this.input.takePressed('ultimate');
      }
    }
    this.belt.update(dt, !this.player.dead);

    this.rebuildTargets();

    // ----- Simulation -----
    this.player.fixedUpdate(dt, this.input);
    this.enemies.fixedUpdate(dt, this.player.pos, !this.player.dead);
    this.bosses.fixedUpdate(dt, this.player.pos, !this.player.dead);
    this.rebuildTargets();
    this.combat.updateFixed(dt);
    this.physics.step();

    // ----- Combo, DPS and timers -----
    if (this.comboDisplayTimer > 0) {
      this.comboDisplayTimer -= dt;
      if (this.comboDisplayTimer <= 0) {
        this.combat.resetCombo();
      }
    }
    this.dpsTimer += dt;
    if (this.dpsTimer >= 1) {
      this.dpsValue = this.dpsAccum / this.dpsTimer;
      this.dpsAccum = 0;
      this.dpsTimer = 0;
    }
    this.activeHeroId = this.player.heroId;

    this.bosses.notifyDefeatedOnce();
    if (this.missionClearPending) {
      this.missionClearTimer -= dt;
      if (this.missionClearTimer <= 0) {
        this.missionClearPending = false;
        if (this.mode === 'adventure' && !this.defeatShown) this.completeMission();
      }
    }

    if (this.player.dead) {
      if (this.mode === 'adventure' && this.player.deadTimer > 1.6 && !this.defeatShown) {
        this.showDefeatResult();
      } else if (this.mode !== 'adventure') {
        this.reviveTimer -= dt;
        if (this.reviveTimer <= 0) {
          this.player.resetForHero(this.activeHeroId, this.city.playerStart.x, this.city.playerStart.z);
          this.player.hp = this.player.maxHp;
          this.belt.configure({
            unlocked: HERO_ORDER.slice(),
            masterControlUnlocked: true,
            masterControl: true,
          });
          this.belt.setCurrentHero(this.activeHeroId);
          this.combat.clearCombat();
          this.hud.toast('Revived at the plaza');
          this.audio.play('transform', 0.7);
        }
      }
    }
  }

  private rebuildTargets(): void {
    this.targetScratch.length = 0;
    this.enemies.appendTargets(this.targetScratch);
    this.bosses.appendTargets(this.targetScratch);
  }

  private updateTrails(dtReal: number): void {
    if (this.dashTrailTimer > 0) {
      this.dashTrailTimer -= dtReal;
      if (this.dashTrailTimer <= 0) {
        this.vfx.setTrail(0, null);
        this.vfx.setTrail(2, null);
      }
    }
    const flying = this.player.flying && !this.player.dead;
    if (flying !== this.flightTrailActive) {
      this.flightTrailActive = flying;
      const root = this.player.getRoot();
      if (flying && root) {
        this.vfx.setTrail(1, root, MOVESETS[this.player.heroId].moves.attack1.color, 0.24, new THREE.Vector3(0, 0.95, 0));
      } else {
        this.vfx.setTrail(1, null);
      }
    }
  }

  private updateHud(radar: boolean): void {
    const heroId = this.player.heroId;
    this.hud.updateHero({
      heroId,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      energy: this.belt.energy,
      maxEnergy: 100,
      masterControl: this.belt.masterControl,
      masterControlUnlocked: this.belt.masterControlUnlocked,
      flying: this.player.flying,
      formScale: this.player.formScale,
      inWater: this.player.inWater,
    });
    this.hud.updateCooldowns(this.combat.getCooldowns(heroId), heroId, this.belt.energy);
    const bossState = this.bosses.getBossState();
    if (bossState && bossState.active && !bossState.dead) {
      this.hud.setBoss({
        id: bossState.id as BossId,
        name: bossState.name,
        hp: bossState.hp,
        maxHp: bossState.maxHp,
        phase: bossState.phase,
        weakness: ASSETS[bossState.id as BossId].weakness,
      });
    } else {
      this.hud.setBoss(null);
    }
    this.hud.setCombo(this.combat.getComboCount(), this.mode === 'training' || this.combat.getComboCount() > 1, this.dpsValue);
    this.hud.updateBelt(this.belt.getWheelState());
    if (radar) {
      this.radarEnemies.length = 0;
      for (const e of this.enemies.enemies) {
        if (!e.active) continue;
        this.radarEnemies.push({ x: e.pos.x, z: e.pos.z, alive: e.alive });
      }
      const dummy = this.enemies.getDummyRadar();
      if (dummy) this.radarEnemies.push(dummy);
      const boss = this.bosses.active;
      if (boss && boss.alive) {
        if (!this.bossRadar) this.bossRadar = { x: 0, z: 0, alive: true };
        this.bossRadar.x = boss.pos.x;
        this.bossRadar.z = boss.pos.z;
        this.bossRadar.alive = true;
      } else if (this.bossRadar) {
        this.bossRadar.alive = false;
      }
      this.radarPillars.length = 0;
      for (const p of this.city.getPillarViews()) {
        this.radarPillars.push({ x: p.x, z: p.z, broken: p.broken });
      }
      this.hud.updateRadar(
        1 / RADAR_RATE,
        this.player.pos.x,
        this.player.pos.z,
        this.player.yaw,
        this.radarEnemies,
        this.bossRadar,
        this.radarPillars,
        this.city.footprints,
      );
    }
  }
}
