import type { GameDebugApi } from '../types/debug';

/** Placeholder until Stage 2 lands the Mystic City game loop. */
export class Game {
  rendererLabel = 'boot';
  private readonly canvas: HTMLCanvasElement;
  private readonly hudRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly debug: GameDebugApi;

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.hudRoot = hudRoot;
    this.uiRoot = uiRoot;
    this.debug = {
      ready: false,
      getState: () => ({ stage: 'placeholder' }),
      setMode: async () => undefined,
      startMission: async () => undefined,
      swapHero: async () => false,
      press: () => undefined,
      release: () => undefined,
      skipIntro: () => undefined,
      defeatBoss: () => undefined,
      setMasterControl: () => undefined,
      spawnMenu: () => undefined,
      spawnEnemy: () => undefined,
      clearEnemies: () => undefined,
      setLighting: () => undefined,
      vramSnapshot: () => ({ geometries: 0, textures: 0, registryGeometries: 0, registryTextures: 0, calls: 0, triangles: 0 }),
      getEnemyStates: () => [],
      getBossState: () => null,
      getPillars: () => ({ total: 0, broken: 0, debris: 0 }),
    };
  }

  getDebugApi(): GameDebugApi {
    return this.debug;
  }

  async init(onProgress?: (label: string, progress: number) => void): Promise<void> {
    void this.canvas;
    void this.hudRoot;
    void this.uiRoot;
    onProgress?.('Game module pending', 0.3);
    throw new Error('Game loop arrives in Stage 2');
  }

  start(): void {
    // no-op placeholder
  }
}
