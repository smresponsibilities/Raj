import { HERO_IDS, type HeroId } from '../assets/manifest';

export type GraphicsPreset = 'high' | 'medium' | 'mobile';
export type RendererMode = 'auto' | 'webgl2';
export type ResolutionScale = '0.75' | '1.0' | 'native';

export interface GameSettings {
  cinematicTransform: boolean;
  canonTimer: boolean;
  canonGlitch: boolean;
  solarSunlightRule: boolean;
  graphicsPreset: GraphicsPreset;
  rendererMode: RendererMode;
  resolutionScale: ResolutionScale;
}

export interface QuestMedals {
  rings: number;
  rescue: number;
  bounty: number;
  blitz: number;
}

export interface SaveData {
  version: 2;
  cleared: boolean[];
  unlockedMissions: number;
  unlockedHeroes: HeroId[];
  masterControlUnlocked: boolean;
  masterControl: boolean;
  mahashaktiUnlocked: boolean;
  questMedals: QuestMedals;
  bestCombo: number;
  bestDps: number;
  settings: GameSettings;
}

export const SAVE_KEY_V2 = 'raj_mystic_city_save_v2';
export const SAVE_KEY_V1 = 'raj_mystic_city_save_v1';
export const START_HEROES: HeroId[] = ['raj', 'mahi', 'bhasma', 'kaka'];
export const UNLOCK_BY_MISSION: HeroId[] = ['makad_singh', 'naga', 'mayur', 'avasta'];

export function defaultSettings(): GameSettings {
  return {
    cinematicTransform: true,
    canonTimer: false,
    canonGlitch: false,
    solarSunlightRule: true,
    graphicsPreset: 'high',
    rendererMode: 'auto',
    resolutionScale: 'native',
  };
}

export function defaultSaveData(): SaveData {
  return {
    version: 2,
    cleared: [false, false, false, false],
    unlockedMissions: 0,
    unlockedHeroes: START_HEROES.slice(),
    masterControlUnlocked: false,
    masterControl: false,
    mahashaktiUnlocked: false,
    questMedals: { rings: 0, rescue: 0, bounty: 0, blitz: 0 },
    bestCombo: 0,
    bestDps: 0,
    settings: defaultSettings(),
  };
}

function clampInt(value: unknown, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function readSettings(raw: unknown): GameSettings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;
  const preset = rec.graphicsPreset;
  const renderer = rec.rendererMode;
  const resolution = rec.resolutionScale;
  return {
    cinematicTransform: typeof rec.cinematicTransform === 'boolean' ? rec.cinematicTransform : base.cinematicTransform,
    canonTimer: typeof rec.canonTimer === 'boolean' ? rec.canonTimer : base.canonTimer,
    canonGlitch: typeof rec.canonGlitch === 'boolean' ? rec.canonGlitch : base.canonGlitch,
    solarSunlightRule:
      typeof rec.solarSunlightRule === 'boolean' ? rec.solarSunlightRule : base.solarSunlightRule,
    graphicsPreset: preset === 'high' || preset === 'medium' || preset === 'mobile' ? preset : base.graphicsPreset,
    rendererMode: renderer === 'auto' || renderer === 'webgl2' ? renderer : base.rendererMode,
    resolutionScale:
      resolution === '0.75' || resolution === '1.0' || resolution === 'native' ? resolution : base.resolutionScale,
  };
}

/**
 * Parses a persisted save payload (v2 schema, or legacy v1 payloads written by
 * the pre-V2 build). Corrupt JSON or missing fields fall back to safe defaults.
 */
export function parseSaveData(raw: string | null | undefined): SaveData {
  const base = defaultSaveData();
  if (!raw) return base;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!parsed || typeof parsed !== 'object') return base;
  const rec = parsed as Record<string, unknown>;
  const cleared = Array.isArray(rec.cleared)
    ? [0, 1, 2, 3].map((i) => Boolean((rec.cleared as unknown[])[i]))
    : base.cleared.slice();
  const unlockedHeroes = START_HEROES.slice();
  if (Array.isArray(rec.unlockedHeroes)) {
    for (const id of rec.unlockedHeroes) {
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
  const unlockedMissions = clampInt(rec.unlockedMissions, 0, 3);
  const masterControlUnlocked = Boolean(rec.masterControlUnlocked) || cleared[3];
  const medalsRaw = rec.questMedals && typeof rec.questMedals === 'object' ? (rec.questMedals as Record<string, unknown>) : {};
  const questMedals: QuestMedals = {
    rings: clampInt(medalsRaw.rings, 0, 999),
    rescue: clampInt(medalsRaw.rescue, 0, 999),
    bounty: clampInt(medalsRaw.bounty, 0, 999),
    blitz: clampInt(medalsRaw.blitz, 0, 999),
  };
  return {
    version: 2,
    cleared,
    unlockedMissions,
    unlockedHeroes,
    masterControlUnlocked,
    masterControl: masterControlUnlocked ? Boolean(rec.masterControl) : false,
    mahashaktiUnlocked: Boolean(rec.mahashaktiUnlocked) || cleared[3],
    questMedals,
    bestCombo: clampInt(rec.bestCombo, 0, 9999),
    bestDps: clampInt(rec.bestDps, 0, 999999),
    settings: readSettings(rec.settings),
  };
}

export function serializeSaveData(data: SaveData): string {
  return JSON.stringify({ ...data, version: 2 });
}

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Persistent localStorage save. Adventure unlocks, Master Control, Mahashakti,
 * side-quest medals, best combo/DPS and settings survive reloads.
 */
export class SaveManager {
  data: SaveData = defaultSaveData();
  private readonly storage: SaveStorage | null;
  private readonly key: string;
  private readonly legacyKey: string;

  constructor(
    storage: SaveStorage | null = typeof window !== 'undefined' ? window.localStorage : null,
    key: string = SAVE_KEY_V2,
    legacyKey: string = SAVE_KEY_V1,
  ) {
    this.storage = storage;
    this.key = key;
    this.legacyKey = legacyKey;
  }

  load(): SaveData {
    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
      if (!raw) raw = this.storage?.getItem(this.legacyKey) ?? null;
    } catch (err) {
      console.warn('[SaveManager] read failed', err);
      raw = null;
    }
    this.data = parseSaveData(raw);
    return this.data;
  }

  write(): void {
    try {
      this.storage?.setItem(this.key, serializeSaveData(this.data));
    } catch (err) {
      console.warn('[SaveManager] write failed', err);
    }
  }

  update(mutator: (data: SaveData) => void): SaveData {
    mutator(this.data);
    this.write();
    return this.data;
  }

  recordCombo(combo: number): boolean {
    if (combo <= this.data.bestCombo) return false;
    this.data.bestCombo = Math.round(combo);
    this.write();
    return true;
  }

  recordDps(dps: number): boolean {
    if (dps <= this.data.bestDps) return false;
    this.data.bestDps = Math.round(dps);
    this.write();
    return true;
  }

  awardQuestMedal(quest: keyof QuestMedals): number {
    this.data.questMedals[quest] += 1;
    this.write();
    return this.data.questMedals[quest];
  }

  updateSettings(patch: Partial<GameSettings>): GameSettings {
    this.data.settings = { ...this.data.settings, ...patch };
    this.write();
    return this.data.settings;
  }
}
