import type { ArenaTeamSetup, BattleSimState } from '../arena/BattleSim';
import type { RecorderState } from '../camera/ClipRecorder';
import type { GameSettings } from '../state/SaveManager';
import type { SideQuestSnapshot } from '../world/SideQuestManager';

export interface RenderStats {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  fps: number;
  frameMs: number;
}

export interface ViewerDebugApi {
  ready: boolean;
  listAssets(): { id: string; kind: string; name: string }[];
  setAsset(id: string): Promise<void>;
  getAssetState(): {
    id: string;
    clips: string[];
    currentClip: string;
    clipTime: number;
    clones: number;
    stats: RenderStats;
    lighting: string;
    skeleton: boolean;
    wireframe: boolean;
    clipSpeed: number;
    bytes: number;
    triangles: number;
    joints: number;
  };
  playClip(name: string): void;
  setClipSpeed(speed: number): void;
  setLighting(mode: string): void;
  toggleSkeleton(force?: boolean): void;
  toggleWireframe(force?: boolean): void;
  spawnClones(count: number): void;
  getClips(): string[];
}

export interface GameDebugApi {
  ready: boolean;
  getState(): Record<string, unknown>;
  setMode(mode: string, opts?: Record<string, string | number | boolean>): Promise<void>;
  startMission(index: number): Promise<void>;
  swapHero(id: string): Promise<boolean>;
  press(action: string): void;
  release(action: string): void;
  skipIntro(): void;
  defeatBoss(): void;
  setMasterControl(on: boolean): void;
  spawnMenu(open: boolean): void;
  spawnEnemy(kind: string, count?: number): void;
  clearEnemies(): void;
  clearCombat(): void;
  captureFrame(): Promise<string>;
  setLighting(mode: string): void;
  setWeather(mode: string): void;
  setAscended(on: boolean): boolean;
  castMove(slot: string): boolean;
  lockOn(): number | null;
  vramSnapshot(): {
    geometries: number;
    textures: number;
    registryGeometries: number;
    registryTextures: number;
    calls: number;
    triangles: number;
  };
  getTelemetry(): {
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
    budget?: { pass: boolean; overDrawCalls: number; overTriangles: number; maxDrawCalls: number; maxTriangles: number };
  };
  setCameraOrbit(yawDeg: number, pitchDeg: number): void;
  probeScreen(ndcX: number, ndcY: number): { name: string; distance: number; x: number; y: number; z: number }[];
  toast(message: string): void;
  banner(title: string, sub: string): void;
  getCameraState(): {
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
  };
  getEnemyStates(): { id: number; state: string; hp: number; alive: boolean; x: number; z: number; controlled: boolean; airborne: boolean }[];
  getBossState(): {
    active: boolean;
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    phase: number;
    dead: boolean;
    introActive: boolean;
    state: string;
  } | null;
  setChapter?(id: string): boolean;
  getChapterState?(): Record<string, unknown> | undefined;
  talkHub?(): string | null;
  getCodex?(): {
    chapter: { id: string; title: string; quest: string; mechanics: readonly string[]; arenas: readonly string[] };
    cast: readonly { id: string; name: string; role: string; outfit: string; dialogue: readonly string[]; codex: string }[];
    villains: readonly { rank: number; name: string; film: number; codex: string }[];
  };
  getHubCast?(): { id: string; name: string; role: string; dialogue: string[]; codex: string }[];
  getVillains?(): { rank: number; name: string; film: number; arena: string; weakness: string; counter: string; codex: string }[];
  getYantraState?(): { active: boolean; elapsed: number; duration: number; layer1: string; layer2: string } | null;
  getPillars(): { total: number; broken: number; debris: number; destructiblesBroken: number; destructiblesTotal: number };
  getDecals(): { active: number; spawned: number; capacity: number };
  getWeather(): { mode: string; rainActive: number; flashing: boolean; wetness: number; lightningTimer: number };
  getArenaState(): (BattleSimState & { teamNames: [string, string] }) | null;
  startBattle(teamA: ArenaTeamSetup, teamB: ArenaTeamSetup): Promise<boolean>;
  stopBattle(): void;
  arenaAction(action: string): void;
  getQuestState(): SideQuestSnapshot;
  startQuest(id: string): boolean;
  cancelQuest(): void;
  getPhotoState(): {
    mode: string;
    frozen: boolean;
    slowmo: boolean;
    aspect916: boolean;
    hudHidden: boolean;
    timeScale: number;
    distance: number;
    orbitYaw: number;
    orbitPitch: number;
    snapshots: number;
    lastSnapshotBytes: number;
  };
  photoAction(action: string): void;
  getRecorderState(): RecorderState;
  getSettings(): GameSettings;
  setSetting(key: string, value: boolean | string): void;
  hurtPlayer(amount: number): boolean;
  setGlitchRoll(roll: number): void;
  arenaFastForward(seconds: number): void;
  teleport(x: number, z: number): void;
  breakPillar(index: number): void;
  damageBoss(amount: number): void;
}

export interface RajDebugGlobal {
  version: string;
  mode: 'viewer' | 'game' | 'audit';
  ready: boolean;
  error: string | null;
  renderer: string;
  viewer?: ViewerDebugApi;
  game?: GameDebugApi;
}
