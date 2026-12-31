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
  setLighting(mode: string): void;
  vramSnapshot(): {
    geometries: number;
    textures: number;
    registryGeometries: number;
    registryTextures: number;
    calls: number;
    triangles: number;
  };
  getEnemyStates(): { id: number; state: string; hp: number; alive: boolean; x: number; z: number }[];
  getBossState(): {
    active: boolean;
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    phase: number;
    dead: boolean;
    introActive: boolean;
  } | null;
  getPillars(): { total: number; broken: number; debris: number };
  teleport(x: number, z: number): void;
  breakPillar(index: number): void;
  damageBoss(amount: number): void;
}

export interface RajDebugGlobal {
  version: string;
  mode: 'viewer' | 'game';
  ready: boolean;
  error: string | null;
  renderer: string;
  viewer?: ViewerDebugApi;
  game?: GameDebugApi;
}
