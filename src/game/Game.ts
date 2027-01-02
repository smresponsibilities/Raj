import * as THREE from 'three/webgpu';
import { playable_heroes } from '../../raj_v8_ultimate_all_in_one_pack/specs/MOVES_AND_TRANSFORMATIONS_ALL_5_MOVIES.json';
import { ASSETS, BOSS_IDS, HERO_IDS, type BossId, type HeroId } from '../assets/manifest';
import { AssetLoader, type CharacterInstance } from '../engine/AssetLoader';
import {
  applyAutomationMaterialFallback,
  createRenderContext,
  detectAutomation,
  type LightingMode,
  type RenderContext,
} from '../engine/RendererSetup';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { InputController, type GameAction } from '../engine/InputController';
import { SpringArm } from '../engine/SpringArm';
import { buildMysticCity, type CityWorldHandle } from '../world/MysticCityBuilder';
import { PlayerController } from '../player/PlayerController';
import { BeltSystem } from '../player/BeltSystem';
import { VfxManager } from '../vfx/VfxManager';
import { softParticlesEnabled } from '../vfx/softParticleRules';
import { CombatSystem, type Damageable } from '../combat/CombatSystem';
import { EnemyManager } from '../enemies/EnemyManager';
import { BossManager, BOSS_CONFIGS, BOSS_ORDER } from '../bosses/BossManager';
import { BossIntroDirector } from '../cinematics/BossIntroDirector';
import { AudioEngine } from '../audio/AudioEngine';
import { Hud, type GameMode, type HudCallbacks, type MenuState, type MissionCardInfo } from '../ui/Hud';
import { HERO_ORDER, MOVESETS, getMoveset } from '../combat/Movesets';
import type { MoveSlot, MoveSpec } from '../combat/CombatTypes';
import { FIXED_STEP, MAX_FRAME_DELTA, clamp, dampAngle, lerp } from '../engine/MathUtil';
import type { GameDebugApi } from '../types/debug';
import {
  START_HEROES,
  UNLOCK_BY_MISSION,
  SaveManager,
  defaultSaveData,
  type GameSettings,
  type GraphicsPreset,
  type SaveData,
} from '../state/SaveManager';
import { WeatherSystem } from '../world/WeatherSystem';
import { SideQuestManager } from '../world/SideQuestManager';
import { PhotoDirector } from '../camera/PhotoDirector';
import { ClipRecorder, type RecorderState } from '../camera/ClipRecorder';
import { BattleArena } from '../arena/BattleArena';
import type { ArenaTeamSetup, BattleSimState } from '../arena/BattleSim';
import { isWeatherMode, shouldAutoTriggerEclipse, type WeatherMode } from '../world/WeatherRules';
import { isQuestId, type QuestId, type QuestMedal } from '../world/QuestRules';
import {
  ASCENDED_FORMS,
  ascendOrRevert,
  ascendScale,
  isAscendedUnlocked,
} from '../combat/Mahashakti';
import {
  MAHI_RAGE_BANNER_RADIUS,
  MAHI_RAGE_DRAIN,
  MAHI_RAGE_MAX,
  BHASMA_STEAM_INTERVAL,
  bhasmaWaterDrain,
  gainMahiRage,
  isMahiRaging,
  mahiIncomingDamageScale,
  mahiRageDamageScale,
  makadRadiantRadius,
  makadTierFromScale,
  mayurMindControlDuration,
  nagaSwimSpeedMultiplier,
} from '../combat/CanonAvatars';
import {
  AIR_HIT_FOV_KICK,
  LOCK_ON_RANGE,
  PERFECT_DODGE_SLOWMO_MS,
  PERFECT_DODGE_SLOWMO_SCALE,
  ULTIMATE_CINEMATIC_MS,
  selectLockTarget,
} from '../combat/ActionRules';
import { evaluateCombatBudget } from '../engine/SceneBudget';
import { finisherSmearFor } from '../combat/CombatFeel';
import { createChapterArenas, type ChapterArenasHandle } from '../world/ChapterArenas';
import { ChapterDirector } from './ChapterDirector';
import { CHAPTERS, HUB_CAST, RANKED_VILLAINS, chapterForMission, getChapterCodex } from './ChapterData';
import { CHAPTER_IDS, type ChapterId } from './ChapterRules';

const BOSS_ARENA_POS = { x: 0, z: -7.5 };
const RADAR_RATE = 12;
const _cineFocus = new THREE.Vector3();
const _faceLook = new THREE.Vector3();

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
  private chapterArenas!: ChapterArenasHandle;
  private chapterDirector!: ChapterDirector;
  private chapterId: ChapterId = 'chapter-1';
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
  private weather!: WeatherSystem;
  private sideQuests!: SideQuestManager;
  private arena!: BattleArena;
  private readonly photo = new PhotoDirector();
  private clipRecorder!: ClipRecorder;
  private lockReticle!: THREE.Mesh;
  private lockReticleMat!: THREE.MeshBasicMaterial;
  private playerContactShadow!: THREE.Mesh;
  private bossContactShadow!: THREE.Mesh;
  private contactShadowTexture!: THREE.CanvasTexture;
  private lastGroundY = 0;
  private heroInstances = new Map<HeroId, CharacterInstance>();

  private state: 'menu' | 'playing' | 'result' = 'menu';
  private mode: GameMode = 'adventure';
  private missionIndex = 0;
  private selectedHero: HeroId = 'raj';
  private activeHeroId: HeroId = 'raj';
  private currentLighting: LightingMode = 'sunset';
  private currentWeather: WeatherMode = 'clear';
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
  private appliedRendererMode: 'auto' | 'webgl2' = 'auto';
  private resizeObserver: ResizeObserver | null = null;
  private frameCount = 0;
  private fps = 60;
  private frameMsAvg = 16.7;
  private saveManager = new SaveManager();
  private savedForMode: SaveData = defaultSaveData();
  private debugApi: GameDebugApi;

  // V2 runtime state
  private lockTargetId: number | null = null;
  private mahiRage = 0;
  private mahiRaging = false;
  private mahiRageTimer = 0;
  private bhasmaInWater = false;
  private bhasmaSteamTimer = 0;
  private bhasmaDrainTimer = 0;
  private makadRadiationTimer = 0;
  private sonicBoomCooldown = 0;
  private combatSlowmoTimer = 0;
  private ultimateCamTimer = 0;
  private ultimateCamDuration = 0;
  private ultimateCamAngle = 0;
  private transformCineTimer = 0;
  private transformCineDuration = 0.55;
  private audioLoopTimer = 0;
  private snapshotRequested = false;
  private frameCaptureQueue: ((url: string) => void)[] = [];
  private arenaMode = false;
  private arenaUiTimer = 0;
  private arenaAspect916 = false;
  private saveStatsTimer = 0;
  private ascendedActive = false;
  private ascendingLock = false;
  private lastAscendedHero: HeroId = 'raj';
  private nagaInWater = false;
  private airFovTimer = 0;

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
      clearCombat: () => this.combat.clearCombat(),
      captureFrame: () =>
        new Promise<string>((resolve) => {
          this.frameCaptureQueue.push(resolve);
          this.snapshotRequested = true;
        }),
      setLighting: (mode) => this.setLighting(mode as LightingMode),
      setWeather: (mode) => this.setWeather(mode as WeatherMode),
      setAscended: (on) => this.setAscended(on),
      castMove: (slot) => this.debugCastMove(slot),
      lockOn: () => this.cycleLockTarget(),
      vramSnapshot: () => this.vramSnapshot(),
      getTelemetry: () => this.getTelemetry(),
      getCameraState: () => this.getCameraState(),
      probeScreen: (ndcX, ndcY) => {
        try {
          const cam = this.ctx?.camera;
          if (!cam) return [];
          const rc = new THREE.Raycaster();
          rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), cam);
          rc.far = 120;
          return rc
            .intersectObjects(this.ctx.scene.children, true)
            .slice(0, 3)
            .map((h) => ({
              name: h.object.name || h.object.parent?.name || '',
              distance: Number(h.distance.toFixed(2)),
              x: Number(h.point.x.toFixed(2)),
              y: Number(h.point.y.toFixed(2)),
              z: Number(h.point.z.toFixed(2)),
            }));
        } catch {
          return [];
        }
      },
      setCameraOrbit: (yawDeg, pitchDeg) => this.setCameraOrbit(yawDeg, pitchDeg),
      toast: (message) => this.hud?.toast(message),
      banner: (title, sub) => this.hud?.setObjective(title, sub),
      getEnemyStates: () => this.enemies.getStates(),
      getBossState: () => this.bosses.getBossState(),
      getPillars: () => this.city.getPillarStates(),
      getDecals: () => ({
        active: this.vfx.decals.activeCount,
        spawned: this.vfx.decals.buffer.spawnedCount,
        capacity: this.vfx.decals.buffer.capacity,
      }),
      getWeather: () => this.weather.getState(),
      getArenaState: () => this.arena.getState(),
      startBattle: (teamA, teamB) => this.startBattle(teamA, teamB),
      stopBattle: () => this.stopBattle(),
      arenaAction: (action) => this.handleArenaAction(action),
      getQuestState: () => this.sideQuests.getSnapshot(),
      startQuest: (id) => this.startSideQuest(id),
      cancelQuest: () => this.cancelSideQuest(),
      getPhotoState: () => this.photo.getState(),
      getRecorderState: () => this.currentRecorderState(),
      photoAction: (action) => this.handlePhotoAction(action),
      getSettings: () => ({ ...this.saveManager.data.settings }),
      setSetting: (key, value) => this.debugSetSetting(key, value),
      hurtPlayer: (amount) => this.combat.damagePlayer(amount, 'none', 3, 0, 1),
      setGlitchRoll: (roll) => {
        this.belt.random = () => roll;
      },
      arenaFastForward: (seconds) => {
        if (!this.arenaMode) return;
        const steps = Math.min(7200, Math.max(0, Math.floor(seconds * 60)));
        for (let i = 0; i < steps; i++) {
          if (!this.arenaMode || this.arena.getState()?.finished) break;
          this.arena.fixedUpdate(FIXED_STEP);
        }
        const st = this.arena.getState();
        if (st) this.hud.updateArena(st);
      },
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
      setChapter: (id) => {
        if (!CHAPTER_IDS.includes(id as ChapterId)) return false;
        this.setChapterArena(id as ChapterId);
        return true;
      },
      getChapterState: () =>
        this.chapterDirector?.getDebugState({
          heroId: this.player?.heroId ?? 'raj',
          lighting: this.currentLighting,
          eclipse: this.currentWeather === 'eclipse',
          solarRuleEnabled: this.saveManager.data.settings.solarSunlightRule,
        }),
      talkHub: () => {
        const member = this.chapterDirector?.talkToHubCast(this.player.pos.x, this.player.pos.z) ?? null;
        return member ? member.id : null;
      },
      getCodex: () => getChapterCodex(this.chapterId),
      getHubCast: () => HUB_CAST.map((m) => ({ id: m.id, name: m.name, role: m.role, dialogue: [...m.dialogue], codex: m.codex })),
      getVillains: () => RANKED_VILLAINS.map((v) => ({ ...v })),
      getYantraState: () => this.vfx?.getYantraState() ?? null,
    };
  }

  getDebugApi(): GameDebugApi {
    return this.debugApi;
  }

  async init(onProgress?: (label: string, progress: number) => void): Promise<void> {
    const report = (label: string, p: number): void => onProgress?.(label, p);
    const bootSettings = this.saveManager.load().settings;
    this.appliedRendererMode = bootSettings.rendererMode;
    report('Initialising WebGPU renderer…', 0.08);
    this.ctx = await createRenderContext(this.canvas, {
      lighting: 'sunset',
      fov: 58,
      shadowExtent: 28,
      rendererMode: bootSettings.rendererMode,
      resolutionScale: bootSettings.resolutionScale,
    });
    this.rendererLabel = this.ctx.backendLabel;
    this.timer = new THREE.Timer();
    this.loader = new AssetLoader();
    report('Igniting Rapier3D physics…', 0.16);
    this.physics = await PhysicsWorld.create();

    report('Raising the Golden Temple Plaza…', 0.26);
    this.city = await buildMysticCity(this.loader, this.physics);
    this.ctx.scene.add(this.city.group);
    if (detectAutomation()) applyAutomationMaterialFallback(this.city.group);
    this.vfx = new VfxManager(this.ctx.scene);
    this.chapterArenas = createChapterArenas(this.ctx.scene);
    if (detectAutomation()) applyAutomationMaterialFallback(this.chapterArenas.group);
    this.weather = new WeatherSystem(this.ctx.scene, this.ctx, {
      onLightning: (intensity) => {
        this.audio?.play('lightning', intensity);
        this.vfx?.addShake(0.28, 0, 0);
      },
      onWeatherChange: (mode) => this.onWeatherChanged(mode),
    });
    for (const mat of this.city.wetMaterials) this.weather.bindWetMaterial(mat);
    this.buildLockReticle();
    this.buildContactShadows();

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
    this.hud = new Hud(this.hudRoot, this.uiRoot, this.buildHudCallbacks());
    this.hud.setHudVisible(false);
    this.clipRecorder = new ClipRecorder({
      canvas: this.canvas,
      audio: this.audio,
      onState: (state) => this.hud?.setRecorderState(state),
      onWarning: (message) => {
        if (message) this.hud?.toast(message, true);
      },
      onComplete: (clip) => {
        this.hud?.setRecorderState(this.clipRecorder.getState());
        this.hud?.toast(
          `Clip saved (${Math.round(clip.bytes / 1024)} KB · ${(clip.durationMs / 1000).toFixed(1)}s · ${clip.extension.toUpperCase()})`,
        );
        this.audio.play('snapshot', 0.85);
      },
    });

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
        onWaterState: (heroId, inWater) => this.onPlayerWaterState(heroId, inWater),
        onDodge: (pos, dirX, dirZ) => this.onPlayerDodge(pos, dirX, dirZ),
        onGuardStart: (pos) => this.onPlayerGuardStart(pos),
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
        getOutgoingDamageScale: (heroId, slot) => this.getOutgoingDamageScale(heroId, slot),
        getIncomingDamageScale: (heroId) => this.getIncomingDamageScale(heroId),
        onDefenseEnergy: (amount) => { this.belt.energy = Math.min(100, this.belt.energy + amount); },
        onPerfectDodge: () => this.onPerfectDodge(),
        onParry: (x, z, reflected) => this.onParry(x, z, reflected),
        onAirHit: () => this.onAirHit(),
        onUltimateStart: (heroId, move) => this.onUltimateStart(heroId, move),
        onMoveCast: (heroId, slot, move) => this.onPlayerMoveCast(heroId, slot, move),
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
        onEnemyKilled: (target) => this.onEnemyKilled(target),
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
      onAscendChange: (on) => this.onAscendChanged(on),
      onGlitch: (message) => this.onBeltGlitch(message),
      onFormWarning: () => this.onCanonFormWarning(),
      onFormRevert: () => this.onCanonFormRevert(),
    });
    this.selectedHero = 'raj';
    this.belt.configure({ unlocked: this.savedForMode.unlockedHeroes, masterControlUnlocked: false, masterControl: false });
    this.belt.setCurrentHero('raj');

    this.sideQuests = new SideQuestManager({
      assets: this.loader,
      scene: this.ctx.scene,
      city: this.city,
      vfx: this.vfx,
      hooks: {
        onToast: (message, warn) => this.hud.toast(message, warn),
        onSound: (name, intensity) => this.audio.play(name, intensity ?? 1),
        onComplete: (id, medal, score) => this.onSideQuestComplete(id, medal, score),
        onSpawnAmbush: (x, z, count) => this.spawnAmbush(x, z, count),
        countHostilesNear: (x, z, radius) => this.countHostilesNear(x, z, radius),
        onCaptainStrike: (x, z, radius, damage) => {
          this.combat.damagePlayerInRadius(new THREE.Vector3(x, 0, z), radius, damage, 'shadow', 6, 0xb07cff);
        },
        onVillagerRescued: (freed, total) => this.hud.toast(`Villager rescued (${freed}/${total})`),
      },
    });
    await this.sideQuests.init();

    this.arena = new BattleArena({
      assets: this.loader,
      scene: this.ctx.scene,
      vfx: this.vfx,
      hooks: {
        onSound: (name, intensity) => this.audio.play(name, intensity ?? 1),
        onToast: (message, warn) => this.hud.toast(message, warn),
        onDamage: (pos, amount, crit) => this.hud.spawnDamageNumber(pos, amount, crit, false, false),
        onEnd: (winner, names) => this.onArenaEnd(winner, names),
      },
    });

    this.applySettings(this.saveManager.data.settings, false);

    // R14-4: five-film chapter director (canon mechanics + living hub cast codex).
    this.chapterDirector = new ChapterDirector({
      toast: (msg, warn) => this.hud?.toast(msg, warn),
      spawnScouts: (count, label) => {
        if (count <= 0) return;
        this.enemies.spawnMany(count);
        if (label) this.hud?.toast(`${label.replace(/_/g, ' ')} joins the fight`, true);
      },
      petrifyPlayer: (seconds) => {
        this.player.applyChapterCrowdControl('petrify', seconds);
        this.vfx.spawnFlash(this.player.pos, 0xff5a4a, 0.5, 2.2, 0.4, 0.5);
      },
      sleepPlayer: (seconds) => this.player.applyChapterCrowdControl('sleep', seconds),
      spawnYantra: (color) => this.vfx.spawnYantraTransformation(this.player.pos, color),
      bossStagger: (seconds) => this.bosses.staggerActive(seconds),
      damageBoss: (amount) => {
        const boss = this.bosses.active;
        if (boss && boss.alive) {
          boss.takeDamage(amount, 'none', { knockbackX: 0, knockbackZ: 0, stun: 0, crit: false, heavy: false });
        }
      },
      drainEnergy: (amount) => {
        this.belt.energy = Math.max(0, this.belt.energy - amount);
      },
      speakHero: (text) => this.player.speak(text, 1.0),
    });
    this.setChapterArena('chapter-1', true);

    this.audioUnlockHandler = () => this.audio.unlock();
    window.addEventListener('pointerdown', this.audioUnlockHandler, { passive: true });
    window.addEventListener('touchstart', this.audioUnlockHandler, { passive: true });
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

    await this.prewarmShaders(report);
    report('Ready', 1);
    this.debugApi.ready = true;
  }

  /**
   * Async shader pre-warm (r188 `renderer.compileAsync`) across the Mystic City
   * scene, all 8 hero prototypes and the pooled VFX/decal meshes while the loading
   * screen is visible, so the first belt transform or ultimate never stutters.
   */
  private async prewarmShaders(report: (label: string, progress: number) => void): Promise<void> {
    const camera = this.ctx.camera;
    const scene = this.ctx.scene;
    const compile = async (
      object: THREE.Object3D,
      targetScene: THREE.Scene | null,
      label: string,
      base: number,
      span: number,
    ): Promise<void> => {
      report(label, base);
      const onProgress = (ev: ProgressEvent): void => {
        const total = ev.total || 0;
        const frac = total > 0 ? Math.max(0, Math.min(1, ev.loaded / total)) : 1;
        report(label, base + frac * span);
      };
      await this.ctx.compileAsync(object, camera, targetScene, onProgress);
    };
    const compileRevealed = async (root: THREE.Object3D, label: string, base: number, span: number): Promise<void> => {
      const hidden: THREE.Object3D[] = [];
      root.traverse((obj) => {
        if (!obj.visible) {
          hidden.push(obj);
          obj.visible = true;
        }
      });
      await compile(root, scene, label, base, span);
      for (const obj of hidden) obj.visible = false;
    };

    await compile(scene, null, 'Pre-warming Mystic City & sky shaders…', 0.82, 0.05);
    await compileRevealed(this.vfx.group, 'Pre-warming VFX shaders…', 0.87, 0.03);
    await compileRevealed(this.vfx.decals.group, 'Pre-warming decal shaders…', 0.9, 0.02);
    const heroIds = Array.from(this.heroInstances.keys());
    for (let i = 0; i < heroIds.length; i++) {
      const id = heroIds[i];
      const inst = this.heroInstances.get(id);
      if (!inst) continue;
      const root = inst.root;
      const wasVisible = root.visible;
      root.visible = true;
      const base = 0.92 + (i / Math.max(1, heroIds.length)) * 0.06;
      await compile(root, scene, `Pre-warming ${ASSETS[id].name} shaders…`, base, 0.07 / Math.max(1, heroIds.length));
      root.visible = wasVisible;
    }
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
      onSetWeather: (mode) => this.setWeather(mode),
      onStartBattle: (teamA, teamB) => {
        void this.startBattle(teamA, teamB);
      },
      onArenaAction: (action) => this.handleArenaAction(action),
      onArenaExit: () => this.stopBattle(),
      onStartQuest: (id) => this.startSideQuest(id),
      onCancelQuest: () => this.cancelSideQuest(),
      onOpenQuests: () => {
        this.hud.showSettings(false);
        this.hud.openQuests();
        this.audio.play('ui', 0.5);
      },
      onSettingsToggle: (key) => {
        const current = this.saveManager.data.settings;
        this.applySettings({ ...current, [key]: !current[key] }, true);
      },
      onGraphicsPreset: (preset) => {
        this.applySettings({ ...this.saveManager.data.settings, graphicsPreset: preset }, true);
      },
      onRendererMode: (mode) => {
        this.applySettings({ ...this.saveManager.data.settings, rendererMode: mode }, true);
      },
      onResolutionScale: (scale) => {
        this.applySettings({ ...this.saveManager.data.settings, resolutionScale: scale }, true);
      },
      onPhotoAction: (action) => this.handlePhotoAction(action),
    };
  }

  // ---------- Save data ----------
  private loadSave(): SaveData {
    const loaded = this.saveManager.load();
    this.savedForMode = loaded;
    return loaded;
  }

  private writeSave(): void {
    this.saveManager.data = this.savedForMode;
    this.saveManager.write();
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
    this.exitPhotoMode(false);
    this.stopBattleInternal(true);
    this.sideQuests.cancelQuest();
    this.bosses.despawn();
    this.enemies.clear(true);
    this.combat.clearCombat();
    this.city.resetPillars();
    this.clearLock();
    this.resetV2State();
    this.weather.setWeather('clear', true);
    this.currentWeather = 'clear';
    this.player.setAscended(false);
    this.player.resetForHero('raj', this.city.playerStart.x, this.city.playerStart.z);
    this.hud.hideBossIntro();
    this.hud.hideResult();
    this.hud.showPause(false);
    this.hud.showSpawnMenu(false);
    this.hud.showSettings(false);
    this.hud.setOverlay('quests', false);
    this.hud.hideArena();
    this.hud.setQuestTracker(null);
    this.hud.setBoss(null);
    this.hud.setHudVisible(false);
    this.hud.showMenu(this.buildMenuState());
    this.belt.setAscended(false);
    this.belt.closeWheel();
    this.ctx.setLighting('sunset');
    this.currentLighting = 'sunset';
    this.audio.setAmbienceMode('viewer');
    this.audio.stopAllLoops();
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
    this.hud.showSettings(false);
    this.hud.setOverlay('quests', false);
    this.hud.hideArena();
    this.hud.hideBossIntro();
    this.intro.dispose();
    this.introActive = false;
    this.exitPhotoMode(false);
    this.stopBattleInternal(true);
    this.sideQuests.cancelQuest();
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
    this.clearLock();
    this.resetV2State();
    this.weather.setWeather('clear', true);
    this.currentWeather = 'clear';
    this.belt.setAscended(false);
    this.player.setAscended(false);
    this.hud.setQuestTracker(null);
    this.vfx.setTrail(0, null);
    this.vfx.setTrail(1, null);
    this.vfx.setTrail(2, null);
    this.vfx.decals.clear();
    this.vfx.setAscendedAura(false);

    const save = this.savedForMode;
    this.mode = mode;
    this.missionIndex = mode === 'adventure' ? clamp(missionIndex, 0, 3) : 0;
    const chapter: ChapterId = mode === 'adventure' ? chapterForMission(this.missionIndex) : this.chapterId;
    this.setChapterArena(chapter, true);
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
    this.belt.setAscendedUnlocked(isAscendedUnlocked(mode, save.mahashaktiUnlocked));
    this.belt.setCanonOptions({
      cinematicTransform: save.settings.cinematicTransform,
      canonTimer: save.settings.canonTimer,
      canonGlitch: save.settings.canonGlitch,
    });
    this.belt.setCurrentHero(hero);
    this.belt.closeWheel();
    this.combat.setAscended(false);
    this.lastAscendedHero = hero;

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
    this.springArm.setLockFraming(null);
    this.lastGroundY = 0;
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
      { label: 'GPU frame', value: this.ctx.gpuMs !== null ? `${this.ctx.gpuMs.toFixed(1)} ms` : 'n/a' },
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

  // ---------- V2 systems ----------
  private buildLockReticle(): void {
    const geo = new THREE.TorusGeometry(0.85, 0.055, 6, 28);
    this.loader.trackGenerated(geo);
    this.lockReticleMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.loader.trackGenerated(this.lockReticleMat);
    this.lockReticle = new THREE.Mesh(geo, this.lockReticleMat);
    this.lockReticle.name = 'lock_on_reticle';
    this.lockReticle.visible = false;
    this.lockReticle.frustumCulled = false;
    this.ctx.scene.add(this.lockReticle);
  }

  /** Soft contact-shadow blobs under the hero and the active boss so they never look airborne on mobile. */
  private buildContactShadows(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
      g.addColorStop(0.45, 'rgba(0, 0, 0, 0.42)');
      g.addColorStop(0.78, 'rgba(0, 0, 0, 0.14)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    this.contactShadowTexture = new THREE.CanvasTexture(canvas);
    this.loader.trackGenerated(this.contactShadowTexture);
    const geo = new THREE.PlaneGeometry(1, 1);
    this.loader.trackGenerated(geo);
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
      toneMapped: false,
    });
    this.loader.trackGenerated(mat);
    this.playerContactShadow = new THREE.Mesh(geo, mat);
    this.playerContactShadow.name = 'hero_contact_shadow';
    this.playerContactShadow.rotation.x = -Math.PI / 2;
    this.playerContactShadow.renderOrder = 2;
    this.playerContactShadow.frustumCulled = false;
    this.ctx.scene.add(this.playerContactShadow);
    this.bossContactShadow = new THREE.Mesh(geo, mat);
    this.bossContactShadow.name = 'boss_contact_shadow';
    this.bossContactShadow.rotation.x = -Math.PI / 2;
    this.bossContactShadow.renderOrder = 2;
    this.bossContactShadow.frustumCulled = false;
    this.bossContactShadow.visible = false;
    this.ctx.scene.add(this.bossContactShadow);
  }

  private updateContactShadows(): void {
    if (!this.playerContactShadow || !this.player) return;
    if (this.player.grounded) this.lastGroundY = this.player.pos.y;
    const groundY = this.player.grounded ? this.player.pos.y : this.lastGroundY;
    const s = Math.max(0.7, this.player.getCapsuleRadius() * this.player.formScale * 4.6);
    this.playerContactShadow.position.set(this.player.pos.x, groundY + 0.036, this.player.pos.z);
    this.playerContactShadow.scale.set(s, s, 1);
    const boss = this.bosses?.active ?? null;
    const showBoss = !!boss && boss.alive && !boss.dead && boss.instance?.root.visible === true;
    this.bossContactShadow.visible = showBoss;
    if (showBoss && boss) {
      const bs = Math.max(2.0, boss.radius * 3.4);
      this.bossContactShadow.position.set(boss.pos.x, (boss.instance?.root.position.y ?? 0) + 0.038, boss.pos.z);
      this.bossContactShadow.scale.set(bs, bs, 1);
    }
  }

  private resetV2State(): void {
    this.mahiRage = 0;
    this.mahiRaging = false;
    this.mahiRageTimer = 0;
    this.bhasmaInWater = false;
    this.bhasmaSteamTimer = 0;
    this.bhasmaDrainTimer = 0;
    this.makadRadiationTimer = 0;
    this.sonicBoomCooldown = 0;
    this.combatSlowmoTimer = 0;
    this.ultimateCamTimer = 0;
    this.transformCineTimer = 0;
    this.airFovTimer = 0;
    this.nagaInWater = false;
    this.ascendedActive = false;
    this.arenaMode = false;
    this.arenaAspect916 = false;
    this.photo.exit();
    this.hud?.setPhotoMode({ mode: 'off', frozen: false, slowmo: true, aspect916: false, hudHidden: false });
    this.hud?.setAscendedState(false, false, 'Ascend');
    this.vfx?.setAscendedAura(false);
    this.vfx?.setAscendedAuraAnchor(null);
    if (this.lockReticle) this.lockReticle.visible = false;
    this.belt?.setAscended(false);
    this.player?.setAscended(false);
    this.combat?.setAscended(false);
  }

  private onWeatherChanged(mode: WeatherMode): void {
    if (!this.hud) return;
    const label =
      mode === 'clear'
        ? 'Clear skies over Mystic City'
        : mode === 'monsoon'
          ? 'Monsoon Rain — wet stone and rising water'
          : 'Demon Eclipse — crimson sky and lightning';
    this.hud.toast(label, mode === 'eclipse');
  }

  private setWeather(mode: WeatherMode | string): void {
    if (!isWeatherMode(mode)) return;
    this.weather.setWeather(mode);
    this.currentWeather = mode;
    if (mode === 'eclipse') this.weather.pulseLightning(1.1);
    this.audio.play('ui', 0.4);
  }

  private cycleLockTarget(): number | null {
    if (this.state !== 'playing' || this.introActive || this.player.dead || this.arenaMode) return null;
    const candidates: { id: number; x: number; z: number; alive: boolean }[] = [];
    for (const t of this.targetScratch) {
      if (!t.alive) continue;
      candidates.push({ id: t.targetId, x: t.position.x, z: t.position.z, alive: true });
    }
    const nextId = selectLockTarget(candidates, this.player.pos.x, this.player.pos.z, this.lockTargetId, LOCK_ON_RANGE);
    if (nextId === null) {
      this.clearLock();
      this.hud.toast('No target in range');
      return null;
    }
    const target = this.targetScratch.find((t) => t.targetId === nextId) ?? null;
    if (!target) {
      this.clearLock();
      return null;
    }
    this.lockTargetId = nextId;
    this.player.setLockTarget(nextId, target.position.x, target.position.z);
    this.audio.play('ui', 0.5);
    this.hud.toast(`Lock-On: ${target.targetKind === 'boss' ? 'Boss' : target.targetKind === 'dummy' ? 'Dummy' : 'Demon Scout'}`);
    return nextId;
  }

  private clearLock(): void {
    this.lockTargetId = null;
    this.player?.setLockTarget(null);
    this.springArm?.setLockFraming(null);
    if (this.lockReticle) this.lockReticle.visible = false;
  }

  private updateFaceTracking(): void {
    if (!this.player || this.introActive || this.arenaMode) {
      this.player?.setFaceLookTarget(null);
      return;
    }
    if (this.photo.isPhoto) {
      this.player.setFaceLookTarget(this.ctx.camera.position);
      return;
    }
    if (this.lockTargetId !== null) {
      const target = this.targetScratch.find((t) => t.targetId === this.lockTargetId && t.alive);
      if (target) {
        _faceLook.set(target.position.x, target.position.y + target.height * 0.72, target.position.z);
        this.player.setFaceLookTarget(_faceLook);
        return;
      }
    }
    this.player.setFaceLookTarget(null);
  }

  private setChapterArena(id: ChapterId, silent = false): void {
    this.chapterId = id;
    this.chapterArenas?.setChapter(id);
    this.chapterDirector?.setChapter(id);
    if (!silent) this.hud?.toast(CHAPTERS[id].title);
  }

  /** R14-4: drives canon chapter mechanics, solar rule drain and arena landmarks. */
  private updateChapterMechanics(dt: number): void {
    if (!this.chapterDirector || !this.player) return;
    const bossState = this.bosses?.getBossState() ?? null;
    let enemyDistance: number | null = null;
    let enemyAngleDeg: number | null = null;
    for (const t of this.targetScratch) {
      if (!t.alive || t.targetKind === 'dummy') continue;
      const dx = t.position.x - this.player.pos.x;
      const dz = t.position.z - this.player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.01) continue;
      if (enemyDistance === null || d < enemyDistance) {
        enemyDistance = d;
        let rel = Math.atan2(dx, dz) - this.player.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        enemyAngleDeg = (Math.abs(rel) * 180) / Math.PI;
      }
    }
    const ctx = {
      heroId: this.player.heroId,
      heroX: this.player.pos.x,
      heroZ: this.player.pos.z,
      heroInWater: this.player.inWater,
      heroMiniMakad: this.player.heroId === 'makad_singh' && this.player.formScale < 0.7,
      lighting: this.currentLighting,
      eclipse: this.currentWeather === 'eclipse',
      bossId: (bossState?.id ?? null) as BossId | null,
      bossAlive: Boolean(bossState && bossState.active && !bossState.dead),
      bossPhase: bossState?.phase ?? 1,
      bossX: this.bosses?.active?.pos.x ?? 0,
      bossZ: this.bosses?.active?.pos.z ?? -7.5,
      enemyDistance,
      enemyAngleDeg,
      solarRuleEnabled: this.saveManager.data.settings.solarSunlightRule,
      matkaPositions: this.chapterArenas.getMatkaPositions(),
    };
    this.chapterDirector.update(dt, ctx);
    if (this.chapterId === 'chapter-5') {
      const mult = this.chapterDirector.getSolarBeltDrainMultiplier(ctx);
      if (mult > 1) this.belt.energy = Math.max(0, this.belt.energy - 1.4 * (mult - 1) * dt);
    }
    if (this.chapterId === 'chapter-4' && this.player.heroId === 'kaka' && this.player.flying) {
      this.belt.energy = Math.max(0, this.belt.energy - 2.4 * dt);
    }
  }

  private updateLockOn(dtReal: number): void {
    if (this.lockTargetId === null || this.arenaMode) {
      if (this.lockReticle) this.lockReticle.visible = false;
      this.springArm.setLockFraming(null);
      return;
    }
    let target: Damageable | null = null;
    for (const t of this.targetScratch) {
      if (t.targetId === this.lockTargetId && t.alive) {
        target = t;
        break;
      }
    }
    if (!target) {
      const candidates = this.targetScratch
        .filter((t) => t.alive)
        .map((t) => ({ id: t.targetId, x: t.position.x, z: t.position.z, alive: true }));
      const nextId = selectLockTarget(candidates, this.player.pos.x, this.player.pos.z, null, LOCK_ON_RANGE);
      const found = nextId === null ? null : this.targetScratch.find((t) => t.targetId === nextId) ?? null;
      if (!found) {
        this.clearLock();
        return;
      }
      target = found;
      this.lockTargetId = found.targetId;
    }
    this.player.setLockTarget(this.lockTargetId, target.position.x, target.position.z);
    // Smooth boss framing: ease the look point toward the target's chest and
    // pull the camera back slightly without ever tilting top-down.
    this.springArm.setLockFraming({
      x: target.position.x,
      y: target.position.y + Math.max(0.9, target.height * 0.42),
      z: target.position.z,
    });
    const topY = target.position.y + target.height * 0.62;
    this.lockReticle.visible = true;
    this.lockReticle.position.set(target.position.x, topY, target.position.z);
    this.lockReticle.quaternion.copy(this.ctx.camera.quaternion);
    this.lockReticle.scale.setScalar(
      clamp(target.radius / 0.7, 0.85, 2.6) * (1 + Math.sin(this.frameCount * 0.12) * 0.06),
    );
    if (!this.photo.active && !this.introActive) {
      this.springArm.yaw = dampAngle(this.springArm.yaw, this.player.yaw + Math.PI, 6.5, dtReal);
    }
  }

  private getOutgoingDamageScale(heroId: HeroId, slot: MoveSlot): number {
    const base = heroId === 'mahi' ? mahiRageDamageScale(this.mahiRaging) : 1;
    return base * (this.chapterDirector?.getOutgoingDamageScale(heroId, slot) ?? 1);
  }

  private getIncomingDamageScale(heroId: HeroId): number {
    const base = heroId === 'mahi' ? mahiIncomingDamageScale(this.mahiRaging) : 1;
    return base * (this.chapterDirector?.getIncomingDamageScale() ?? 1);
  }

  private updateCanonAvatars(dt: number): void {
    const heroId = this.player.heroId;
    if (heroId === 'mahi') {
      let nearBanner = false;
      for (const b of this.city.crimsonBanners) {
        if (Math.hypot(this.player.pos.x - b.x, this.player.pos.z - b.z) <= MAHI_RAGE_BANNER_RADIUS) {
          nearBanner = true;
          break;
        }
      }
      this.mahiRage = gainMahiRage(this.mahiRage, nearBanner, dt, false);
      if (!this.mahiRaging && this.mahiRage >= MAHI_RAGE_MAX) {
        this.mahiRaging = true;
        this.mahiRageTimer = 12;
        this.hud.toast('Mahi: RED RAGE! +40% smash damage, -15% defense');
        this.audio.play('roar', 0.7);
        this.vfx.spawnTransformFlash(this.player.pos, 0xff3f5c);
      }
      if (this.mahiRaging) {
        this.mahiRageTimer -= dt;
        this.mahiRage = Math.max(0, (this.mahiRageTimer / 12) * MAHI_RAGE_MAX);
        if (this.mahiRageTimer <= 0) {
          this.mahiRaging = false;
          this.mahiRage = 0;
          this.hud.toast('Mahi: Rage subsides');
        }
      }
    } else if (this.mahiRaging || this.mahiRage > 0) {
      this.mahiRaging = false;
      this.mahiRage = 0;
      this.mahiRageTimer = 0;
    }

    if (heroId === 'bhasma' && this.player.inWater) {
      if (!this.bhasmaInWater) {
        this.bhasmaInWater = true;
        this.vfx.spawnSteam(this.player.pos, 22);
        this.hud.toast('Bhasma: water weakness! Steam drain active', true);
        this.audio.play('lightning', 0.3);
      }
      this.bhasmaSteamTimer -= dt;
      if (this.bhasmaSteamTimer <= 0) {
        this.bhasmaSteamTimer = BHASMA_STEAM_INTERVAL;
        this.vfx.spawnSteam(this.player.pos, 6);
      }
      this.bhasmaDrainTimer += dt;
      if (this.bhasmaDrainTimer >= 0.5 && !this.player.dead) {
        const dmg = Math.max(1, Math.round(bhasmaWaterDrain(true, this.bhasmaDrainTimer)));
        this.bhasmaDrainTimer = 0;
        const applied = this.player.applyEnvironmentalDamage(dmg);
        if (applied) {
          this.hud.spawnDamageNumber(this.player.getChestPosition(new THREE.Vector3()), dmg, false, true, false);
        }
      }
    } else if (heroId === 'bhasma') {
      this.bhasmaInWater = false;
      this.bhasmaSteamTimer = 0;
      this.bhasmaDrainTimer = 0;
    }

    if (heroId === 'makad_singh' && !this.player.dead) {
      const tier = makadTierFromScale(this.player.formScale);
      this.makadRadiationTimer -= dt;
      if (this.makadRadiationTimer <= 0) {
        this.makadRadiationTimer = 0.6;
        const radius = makadRadiantRadius(tier);
        this.enemies.applyDotNear(this.player.pos.x, this.player.pos.z, radius, 7, 1.4);
        this.vfx.spawnParticles(this.player.pos, 0xb07cff, 4, 2.2, 0.6, radius * 0.35, undefined, 0.8);
      }
    } else if (this.makadRadiationTimer !== 0) {
      this.makadRadiationTimer = 0;
    }

    if (this.sonicBoomCooldown > 0) this.sonicBoomCooldown = Math.max(0, this.sonicBoomCooldown - dt);
    if (heroId === 'kaka' && this.player.flying && this.input.isDown('sprint')) {
      const speed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
      if (speed > 12.5 && this.sonicBoomCooldown <= 0) {
        this.sonicBoomCooldown = 1.1;
        const fwd = this.player.getFacing(new THREE.Vector3());
        this.vfx.spawnSonicRing(this.player.pos, 0x6fd8ff, fwd);
        this.audio.play('dash', 0.9);
        this.vfx.addShake(0.25, fwd.x, fwd.z);
      }
    }

    if (heroId === 'naga' && this.player.swimming && this.frameCount % 12 === 0) {
      this.vfx.spawnShockwave(this.player.pos, 0x36d6a0, 1.7, 0.4, 0, 0.4);
      this.vfx.spawnParticles(this.player.pos, 0x36d6a0, 5, 2.8, 0.4, 0.4);
    }
  }

  private onPlayerWaterState(heroId: HeroId, inWater: boolean): void {
    if (heroId === 'naga') {
      if (inWater && !this.nagaInWater) {
        this.hud.toast('Naga: Swim mode — 2x speed surge in the Temple Kund');
        this.audio.play('dash', 0.5);
        this.vfx.spawnShockwave(this.player.pos, 0x36d6a0, 2.2, 0.4, 0, 0.4);
      }
      this.nagaInWater = inWater;
    } else if (this.nagaInWater) {
      this.nagaInWater = false;
    }
  }

  private onPlayerDodge(pos: THREE.Vector3, dirX: number, dirZ: number): void {
    this.audio.play('dodge', 0.65);
    this.vfx.spawnShockwave(pos, 0x9be8ff, 1.5, 0.26, 0, 0.3);
    this.vfx.spawnParticles(pos, 0x9be8ff, 8, 4.2, 0.3, 0.5, new THREE.Vector3(dirX, 0, dirZ));
  }

  private onPlayerGuardStart(pos: THREE.Vector3): void {
    this.audio.play('ui', 0.3);
    if (this.player.heroId === 'avasta') {
      this.vfx.spawnGuardShield(pos, 0xffdf70, 2.0);
    }
  }

  private onPerfectDodge(): void {
    this.combatSlowmoTimer = Math.max(this.combatSlowmoTimer, PERFECT_DODGE_SLOWMO_MS / 1000);
    this.hud.toast('Perfect Dodge! Counter-Strike ready');
    this.audio.play('parry', 0.45);
    this.vfx.spawnSonicRing(this.player.pos, 0x8fe9ff);
  }

  private onParry(x: number, z: number, reflected: boolean): void {
    this.combatSlowmoTimer = Math.max(this.combatSlowmoTimer, 0.16);
    this.enemies.staggerNear(x, z, 4.6, 1.2);
    this.bosses.staggerActive(0.95);
    this.chapterDirector?.onPlayerParry(this.player.heroId, true);
    this.sideQuests.parryCaptain();
    this.hud.toast(reflected ? 'Shot reflected! Attack to counter' : 'Perfect parry! Attack to counter');
    this.vfx.addShake(0.45, 0, 0);
  }

  private onAirHit(): void {
    this.hitstopMs = Math.max(this.hitstopMs, 45);
    this.airFovTimer = 0.32;
    this.audio.play('swing', 0.5);
  }

  /** R14-3-T3: finisher smear burst + stepped keyframe snap for canon heavy moves. */
  private onPlayerMoveCast(heroId: HeroId, slot: MoveSlot, move: MoveSpec): void {
    this.chapterDirector?.onPlayerMoveCast(heroId, slot, move.damage, {
      heroMiniMakad: this.player.heroId === 'makad_singh' && this.player.formScale < 0.7,
    });
    const smear = finisherSmearFor(heroId, slot);
    if (!smear) return;
    this.player.currentRig?.triggerKeyframeSnap(smear.snapFps, smear.durationMs / 1000);
    const root = this.player.getRoot();
    if (root) this.vfx.setTrail(0, root, smear.color, 0.16, new THREE.Vector3(0, 1.0, 0));
    this.vfx.spawnSmearBurst(this.player.pos, smear.color, smear.smearScale);
    this.dashTrailTimer = Math.max(this.dashTrailTimer, 0.3);
  }

  private onUltimateStart(heroId: HeroId, move: MoveSpec): void {
    this.ultimateCamTimer = ULTIMATE_CINEMATIC_MS / 1000;
    this.ultimateCamDuration = this.ultimateCamTimer;
    this.ultimateCamAngle = this.frameCount % 2 === 0 ? 1 : -1;
    this.ctx.setBloomBoost(2.3);
    this.vfx.addShake(0.55, 0, 0);
    const form = ASCENDED_FORMS[heroId];
    if (this.ascendedActive) {
      this.hud.toast(`${form.name}: ${move.name}!`);
    }
  }

  private onAscendChanged(on: boolean): void {
    this.ascendedActive = on;
    this.player.setAscended(on);
    this.combat.setAscended(on);
    const heroId = this.player.heroId;
    const form = ASCENDED_FORMS[heroId];
    const root = this.player.getRoot();
    this.vfx.setAscendedAura(on, form.auraColor);
    this.vfx.setAscendedAuraAnchor(on ? root : null);
    this.audio.play('energy', 0.95);
    this.vfx.addShake(on ? 0.55 : 0.25, 0, 0);
    this.vfx.spawnTransformFlash(this.player.pos, form.auraColor);
    const tier = heroId === 'makad_singh' ? this.player.formScale : 1;
    const scale = ascendScale(heroId);
    const mult = clamp(scale * Math.max(1, tier > 1.4 ? 1.6 : 1), 1, 2.6);
    this.springArm.targetDistance = this.springArm.baseDistance * mult;
    this.springArm.targetFov = this.springArm.baseFov + (on ? 4 : 0) + (tier > 1.4 ? 5 : 0);
    this.lastAscendedHero = heroId;
    this.hud.setAscendedState(on, this.belt.ascendedUnlocked, 'Ascended');
    this.hud.toast(on ? `${form.name} — ${form.title}!` : 'Ascended form released');
  }

  private onBeltGlitch(message: string): void {
    this.audio.play('glitch', 0.9);
    this.hud.toast(message, true);
    this.vfx.spawnFlash(this.player.pos, 0xff66cc, 0.5, 2.6, 0.35, 0.3);
    this.vfx.spawnShockwave(this.player.pos, 0xff66cc, 2.8, 0.4, 0, 0.3);
  }

  private onCanonFormWarning(): void {
    this.audio.play('glitch', 0.55);
    this.hud.toast('Canon form timer: 5 seconds before revert!', true);
  }

  private onCanonFormRevert(): void {
    this.audio.play('transform', 0.8);
    this.vfx.spawnTransformFlash(this.player.pos, 0x5fd8ff);
    this.hud.toast('Canon timer expired — reverted to Raj');
  }

  private onSideQuestComplete(id: QuestId, medal: QuestMedal, score: number): void {
    this.savedForMode.questMedals[id] += 1;
    this.writeSave();
    this.audio.play('quest', 0.9);
    this.hud.setQuestTracker(null);
    void medal;
    void score;
  }

  private spawnAmbush(x: number, z: number, count: number): number {
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2;
      const enemy = this.enemies.spawn(x + Math.cos(a) * 3.2, z + Math.sin(a) * 3.2);
      if (enemy) spawned += 1;
    }
    return spawned;
  }

  private countHostilesNear(x: number, z: number, radius: number): number {
    let count = 0;
    for (const e of this.enemies.enemies) {
      if (!e.active || !e.alive || e.controlled) continue;
      if (Math.hypot(e.pos.x - x, e.pos.z - z) <= radius) count += 1;
    }
    const boss = this.bosses.active;
    if (boss && boss.alive && !boss.dead && Math.hypot(boss.pos.x - x, boss.pos.z - z) <= radius) count += 1;
    return count;
  }

  private startSideQuest(id: string): boolean {
    if (!isQuestId(id)) return false;
    if (this.state !== 'playing' || this.introActive || this.arenaMode) return false;
    if (this.photo.isPhoto) this.exitPhotoMode(true);
    this.belt.closeWheel();
    this.hud.showSpawnMenu(false);
    this.hud.showSettings(false);
    // Quest spawn transition: clear stale projectiles before ambush / captain spawns.
    this.combat.clearActiveProjectiles();
    if (id === 'blitz') this.city.resetPillars();
    const ok = this.sideQuests.startQuest(id);
    if (ok) {
      this.audio.play('belt', 0.6);
      this.hud.setQuestTracker(this.sideQuests.getSnapshot());
    } else {
      this.hud.toast('Quest unavailable right now', true);
    }
    return ok;
  }

  private cancelSideQuest(): void {
    this.sideQuests.cancelQuest();
    this.hud.setQuestTracker(null);
    this.hud.toast('Side quest abandoned');
  }

  private async startBattle(teamA: ArenaTeamSetup, teamB: ArenaTeamSetup): Promise<boolean> {
    if (this.state !== 'playing' || this.introActive) return false;
    if (this.photo.isPhoto) this.exitPhotoMode(false);
    this.belt.closeWheel();
    this.hud.showSpawnMenu(false);
    this.hud.showSettings(false);
    this.hud.setOverlay('quests', false);
    this.sideQuests.cancelQuest();
    this.clearLock();
    this.belt.setAscended(false);
    this.ascendedActive = false;
    this.arenaMode = false;
    this.hud.setAscendedState(false, this.belt.ascendedUnlocked, 'Ascend');
    this.vfx.setAscendedAura(false);
    this.bosses.despawn();
    this.enemies.clear(true);
    this.combat.clearCombat();
    this.city.resetPillars();
    this.weather.setWeather('clear', true);
    this.currentWeather = 'clear';
    const ok = await this.arena.start(teamA, teamB);
    if (!ok) {
      this.hud.toast('Arena failed to load fighters', true);
      return false;
    }
    this.arenaMode = true;
    this.arenaAspect916 = false;
    this.player.setCinematic(true);
    const root = this.player.getRoot();
    if (root) root.visible = false;
    const state = this.arena.getState();
    if (state) this.hud.showArena(state.teamNames[0], state.teamNames[1]);
    this.photo.enter('spectator', this.arena.center, 0.5);
    this.hud.setPhotoMode(this.photoStateForHud());
    this.audio.setAmbienceMode('boss');
    this.hud.toast(state ? `VS Battle: ${state.teamNames[0]} vs ${state.teamNames[1]} — Spectator cam active` : 'VS Battle!');
    this.updateHud(false);
    return true;
  }

  private stopBattle(): void {
    this.stopBattleInternal(false);
  }

  private stopBattleInternal(silent: boolean): void {
    const wasArena = this.arenaMode || this.arena.sim !== null;
    if (!wasArena) {
      if (!silent && this.photo.isSpectator) {
        this.photo.exit();
        this.hud.setPhotoMode(this.photoStateForHud());
      }
      return;
    }
    this.arena.stop();
    this.arenaMode = false;
    this.arenaAspect916 = false;
    this.hud.hideArena();
    const root = this.player.getRoot();
    if (root) root.visible = true;
    this.player.setCinematic(false);
    if (this.photo.isSpectator) this.photo.exit();
    this.photo.aspect916 = false;
    this.hud.setPhotoMode(this.photoStateForHud());
    this.audio.stopLoop('wind');
    if (!silent && this.state === 'playing') {
      this.audio.setAmbienceMode(this.mode === 'adventure' ? 'boss' : this.mode === 'training' ? 'training' : 'sandbox');
      this.input.flushPresses();
      this.hud.toast('Arena exited');
    }
  }

  private onArenaEnd(winner: 0 | 1 | null, names: [string, string]): void {
    if (winner === 0 || winner === 1) {
      this.hud.toast(`${names[winner]} wins the VS Battle!`);
    } else {
      this.hud.toast('VS Battle ended in a draw');
    }
    this.audio.play('victory', 0.9);
  }

  private handleArenaAction(action: string): void {
    if (!this.arenaMode) return;
    if (action === 'aspect') {
      this.arenaAspect916 = !this.arenaAspect916;
      this.photo.aspect916 = this.arenaAspect916;
      this.hud.toast(this.arenaAspect916 ? '9:16 Shorts framing ON' : '9:16 framing off');
    } else if (action === 'hud') {
      this.photo.toggleHud();
    } else if (action === 'snapshot') {
      this.snapshotRequested = true;
    }
    this.hud.setPhotoMode(this.photoStateForHud());
  }

  private photoStateForHud(): {
    mode: 'off' | 'photo' | 'spectator';
    frozen: boolean;
    slowmo: boolean;
    aspect916: boolean;
    hudHidden: boolean;
  } {
    const active = this.photo.active;
    return {
      mode: this.photo.mode,
      frozen: this.photo.frozen,
      slowmo: this.photo.slowmo,
      aspect916: this.arenaMode ? this.arenaAspect916 : active && this.photo.aspect916,
      hudHidden: active && this.photo.hudHidden,
    };
  }

  private togglePhotoMode(): void {
    if (this.state !== 'playing' || this.introActive) return;
    if (this.arenaMode) {
      this.hud.toast('Exit the Arena before Photo Mode');
      return;
    }
    if (this.photo.isPhoto) {
      this.exitPhotoMode(true);
      return;
    }
    this.hud.showSpawnMenu(false);
    this.hud.showSettings(false);
    this.hud.setOverlay('quests', false);
    this.belt.closeWheel();
    this.photo.enter('photo', this.player.pos, this.player.yaw + Math.PI + 0.5);
    this.input.consumeLook();
    this.hud.setPhotoMode(this.photoStateForHud());
    this.hud.setRecorderState(this.currentRecorderState());
    this.audio.play('snapshot', 0.5);
    this.hud.toast('Photo & 9:16 Shorts Director — freeze, orbit, snapshot, record clip');
  }

  private exitPhotoMode(notify: boolean): void {
    if (this.clipRecorder?.isRecording) this.clipRecorder.stop();
    if (this.photo.isPhoto) {
      this.photo.exit();
      this.hud.setPhotoMode(this.photoStateForHud());
      if (notify) {
        this.input.flushPresses();
        this.hud.toast('Photo mode closed');
      }
    }
  }

  private handlePhotoAction(action: string): void {
    if (this.state !== 'playing') return;
    if (!this.photo.active) return;
    if (action === 'exit') {
      if (this.photo.isSpectator) this.stopBattle();
      else this.exitPhotoMode(true);
      return;
    }
    if (action === 'freeze') {
      const on = this.photo.toggleFreeze();
      this.hud.toast(on ? 'Freeze frame' : 'Live simulation');
    } else if (action === 'slowmo') {
      const on = this.photo.toggleSlowmo();
      this.hud.toast(on ? 'Cinematic 0.2x slow-mo' : 'Slow-mo off');
    } else if (action === 'aspect') {
      if (this.arenaMode) {
        this.handleArenaAction('aspect');
        return;
      }
      const on = this.photo.toggle916();
      this.hud.toast(on ? '9:16 Shorts framing ON' : '9:16 framing off');
    } else if (action === 'hud') {
      this.photo.toggleHud();
    } else if (action === 'reset') {
      this.photo.resetCamera();
    } else if (action === 'snapshot') {
      this.snapshotRequested = true;
    } else if (action === 'record') {
      if (this.clipRecorder.isRecording) {
        this.clipRecorder.stop();
      } else {
        const started = this.clipRecorder.start({ aspect916: this.photo.isPhoto && this.photo.aspect916 });
        if (started) {
          this.hud.toast(
            this.photo.aspect916 ? 'Recording 9:16 Shorts clip — tap Stop Clip to finish' : 'Recording clip — tap Stop Clip to finish',
          );
        }
      }
    } else if (action === 'saveClip') {
      if (!this.clipRecorder.downloadLast()) this.hud.toast('No clip recorded yet', true);
    } else if (action === 'shareClip') {
      void this.clipRecorder.shareLast().then((ok) => {
        if (ok) this.hud.toast('Clip ready to share');
        else this.hud.toast('Record a clip first', true);
      });
    }
    this.hud.setPhotoMode(this.photoStateForHud());
    this.hud.setRecorderState(this.currentRecorderState());
  }

  private currentRecorderState(): RecorderState {
    if (this.clipRecorder) return this.clipRecorder.getState();
    return {
      recording: false,
      paused: false,
      elapsedMs: 0,
      mime: 'video/webm',
      extension: 'webm',
      clips: 0,
      lastBytes: 0,
      lastFilename: '',
      lastDurationMs: 0,
      audioTrack: false,
    };
  }

  private performSnapshot(): void {
    try {
      const url = this.canvas.toDataURL('image/png');
      if (this.frameCaptureQueue.length > 0) {
        const pending = this.frameCaptureQueue.splice(0);
        for (const resolve of pending) resolve(url);
        return;
      }
      const comma = url.indexOf(',');
      const bytes = comma >= 0 ? Math.round((url.length - comma - 1) * 0.75) : 0;
      this.photo.noteSnapshot(bytes);
      this.hud.flashSnapshot();
      this.audio.play('snapshot', 0.75);
      const link = document.createElement('a');
      const label = this.photo.isSpectator ? 'arena' : this.photo.aspect916 ? 'shorts-916' : 'photo';
      link.download = `raj-${this.player.heroId}-${label}-${this.photo.snapshots}.png`;
      link.href = url;
      link.click();
      this.hud.toast(`Snapshot saved (${Math.round(bytes / 1024)} KB)`);
    } catch (err) {
      console.warn('[Game] snapshot failed', err);
      if (this.frameCaptureQueue.length > 0) {
        const pending = this.frameCaptureQueue.splice(0);
        for (const resolve of pending) resolve('');
      }
    }
  }

  private applySettings(settings: GameSettings, persist: boolean): void {
    const next: GameSettings = { ...settings };
    const prevRendererMode = this.appliedRendererMode;
    this.appliedRendererMode = next.rendererMode;
    this.saveManager.data.settings = next;
    this.savedForMode.settings = next;
    if (this.belt) {
      this.belt.setCanonOptions({
        cinematicTransform: next.cinematicTransform,
        canonTimer: next.canonTimer,
        canonGlitch: next.canonGlitch,
      });
    }
    if (this.ctx) {
      this.ctx.setQuality(next.graphicsPreset as GraphicsPreset);
      this.ctx.setResolutionScale(next.resolutionScale);
    }
    if (this.vfx && this.ctx) {
      this.vfx.setSoftParticles(softParticlesEnabled(next.graphicsPreset, this.ctx.isTouch));
    }
    if (this.hud) {
      this.hud.applySettings(next);
      this.hud.showSettings(this.hud.isOverlayOpen('settings'), next);
    }
    if (persist) {
      this.writeSave();
      this.audio.play('ui', 0.5);
      if (prevRendererMode !== next.rendererMode && this.ctx) {
        this.hud.toast(
          `Renderer: ${next.rendererMode === 'webgl2' ? 'Compatibility WebGL2' : 'Auto WebGPU'} — reloading…`,
        );
        window.setTimeout(() => window.location.reload(), 700);
      } else {
        this.hud.toast('Settings saved');
      }
    }
  }

  private debugSetSetting(key: string, value: boolean | string): void {
    const cur = this.saveManager.data.settings;
    if (key === 'graphicsPreset' && (value === 'high' || value === 'medium' || value === 'mobile')) {
      this.applySettings({ ...cur, graphicsPreset: value }, true);
    } else if (key === 'rendererMode' && (value === 'auto' || value === 'webgl2')) {
      this.applySettings({ ...cur, rendererMode: value }, true);
    } else if (key === 'resolutionScale' && (value === '0.75' || value === '1.0' || value === 'native')) {
      this.applySettings({ ...cur, resolutionScale: value }, true);
    } else if ((key === 'cinematicTransform' || key === 'canonTimer' || key === 'canonGlitch' || key === 'solarSunlightRule') && typeof value === 'boolean') {
      const patch: Partial<GameSettings> = {};
      patch[key] = value;
      this.applySettings({ ...cur, ...patch }, true);
    }
  }

  private debugCastMove(slot: string): boolean {
    if (slot !== 'attack1' && slot !== 'attack2' && slot !== 'special' && slot !== 'ultimate') return false;
    if (this.state !== 'playing' || this.arenaMode) return false;
    return this.combat.tryPlayerMove(slot as MoveSlot);
  }

  private setAscended(on: boolean): boolean {
    if (this.state !== 'playing' || this.introActive || this.arenaMode) return false;
    return this.belt.setAscended(on);
  }

  private setCameraOrbit(yawDeg: number, pitchDeg: number): void {
    if (!this.springArm) return;
    this.springArm.yaw = (yawDeg * Math.PI) / 180;
    this.springArm.pitch = clamp((pitchDeg * Math.PI) / 180, this.springArm.minPitch, this.springArm.maxPitch);
  }

  private getCameraState(): {
    pitchDeg: number;
    paramPitchDeg: number;
    yaw: number;
    fov: number;
    distance: number;
    position: [number, number, number];
    lookTarget: [number, number, number];
    heroFootY: number;
    heroGrounded: boolean;
    heroHeight: number;
    bossFootY: number | null;
    bossActive: boolean;
    bossId: string | null;
    bossPos: [number, number] | null;
  } {
    const cam = this.ctx.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const pitchDeg = (Math.asin(clamp(-dir.y, -1, 1)) * 180) / Math.PI;
    const boss = this.bosses?.active ?? null;
    const heroId = this.player?.heroId ?? 'raj';
    const heroScale = this.player?.formScale ?? 1;
    return {
      pitchDeg: Number(pitchDeg.toFixed(2)),
      paramPitchDeg: Number((((this.springArm?.pitch ?? 0) * 180) / Math.PI).toFixed(2)),
      yaw: Number((this.springArm?.yaw ?? 0).toFixed(3)),
      fov: Number(cam.fov.toFixed(2)),
      distance: Number((this.springArm?.distance ?? 0).toFixed(2)),
      position: [Number(cam.position.x.toFixed(2)), Number(cam.position.y.toFixed(2)), Number(cam.position.z.toFixed(2))],
      lookTarget: [
        Number((this.springArm?.lookTarget.x ?? 0).toFixed(2)),
        Number((this.springArm?.lookTarget.y ?? 0).toFixed(2)),
        Number((this.springArm?.lookTarget.z ?? 0).toFixed(2)),
      ],
      heroFootY: Number((this.player?.pos.y ?? 0).toFixed(3)),
      heroGrounded: this.player?.grounded ?? false,
      heroHeight: Number((ASSETS[heroId].height * heroScale).toFixed(2)),
      bossFootY: boss ? Number((boss.instance?.root.position.y ?? boss.pos.y).toFixed(3)) : null,
      bossActive: !!boss && boss.alive && !boss.dead,
      bossId: boss?.id ?? null,
      bossPos: boss ? [Number(boss.pos.x.toFixed(2)), Number(boss.pos.z.toFixed(2))] : null,
    };
  }

  private getTelemetry(): {
    backend: string;
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    fps: number;
    frameMs: number;
    gpuMs: number | null;
    gpuTimingSupported: boolean;
    pixelRatio: number;
    registryGeometries: number;
    registryTextures: number;
    budget: { pass: boolean; overDrawCalls: number; overTriangles: number; maxDrawCalls: number; maxTriangles: number };
  } {
    const info = this.ctx.renderer.info;
    const reg = this.loader.getRegistryStats();
    const renderInfo = info.render as { drawCalls?: number; calls: number; triangles: number };
    const calls = this.ctx.lastFrameCalls;
    const triangles = renderInfo.triangles;
    const budgetReport = evaluateCombatBudget(calls, triangles);
    return {
      backend: this.rendererLabel,
      // Recorded at the end of the last pipeline.render(): per-frame draw calls,
      // unaffected by PMREM/env renders that happen between frames.
      calls,
      triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      fps: Number(this.fps.toFixed(1)),
      frameMs: Number(this.frameMsAvg.toFixed(2)),
      gpuMs: this.ctx.gpuMs !== null ? Number(this.ctx.gpuMs.toFixed(3)) : null,
      gpuTimingSupported: this.ctx.gpuTimingSupported,
      pixelRatio: Number(this.ctx.renderer.getPixelRatio().toFixed(3)),
      registryGeometries: reg.geometries,
      registryTextures: reg.textures,
      budget: {
        pass: budgetReport.pass,
        overDrawCalls: budgetReport.overDrawCalls,
        overTriangles: budgetReport.overTriangles,
        maxDrawCalls: 60,
        maxTriangles: 195000,
      },
    };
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
    this.vfx.spawnEarthSpikes(this.player.pos, color, Math.max(1.6, scale * 1.1), 8);
    this.vfx.addShake(0.4, 0, 0);
    const tier = scale > 1.4 ? 'giant' : scale < 0.7 ? 'mini' : 'normal';
    const asc = this.ascendedActive ? ascendScale('makad_singh') : 1;
    const mult = clamp((tier === 'giant' ? 1.95 : tier === 'mini' ? 0.78 : 1.08) * asc, 0.6, 2.7);
    this.springArm.targetDistance = this.springArm.baseDistance * mult;
    this.springArm.targetFov =
      this.springArm.baseFov + (tier === 'giant' ? 6 : tier === 'mini' ? -3 : 0) + (this.ascendedActive ? 3 : 0);
    this.hud.toast(
      tier === 'giant'
        ? 'Makad Singh: Giant Form (4.2m)'
        : tier === 'mini'
          ? 'Makad Singh: Mini Form (0.65m)'
          : 'Makad Singh: Normal Form (1.9m)',
    );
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
    const moveName = (this.ascendedActive ? this.combat.getCooldowns(newId)[0]?.name : getMoveset(newId).moves.attack1.name) ?? getMoveset(newId).moves.attack1.name;
    const cinematic = this.belt.cinematicTransform && this.belt.lastSwapMode === 'wheel' && !this.arenaMode;
    const callout = cinematic ? playable_heroes[newId].catchphrase : moveName;
    this.hud.toast(`${ASSETS[newId].name}${oldId === newId ? '' : ' — ' + callout}`);
    this.player.speak(callout, cinematic ? 1.15 : 0.7);
    this.chapterDirector?.onTransformation(newId, color, callout);
    this.belt.setCurrentHero(newId);
    this.activeHeroId = newId;
    this.comboDisplayTimer = 2.4;

    // Cinematic transformation: belt push-in + energy shell + ground shockwave (instant quick-swap skips it).
    if (cinematic) {
      this.transformCineDuration = 0.55;
      this.transformCineTimer = this.transformCineDuration;
      this.vfx.spawnShockwave(pos, color, 4.6, 0.5, 0, 0.5);
      this.vfx.spawnShockwave(pos, 0xffffff, 3.0, 0.45, 0.08, 0.3);
      this.vfx.spawnParticles(pos, color, 20, 6.5, 0.55, 1.1);
      this.audio.play('belt', 0.85);
    }
    if (this.ascendedActive) {
      const form = ASCENDED_FORMS[newId];
      const rootNow = this.player.getRoot();
      this.vfx.setAscendedAura(true, form.auraColor);
      this.vfx.setAscendedAuraAnchor(rootNow);
      this.combat.setAscended(true);
      this.hud.setAscendedState(true, true, 'Ascended');
      this.springArm.targetDistance = this.springArm.baseDistance * Math.max(1.15, ascendScale(newId));
      this.springArm.targetFov = this.springArm.baseFov + 3;
    } else {
      this.hud.setAscendedState(false, this.belt.ascendedUnlocked, 'Ascend');
    }
    this.lastAscendedHero = newId;
  }

  private onDamageNumber(pos: THREE.Vector3, amount: number, crit: boolean, isPlayer: boolean, weakness: boolean): void {
    this.hud.spawnDamageNumber(pos, amount, crit, isPlayer, weakness);
    if (!isPlayer) {
      this.comboDisplayTimer = 2.4;
      this.dpsAccum += amount;
      this.trainingDamageTotal += amount;
    }
  }

  private onEnemyKilled(target: Damageable): void {
    if (this.mode !== 'adventure' || target.targetKind !== 'enemy' || this.player.dead) return;
    const hp = this.player.hp;
    this.player.hp = Math.min(this.player.maxHp, hp + 0.05 * this.player.maxHp);
    const recovered = Math.ceil(this.player.hp) - Math.ceil(hp);
    if (recovered > 0) this.hud.toast('+' + recovered + ' HP');
  }

  private onBossPhaseChange(id: BossId, phase: number): void {
    this.hud.toast(`${ASSETS[id].name} enters Phase ${phase}`, true);
    this.bosses.active?.rig?.speak(`${ASSETS[id].name} Phase ${phase}`, 1.0);
    this.audio.play('roar', 0.8);
    this.vfx.addShake(0.6, 0, 0);
    if (shouldAutoTriggerEclipse(id, phase)) {
      this.setWeather('eclipse');
      this.weather.pulseLightning(1.2);
      this.hud.toast('Zohak tears the sky — Demon Eclipse!', true);
    }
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
      save.mahashaktiUnlocked = true;
      reward = 'Master Control + Mahashakti Ascended unlocked — press U to ascend!';
      if (!save.unlockedHeroes.includes('avasta')) save.unlockedHeroes.push('avasta');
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
      ascended: this.ascendedActive,
      ascendedUnlocked: this.belt?.ascendedUnlocked ?? false,
      lockTarget: this.lockTargetId,
      dodging: this.player?.isDodging ?? false,
      guarding: this.player?.isGuarding ?? false,
      invulnerable: (this.player?.invuln ?? 0) > 0,
      counterActive: this.player?.counterActive ?? false,
      swimming: this.player?.swimming ?? false,
      hovering: this.player?.hovering ?? false,
      climbing: this.player?.climbing ?? false,
      makadTier: this.player?.makadTier ?? 'normal',
      inWater: this.player?.inWater ?? false,
      mahiRage: Number(this.mahiRage.toFixed(1)),
      mahiRaging: this.mahiRaging,
      weatherMode: this.currentWeather,
      weather: this.weather?.getState() ?? null,
      softParticles: this.vfx?.softParticlesActive ?? false,
      isTouch: this.ctx?.isTouch ?? false,
      decals: this.vfx ? this.vfx.decals.activeCount : 0,
      decalsSpawned: this.vfx ? this.vfx.decals.buffer.spawnedCount : 0,
      photo: this.photo.getState(),
      recorder: this.currentRecorderState(),
      arenaMode: this.arenaMode,
      arena: this.arena?.getState() ?? null,
      quest: this.sideQuests?.getSnapshot() ?? null,
      canon: this.belt
        ? {
            enabled: this.belt.canonTimerEnabled,
            remaining: Number(this.belt.formTimerRemaining.toFixed(2)),
            phase: this.belt.formTimerPhase,
            glitchEnabled: this.belt.canonGlitchEnabled,
            lastGlitch: this.belt.lastGlitch,
          }
        : null,
      settings: this.saveManager.data.settings,
      mahashaktiUnlocked: this.savedForMode.mahashaktiUnlocked,
      bestCombo: this.savedForMode.bestCombo,
      bestDps: this.savedForMode.bestDps,
      simScale: Number(
        Math.min(
          this.belt ? this.belt.slowmo : 1,
          this.photo.active ? this.photo.timeScale : 1,
          this.combatSlowmoTimer > 0 ? PERFECT_DODGE_SLOWMO_SCALE : 1,
        ).toFixed(3),
      ),
    };
  }

  private async debugSetMode(mode: string, opts?: Record<string, string | number | boolean>): Promise<void> {
    if (mode !== 'adventure' && mode !== 'sandbox' && mode !== 'training') return;
    const hero = typeof opts?.hero === 'string' ? (opts.hero as HeroId) : this.selectedHero;
    const mission = typeof opts?.mission === 'number' ? opts.mission : this.missionIndex;
    const skipIntro = opts?.skipIntro === true || opts?.intro === false;
    const lighting = typeof opts?.lighting === 'string' ? (opts.lighting as LightingMode) : undefined;
    await this.enterMode(mode, hero, mission, { skipIntro, lighting });
    if (typeof opts?.weather === 'string') this.setWeather(opts.weather);
    if (opts?.ascended === true) this.setAscended(true);
    if (typeof opts?.quest === 'string') this.startSideQuest(opts.quest);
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
    const renderInfo = info.render as { drawCalls?: number; calls: number; triangles: number };
    return {
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      registryGeometries: reg.geometries,
      registryTextures: reg.textures,
      calls: this.ctx.lastFrameCalls,
      triangles: renderInfo.triangles,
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

    // Real-time V2 timers (slow-mo windows, FOV kick, camera cinematics).
    if (this.combatSlowmoTimer > 0) this.combatSlowmoTimer = Math.max(0, this.combatSlowmoTimer - dtReal);
    if (this.airFovTimer > 0) {
      this.airFovTimer = Math.max(0, this.airFovTimer - dtReal);
      this.springArm.targetFov = this.springArm.baseFov + AIR_HIT_FOV_KICK * (this.airFovTimer / 0.32);
    }
    if (this.transformCineTimer > 0) this.transformCineTimer = Math.max(0, this.transformCineTimer - dtReal);
    if (this.ultimateCamTimer > 0) {
      this.ultimateCamTimer = Math.max(0, this.ultimateCamTimer - dtReal);
      if (this.ultimateCamTimer <= 0) this.ctx.setBloomBoost(1);
    }

    if (this.state === 'menu') {
      this.menuTime += dtReal;
      this.player.menuIdle(dtReal);
      const radius = 19;
      this.ctx.camera.position.set(Math.sin(this.menuTime * 0.09) * radius, 8.2, Math.cos(this.menuTime * 0.09) * radius + 1.5);
      this.ctx.camera.lookAt(0, 3.4, -7.5);
      this.ctx.camera.updateMatrixWorld();
      this.ctx.setShadowFocus(0, -4);
      this.city.update(dtReal);
      this.city.updateLods(this.ctx.camera);
      this.weather.update(dtReal, this.ctx.camera.position);
      this.sideQuests.fixedUpdate(dtReal, this.player.pos, 'raj');
      this.vfx.update(dtReal);
      this.updateContactShadows();
      this.ctx.render();
      return;
    }

    this.handleRealtimeInput();

    const overlaysPaused =
      this.hud.isOverlayOpen('pause') ||
      this.hud.isOverlayOpen('spawn') ||
      this.hud.isOverlayOpen('result') ||
      this.hud.isOverlayOpen('settings') ||
      this.hud.isOverlayOpen('quests');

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
      this.weather.update(dtReal, this.ctx.camera.position);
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
      this.vfx.update(dtReal, this.ctx.camera);
      this.player.syncRender(1);
      this.enemies.syncRender(1, this.ctx.camera.position, this.ctx.camera);
      this.bosses.syncRender(1);
      this.combat.syncRender(1);
      this.updateContactShadows();
      this.hud.updateDamageNumbers(this.ctx.camera, dtReal);
      this.ctx.camera.updateMatrixWorld();
      this.city.updateLods(this.ctx.camera);
      this.ctx.render();
      if (this.snapshotRequested) {
        this.snapshotRequested = false;
        this.performSnapshot();
      }
      return;
    }

    const photoScale = this.photo.active ? this.photo.timeScale : 1;
    const dodgeScale = this.combatSlowmoTimer > 0 ? PERFECT_DODGE_SLOWMO_SCALE : 1;
    const simScale = Math.min(this.belt.slowmo, photoScale, dodgeScale);

    if (!overlaysPaused && this.hitstopMs > 0 && simScale > 0) {
      this.hitstopMs = Math.max(0, this.hitstopMs - dtReal * 1000);
    } else if (!overlaysPaused && simScale > 0) {
      this.accumulator += dtReal * simScale;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < 5) {
        this.fixedStep(FIXED_STEP);
        this.accumulator -= FIXED_STEP;
        steps += 1;
      }
      if (steps === 5) this.accumulator = 0;
      this.alpha = clamp(this.accumulator / FIXED_STEP, 0, 1);
    } else if (!overlaysPaused && simScale <= 0) {
      // Freeze-frame: simulation is held while rendering continues.
      this.alpha = clamp(this.accumulator / FIXED_STEP, 0, 1);
    } else if (this.input.takePressed('confirm') && this.hud.isOverlayOpen('pause')) {
      this.resumeFromPause();
    }

    if (this.photo.active) {
      this.photo.setFocus(this.arenaMode ? this.arena.center : this.player.pos);
      this.photo.update(dtReal, this.input, this.ctx.camera);
      this.springArm.update(dtReal, this.interpolatedFeet(), null, false);
    } else {
      this.springArm.update(dtReal, this.interpolatedFeet(), this.input, !overlaysPaused && this.state === 'playing');
    }
    this.player.syncRender(this.alpha);
    this.enemies.syncRender(this.alpha, this.ctx.camera.position, this.ctx.camera);
    this.bosses.syncRender(this.alpha);
    this.combat.syncRender(this.alpha);
    this.arena.syncRender(this.alpha);
    this.updateContactShadows();
    if (!this.photo.active) this.springArm.applyToCamera();
    if (this.transformCineTimer > 0 && !this.arenaMode && !this.photo.active) {
      this.applyTransformCinematicCamera();
    } else if (this.ultimateCamTimer > 0 && !this.arenaMode && !this.photo.active) {
      this.applyUltimateCamera();
    }
    this.ctx.setShadowFocus(
      this.arenaMode ? 0 : this.player.pos.x,
      this.arenaMode ? 0 : this.player.pos.z,
    );
    const visualDt = this.photo.frozen ? 0 : overlaysPaused ? dtReal * 0.25 : dtReal;
    this.vfx.update(visualDt, this.ctx.camera);
    this.updateTrails(dtReal * (this.photo.frozen ? 0 : 1));
    this.city.update(visualDt);
    this.chapterArenas.update(visualDt);
    this.updateFaceTracking();
    this.updateLockOn(dtReal);
    if (this.arenaMode) {
      this.arena.updateAnimations(dtReal * simScale);
    }
    this.weather.update(dtReal, this.ctx.camera.position);
    this.updateAudioLoops(dtReal);
    this.ctx.camera.updateMatrixWorld();
    this.hud.updateHealthBars(this.ctx.camera, this.enemies.all);
    this.hud.updateDamageNumbers(this.ctx.camera, dtReal);
    this.city.updateLods(this.ctx.camera);

    this.hudTimer += dtReal;
    if (this.hudTimer > 0.08) {
      this.hudTimer = 0;
      this.updateHud(true);
    }
    if (this.belt.open) this.hud.updateBelt(this.belt.getWheelState());

    this.ctx.render();
    if (this.snapshotRequested) {
      this.snapshotRequested = false;
      this.performSnapshot();
    }
  }

  private applyTransformCinematicCamera(): void {
    const t = 1 - clamp(this.transformCineTimer / Math.max(0.01, this.transformCineDuration), 0, 1);
    const push = Math.sin(t * Math.PI);
    const cam = this.ctx.camera;
    const px = this.player.pos.x;
    const py = this.player.pos.y;
    const pz = this.player.pos.z;
    const yaw = this.player.yaw;
    const targetX = px + Math.sin(yaw) * 2.4 + Math.cos(yaw) * 0.6;
    const targetY = py + 1.45;
    const targetZ = pz + Math.cos(yaw) * 2.4 - Math.sin(yaw) * 0.6;
    cam.position.x = lerp(cam.position.x, targetX, push * 0.85);
    cam.position.y = lerp(cam.position.y, targetY, push * 0.85);
    cam.position.z = lerp(cam.position.z, targetZ, push * 0.85);
    _cineFocus.set(px, py + 1.05, pz);
    cam.lookAt(_cineFocus);
    cam.fov = lerp(this.springArm.baseFov, this.springArm.baseFov - 8, push);
    cam.updateProjectionMatrix();
  }

  private applyUltimateCamera(): void {
    const t = 1 - clamp(this.ultimateCamTimer / Math.max(0.01, this.ultimateCamDuration), 0, 1);
    const cam = this.ctx.camera;
    this.player.getChestPosition(_cineFocus);
    const orbit = this.player.yaw + Math.PI * 0.8 * this.ultimateCamAngle + this.ultimateCamAngle * t * 0.9;
    const dist = lerp(4.8, 2.7, Math.sin(t * Math.PI));
    const height = 0.45 + Math.sin(t * Math.PI) * 0.35;
    cam.position.set(_cineFocus.x + Math.sin(orbit) * dist, _cineFocus.y + height, _cineFocus.z + Math.cos(orbit) * dist);
    cam.lookAt(_cineFocus);
  }

  private updateAudioLoops(dtReal: number): void {
    this.audioLoopTimer -= dtReal;
    if (this.audioLoopTimer > 0) return;
    this.audioLoopTimer = 0.22;
    if (!this.audio.isUnlocked) return;
    const heroId = this.player.heroId;
    const fire = this.arenaMode ? 0 : heroId === 'bhasma' ? (this.player.hovering ? 1.1 : 0.35) : 0;
    this.audio.setLoop('fire', fire);
    const kakaFlying = !this.arenaMode && heroId === 'kaka' && this.player.flying;
    const arenaKaka = this.arenaMode
      ? this.arena.getState()?.fighters.some((f) => f.id === 'kaka' && f.hp > 0)
        ? 0.35
        : 0
      : 0;
    this.audio.setLoop('wind', kakaFlying ? 0.9 : arenaKaka);
    const boss = this.bosses.getBossState();
    const combatActive = this.arenaMode
      ? 0.75
      : boss && boss.active && !boss.dead
        ? 0.85
        : this.enemies.aliveCount > 0
          ? clamp(0.3 + this.combat.getComboCount() * 0.04, 0.3, 0.8)
          : 0;
    this.audio.setLoop('drums', combatActive);
    this.audio.setLoop('rain', this.currentWeather === 'monsoon' ? 0.85 : 0);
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
    if (this.input.takePressed('photo')) {
      if (this.photo.isPhoto) this.exitPhotoMode(true);
      else if (!this.arenaMode) this.togglePhotoMode();
    }
    if (this.input.takePressed('pause')) {
      if (this.photo.isPhoto) {
        this.exitPhotoMode(true);
      } else if (this.arenaMode) {
        this.stopBattle();
      } else if (this.belt.open) {
        this.belt.closeWheel();
      } else if (this.hud.isOverlayOpen('settings')) {
        this.hud.showSettings(false);
      } else if (this.hud.isOverlayOpen('quests')) {
        this.hud.setOverlay('quests', false);
      } else if (this.hud.isOverlayOpen('spawn')) {
        this.setSpawnMenu(false);
      } else if (this.hud.isOverlayOpen('pause')) {
        this.resumeFromPause();
      } else if (!this.hud.isOverlayOpen('result')) {
        this.openPause();
      }
    }
    if (
      !this.photo.isPhoto &&
      this.input.takePressed('menu') &&
      !this.hud.isOverlayOpen('pause') &&
      !this.hud.isOverlayOpen('result')
    ) {
      if (this.arenaMode) {
        this.hud.toast('Exit the Arena to open the world menu', true);
      } else if (this.mode === 'sandbox' && !this.hud.isOverlayOpen('settings') && !this.hud.isOverlayOpen('quests')) {
        this.setSpawnMenu(!this.hud.isOverlayOpen('spawn'));
      } else {
        this.hud.toast('Spawn & World menu is available in Sandbox', true);
      }
    }
    if (
      this.hud.isOverlayOpen('pause') ||
      this.hud.isOverlayOpen('spawn') ||
      this.hud.isOverlayOpen('settings') ||
      this.hud.isOverlayOpen('quests')
    ) {
      this.input.consumeLook();
    }
  }

  private fixedStep(dt: number): void {
    if (this.state !== 'playing') return;
    this.rebuildTargets();

    if (this.arenaMode) {
      this.belt.update(dt, true);
      this.arena.fixedUpdate(dt);
      this.physics.step();
      this.activeHeroId = this.player.heroId;
      return;
    }

    // ----- Belt & global actions -----
    if (this.input.takePressed('belt')) {
      this.belt.toggleWheel();
    }
    if (this.input.takePressed('lockOn')) {
      this.cycleLockTarget();
    }
    if (this.belt.open) {
      if (this.input.takePressed('left') || this.input.takePressed('back')) this.belt.cycle(-1);
      if (this.input.takePressed('right') || this.input.takePressed('forward')) this.belt.cycle(1);
      if (this.input.takePressed('confirm')) this.belt.confirmSelection();
    } else {
      if (this.input.takePressed('quickSwap')) this.belt.quickSwap();
      if (this.input.takePressed('masterControl')) this.belt.toggleMasterControl();
      if (this.input.takePressed('ascend') && !this.photo.isPhoto) this.belt.toggleAscended();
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
    this.sideQuests.fixedUpdate(dt, this.player.pos, this.player.heroId);
    this.updateCanonAvatars(dt);
    this.rebuildTargets();
    this.combat.updateFixed(dt);
    this.updateChapterMechanics(dt);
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
      if (this.dpsValue > this.savedForMode.bestDps) this.saveManager.recordDps(this.dpsValue);
      if (this.combat.getComboCount() > this.savedForMode.bestCombo) {
        this.saveManager.recordCombo(this.combat.getComboCount());
      }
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
    this.sideQuests?.appendTargets(this.targetScratch);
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
      ascended: this.ascendedActive,
      counter: this.player.counterActive,
      guarding: this.player.isGuarding,
    });
    this.hud.updateCooldowns(this.combat.getCooldowns(heroId), heroId, this.belt.energy);
    this.hud.setAscendedState(this.ascendedActive, this.belt.ascendedUnlocked, 'Ascended');
    this.hud.updateCanonTimer({
      enabled: this.belt.canonTimerEnabled,
      remaining: this.belt.formTimerRemaining,
      phase: this.belt.formTimerPhase,
    });
    this.hud.setQuestTracker(this.sideQuests.getSnapshot());
    this.hud.setPhotoMode(this.photoStateForHud());
    if (this.arenaMode) {
      const arenaState = this.arena.getState();
      if (arenaState) this.hud.updateArena(arenaState);
    }
    if (this.combat.getComboCount() > this.savedForMode.bestCombo) {
      this.saveManager.recordCombo(this.combat.getComboCount());
    }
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
