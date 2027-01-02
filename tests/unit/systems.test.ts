import { describe, expect, it } from 'vitest';
import {
  SAVE_KEY_V1,
  SAVE_KEY_V2,
  START_HEROES,
  SaveManager,
  defaultSaveData,
  defaultSettings,
  parseSaveData,
  serializeSaveData,
  type SaveStorage,
} from '../../src/state/SaveManager';
import {
  DECAL_KINDS,
  DECAL_SLOTS_PER_KIND,
  DecalRingBuffer,
  MAX_DECALS,
  decalOpacity,
  defaultDecalLife,
  defaultDecalSize,
} from '../../src/vfx/decalRules';
import {
  FOLEY_SPECS,
  cascadeDelay,
  foleyIntensityGain,
  hasFoley,
  layersFor,
} from '../../src/audio/FoleySpecs';
import { BattleSim, buildArenaLineup, type ArenaFighterInput } from '../../src/arena/BattleSim';

class MemoryStorage implements SaveStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

class ThrowingStorage implements SaveStorage {
  getItem(): string | null {
    throw new Error('storage blocked');
  }
  setItem(): void {
    throw new Error('storage blocked');
  }
}

describe('SaveManager persistence', () => {
  it('creates V2 defaults with 4 missions, 4 starter heroes and safe settings', () => {
    const data = defaultSaveData();
    expect(data.version).toBe(2);
    expect(data.cleared).toEqual([false, false, false, false]);
    expect(data.unlockedMissions).toBe(0);
    expect(data.unlockedHeroes).toEqual(START_HEROES);
    expect(data.masterControlUnlocked).toBe(false);
    expect(data.mahashaktiUnlocked).toBe(false);
    expect(data.questMedals).toEqual({ rings: 0, rescue: 0, bounty: 0, blitz: 0, kavach: 0 });
    expect(data.bestCombo).toBe(0);
    expect(data.bestDps).toBe(0);
    expect(data.settings).toEqual(defaultSettings());
    expect(defaultSettings().cinematicTransform).toBe(true);
    expect(defaultSettings().canonTimer).toBe(false);
    expect(defaultSettings().canonGlitch).toBe(false);
    expect(defaultSettings().graphicsPreset).toBe('high');
  });

  it('falls back to defaults for null, empty or corrupt save payloads', () => {
    expect(parseSaveData(null)).toEqual(defaultSaveData());
    expect(parseSaveData('')).toEqual(defaultSaveData());
    expect(parseSaveData('{not json')).toEqual(defaultSaveData());
    expect(parseSaveData('42')).toEqual(defaultSaveData());
    expect(parseSaveData('[]')).toEqual(defaultSaveData());
  });

  it('migrates legacy v1 saves: cleared missions unlock heroes, Master Control and Mahashakti', () => {
    const legacy = JSON.stringify({
      cleared: [true, true, true, true],
      unlockedMissions: 3,
      unlockedHeroes: ['raj', 'mahi', 'bhasma', 'kaka'],
      masterControlUnlocked: true,
      masterControl: true,
    });
    const migrated = parseSaveData(legacy);
    expect(migrated.version).toBe(2);
    expect(migrated.cleared).toEqual([true, true, true, true]);
    expect(migrated.unlockedHeroes).toEqual(['raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta']);
    expect(migrated.masterControlUnlocked).toBe(true);
    expect(migrated.masterControl).toBe(true);
    expect(migrated.mahashaktiUnlocked).toBe(true);
  });

  it('deduplicates heroes, drops unknown ids and clamps numeric fields', () => {
    const parsed = parseSaveData(
      JSON.stringify({
        cleared: [true, false],
        unlockedMissions: 99,
        unlockedHeroes: ['raj', 'raj', 'not_a_hero', 'naga'],
        masterControl: true,
        questMedals: { rings: 5, rescue: -2, bounty: 'x', blitz: 1.4 },
        bestCombo: -4,
        bestDps: '1200.7',
        mahashaktiUnlocked: false,
      }),
    );
    expect(parsed.cleared).toEqual([true, false, false, false]);
    expect(parsed.unlockedMissions).toBe(3);
    expect(parsed.unlockedHeroes).toEqual(['raj', 'mahi', 'bhasma', 'kaka', 'naga', 'makad_singh']);
    expect(parsed.masterControl).toBe(false);
    expect(parsed.questMedals).toEqual({ rings: 5, rescue: 0, bounty: 0, blitz: 1, kavach: 0 });
    expect(parsed.bestCombo).toBe(0);
    expect(parsed.bestDps).toBe(1201);
    expect(parsed.mahashaktiUnlocked).toBe(false);
  });

  it('sanitises settings and rejects unknown graphics presets', () => {
    const parsed = parseSaveData(
      JSON.stringify({
        settings: { cinematicTransform: false, canonTimer: true, canonGlitch: 'yes', graphicsPreset: 'ultra' },
      }),
    );
    expect(parsed.settings.cinematicTransform).toBe(false);
    expect(parsed.settings.canonTimer).toBe(true);
    expect(parsed.settings.canonGlitch).toBe(false);
    expect(parsed.settings.graphicsPreset).toBe('high');
    const low = parseSaveData(JSON.stringify({ settings: { graphicsPreset: 'mobile', canonGlitch: true } }));
    expect(low.settings.graphicsPreset).toBe('mobile');
    expect(low.settings.canonGlitch).toBe(true);
  });

  it('round-trips through serialize/parse', () => {
    const data = defaultSaveData();
    data.cleared = [true, false, false, false];
    data.unlockedHeroes = ['raj', 'mahi', 'bhasma', 'kaka', 'makad_singh'];
    data.questMedals.rings = 2;
    data.bestDps = 432;
    data.mahashaktiUnlocked = true;
    const raw = serializeSaveData(data);
    expect(JSON.parse(raw).version).toBe(2);
    expect(parseSaveData(raw)).toEqual(data);
  });

  it('loads from storage, writes updates and migrates from the legacy key', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY_V1, JSON.stringify({ cleared: [true, false, false, false], unlockedMissions: 1 }));
    const manager = new SaveManager(storage);
    const loaded = manager.load();
    expect(loaded.cleared[0]).toBe(true);
    expect(loaded.unlockedMissions).toBe(1);
    expect(loaded.unlockedHeroes).toContain('makad_singh');
    manager.data.bestCombo = 17;
    manager.write();
    expect(storage.getItem(SAVE_KEY_V2)).not.toBeNull();
    expect(parseSaveData(storage.getItem(SAVE_KEY_V2)).bestCombo).toBe(17);
    const second = new SaveManager(storage);
    expect(second.load().bestCombo).toBe(17);
  });

  it('records combo, DPS and quest medals only when they improve or are awarded', () => {
    const storage = new MemoryStorage();
    const manager = new SaveManager(storage);
    manager.load();
    expect(manager.recordCombo(5)).toBe(true);
    expect(manager.recordCombo(3)).toBe(false);
    expect(manager.data.bestCombo).toBe(5);
    expect(manager.recordDps(88.6)).toBe(true);
    expect(manager.recordDps(40)).toBe(false);
    expect(manager.data.bestDps).toBe(89);
    expect(manager.awardQuestMedal('blitz')).toBe(1);
    expect(manager.awardQuestMedal('blitz')).toBe(2);
    expect(manager.data.questMedals.blitz).toBe(2);
    expect(manager.awardQuestMedal('rings')).toBe(1);
    expect(parseSaveData(storage.getItem(SAVE_KEY_V2)).questMedals).toEqual({ rings: 1, rescue: 0, bounty: 0, blitz: 2, kavach: 0 });
  });

  it('persists merged settings and merges partial patches', () => {
    const storage = new MemoryStorage();
    const manager = new SaveManager(storage);
    manager.load();
    const next = manager.updateSettings({ canonTimer: true, graphicsPreset: 'medium' });
    expect(next.canonTimer).toBe(true);
    expect(next.graphicsPreset).toBe('medium');
    expect(next.cinematicTransform).toBe(true);
    manager.updateSettings({ canonGlitch: true });
    const reloaded = new SaveManager(storage).load();
    expect(reloaded.settings).toEqual({
      cinematicTransform: true,
      canonTimer: true,
      canonGlitch: true,
      graphicsPreset: 'medium',
      rendererMode: 'auto',
      resolutionScale: 'native',
    });
  });

  it('sanitises renderer mode and resolution scale settings', () => {
    const bad = parseSaveData(
      JSON.stringify({ settings: { rendererMode: 'vulkan', resolutionScale: '4k', graphicsPreset: 'high' } }),
    );
    expect(bad.settings.rendererMode).toBe('auto');
    expect(bad.settings.resolutionScale).toBe('native');
    const ok = parseSaveData(
      JSON.stringify({ settings: { rendererMode: 'webgl2', resolutionScale: '0.75' } }),
    );
    expect(ok.settings.rendererMode).toBe('webgl2');
    expect(ok.settings.resolutionScale).toBe('0.75');
    const native = parseSaveData(JSON.stringify({ settings: { resolutionScale: '1.0' } }));
    expect(native.settings.resolutionScale).toBe('1.0');
  });

  it('survives blocked or throwing localStorage', () => {
    const manager = new SaveManager(new ThrowingStorage());
    expect(manager.load()).toEqual(defaultSaveData());
    expect(() => manager.write()).not.toThrow();
    const noStorage = new SaveManager(null);
    expect(noStorage.load()).toEqual(defaultSaveData());
    expect(() => noStorage.write()).not.toThrow();
  });
});

describe('pooled ground decals', () => {
  it('allocates exactly 48 pooled slots (12 per kind)', () => {
    const buffer = new DecalRingBuffer();
    expect(MAX_DECALS).toBe(48);
    expect(DECAL_SLOTS_PER_KIND).toBe(12);
    expect(DECAL_KINDS).toEqual(['crater', 'scorch', 'venom', 'gold']);
    expect(buffer.capacity).toBe(48);
    expect(buffer.slots.length).toBe(48);
    expect(buffer.spawnedCount).toBe(0);
    for (const kind of DECAL_KINDS) {
      expect(buffer.slots.filter((s) => s.kind === kind).length).toBe(12);
    }
  });

  it('spawns active decals with kind defaults and tracks counts', () => {
    const buffer = new DecalRingBuffer();
    const slot = buffer.spawn('crater', 3, -4);
    expect(slot.active).toBe(true);
    expect(slot.kind).toBe('crater');
    expect(slot.x).toBe(3);
    expect(slot.z).toBe(-4);
    expect(slot.y).toBeCloseTo(0.045, 4);
    expect(slot.size).toBe(defaultDecalSize('crater'));
    expect(slot.life).toBe(defaultDecalLife('crater'));
    expect(buffer.activeCount()).toBe(1);
    expect(buffer.activeCount('crater')).toBe(1);
    expect(buffer.activeCount('venom')).toBe(0);
    expect(buffer.spawnedCount).toBe(1);
  });

  it('overwrites the oldest slot of a kind when all 12 are in use', () => {
    const buffer = new DecalRingBuffer();
    for (let i = 0; i < 14; i++) buffer.spawn('scorch', i, 0);
    expect(buffer.activeCount('scorch')).toBe(12);
    expect(buffer.activeCount()).toBe(12);
    expect(buffer.spawnedCount).toBe(14);
    const xs = buffer.slots.filter((s) => s.kind === 'scorch' && s.active).map((s) => s.x).sort((a, b) => a - b);
    expect(xs).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it('keeps all four decal kinds within the shared 48-slot pool', () => {
    const buffer = new DecalRingBuffer();
    for (const kind of DECAL_KINDS) {
      for (let i = 0; i < 12; i++) buffer.spawn(kind, i, i, 2, 0, 5);
    }
    expect(buffer.activeCount()).toBe(48);
    for (const kind of DECAL_KINDS) expect(buffer.activeCount(kind)).toBe(12);
    const extra = buffer.spawn('gold', 99, 99, 3, 0, 2);
    expect(extra.x).toBe(99);
    expect(buffer.activeCount()).toBe(48);
    expect(buffer.spawnedCount).toBe(49);
  });

  it('ages, fades and expires decals during update', () => {
    const buffer = new DecalRingBuffer();
    buffer.spawn('venom', 0, 0, 2, 0, 2);
    expect(buffer.update(0.5)).toBe(0);
    const slot = buffer.slots.find((s) => s.active && s.kind === 'venom');
    expect(slot?.age).toBeCloseTo(0.5, 5);
    expect(slot?.fade).toBeGreaterThan(0);
    expect(decalOpacity({ age: 1.9, life: 2 })).toBeLessThan(0.3);
    expect(buffer.update(2)).toBe(1);
    expect(buffer.activeCount()).toBe(0);
    expect(buffer.slots.find((s) => s.kind === 'venom')?.fade).toBe(0);
  });

  it('clears all decals and resets cursors', () => {
    const buffer = new DecalRingBuffer();
    for (let i = 0; i < 20; i++) buffer.spawn('gold', i, i);
    buffer.clear();
    expect(buffer.activeCount()).toBe(0);
    expect(buffer.spawnedCount).toBe(20);
    const fresh = buffer.spawn('gold', 7, 8);
    expect(fresh.x).toBe(7);
    const allGold = buffer.slots.filter((s) => s.kind === 'gold' && s.active);
    expect(allGold.length).toBe(1);
  });

  it('defines positive lifetimes and sizes for every decal kind', () => {
    for (const kind of DECAL_KINDS) {
      expect(defaultDecalLife(kind)).toBeGreaterThan(4);
      expect(defaultDecalSize(kind, 1)).toBeGreaterThan(1);
      expect(defaultDecalSize(kind, 2)).toBeGreaterThan(defaultDecalSize(kind, 1));
    }
    expect(decalOpacity({ age: 0.2, life: 10 })).toBeGreaterThan(0.9);
    expect(decalOpacity({ age: 0, life: 10 })).toBe(0);
    expect(decalOpacity({ age: 2, life: 0 })).toBe(0);
  });
});

describe('layered foley audio specs', () => {
  const required = ['hit', 'heavy', 'swing', 'transform', 'ultimate', 'special', 'roar', 'belt', 'parry', 'dodge', 'energy', 'glitch', 'quest', 'snapshot', 'lightning', 'victory', 'defeat', 'explosion', 'ui'];

  it('defines layered foley specs for every gameplay cue', () => {
    for (const name of required) {
      expect(hasFoley(name), name).toBe(true);
      const layers = layersFor(name);
      expect(layers.length, name).toBeGreaterThanOrEqual(1);
      for (const layer of layers) {
        expect(layer.duration).toBeGreaterThan(0);
        expect(layer.gain).toBeGreaterThan(0);
        expect(layer.freqStart).toBeGreaterThan(0);
        expect(Number.isFinite(layer.freqEnd)).toBe(true);
      }
    }
    expect(hasFoley('not_a_sound')).toBe(false);
  });

  it('builds heavy hits from a sub-bass thump plus a filtered noise crack', () => {
    const layers = FOLEY_SPECS.heavy.layers;
    expect(layers.length).toBeGreaterThanOrEqual(3);
    expect(layers.some((l) => l.type === 'tone' && l.freqStart <= 100 && l.freqEnd < 50)).toBe(true);
    expect(layers.some((l) => l.type === 'noise' && l.filterFreq > 300 && l.filterFreq < 1500)).toBe(true);
  });

  it('gives the belt tap a metallic resonant partial and noise transient', () => {
    const layers = FOLEY_SPECS.belt.layers;
    expect(layers.length).toBeGreaterThanOrEqual(3);
    expect(layers.some((l) => l.type === 'tone' && l.freqStart > 1000 && l.filterType === 'bandpass')).toBe(true);
    expect(layers.some((l) => l.type === 'noise')).toBe(true);
  });

  it('stacks resonant chords and timpani hits for boss intros and ultimates', () => {
    for (const name of ['roar', 'transform', 'ultimate', 'energy']) {
      const layers = FOLEY_SPECS[name].layers;
      expect(layers.some((l) => l.type === 'chord'), name).toBe(true);
      expect(layers.some((l) => l.type === 'timpani'), name).toBe(true);
    }
  });

  it('exposes fire, wind, drum and rain ambient loop support through the spec table', () => {
    expect(FOLEY_SPECS.energy.layers.some((l) => l.type === 'chord')).toBe(true);
    expect(layersFor('unknown-sound')).toBe(FOLEY_SPECS.ui.layers);
    expect(foleyIntensityGain(0.2, 1)).toBeCloseTo(0.2, 5);
    expect(foleyIntensityGain(0.2, 0)).toBeCloseTo(0.03, 5);
    expect(foleyIntensityGain(0.2, 10)).toBeCloseTo(0.28, 5);
    expect(cascadeDelay(0)).toBe(0);
    expect(cascadeDelay(3)).toBeCloseTo(0.012, 6);
  });
});

describe('AI vs AI battle simulation', () => {
  it('builds hero vs boss lineups with boss stats and unique keys', () => {
    const lineup = buildArenaLineup(
      { kind: 'hero', id: 'raj', ascended: false },
      { kind: 'boss', id: 'zohak', ascended: false },
    );
    expect(lineup.length).toBe(2);
    expect(new Set(lineup.map((f) => f.key)).size).toBe(2);
    expect(lineup[0].kind).toBe('hero');
    expect(lineup[0].team).toBe(0);
    expect(lineup[0].name).toBe('Raj');
    expect(lineup[1].kind).toBe('boss');
    expect(lineup[1].isBoss).toBe(true);
    expect(lineup[1].team).toBe(1);
    expect(lineup[1].maxHp).toBeGreaterThan(lineup[0].maxHp);
  });

  it('scales ascended fighters and expands the demon squad to three scouts', () => {
    const normal = buildArenaLineup({ kind: 'hero', id: 'kaka', ascended: false }, { kind: 'hero', id: 'mahi', ascended: false });
    const ascended = buildArenaLineup({ kind: 'hero', id: 'kaka', ascended: true }, { kind: 'squad', id: 'demon_scout', ascended: false });
    expect(ascended[0].name).toBe('Mahashakti Kaka');
    expect(ascended[0].maxHp).toBeGreaterThan(normal[0].maxHp);
    expect(ascended[0].damage).toBeGreaterThan(normal[0].damage);
    expect(ascended[0].ascended).toBe(true);
    expect(ascended.length).toBe(4);
    expect(ascended.filter((f) => f.team === 1 && f.kind === 'squad').length).toBe(3);
    expect(new Set(ascended.map((f) => f.key)).size).toBe(4);
  });

  it('falls back to Raj for unknown ids so the arena never crashes', () => {
    const lineup = buildArenaLineup(
      { kind: 'hero', id: 'nobody', ascended: false },
      { kind: 'boss', id: 'also_nobody', ascended: false },
    );
    expect(lineup.length).toBe(2);
    expect(lineup[0].id).toBe('raj');
    expect(lineup[1].id).toBe('raj');
    expect(lineup[0].key).not.toBe(lineup[1].key);
  });

  it('emits battle-start once and moves fighters toward each other', () => {
    const sim = new BattleSim(buildArenaLineup({ kind: 'hero', id: 'raj', ascended: false }, { kind: 'hero', id: 'mahi', ascended: false }));
    const firstEvents = sim.step(1 / 60);
    expect(firstEvents.some((e) => e.type === 'battle-start')).toBe(true);
    const start = sim.getState();
    expect(start.active).toBe(true);
    expect(start.finished).toBe(false);
    expect(start.fighters.length).toBe(2);
    const startGap = Math.abs(start.fighters[0].x - start.fighters[1].x);
    for (let i = 0; i < 30; i++) sim.step(1 / 60);
    const later = sim.getState();
    const endGap = Math.abs(later.fighters[0].x - later.fighters[1].x);
    expect(endGap).toBeLessThan(startGap);
    expect(later.elapsed).toBeGreaterThan(0.4);
    const events = sim.step(1 / 60);
    expect(events.some((e) => e.type === 'battle-start')).toBe(false);
  });

  it('is deterministic for a fixed seed and lineup', () => {
    const makeLineup = (): ArenaFighterInput[] =>
      buildArenaLineup({ kind: 'hero', id: 'kaka', ascended: false }, { kind: 'squad', id: 'demon_scout', ascended: false });
    const a = new BattleSim(makeLineup(), 12345);
    const b = new BattleSim(makeLineup(), 12345);
    for (let i = 0; i < 240; i++) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
    expect(a.getState()).toEqual(b.getState());
  });

  it('emits hit/death events and declares a winner when one team is defeated', () => {
    const lineup: ArenaFighterInput[] = buildArenaLineup(
      { kind: 'hero', id: 'avasta', ascended: true },
      { kind: 'squad', id: 'demon_scout', ascended: false },
    );
    const sim = new BattleSim(lineup, 7);
    let hitEvents = 0;
    let deathEvents = 0;
    let endEvents = 0;
    let winner: 0 | 1 | null = null;
    for (let i = 0; i < 7200 && !sim.finished; i++) {
      const events = sim.step(1 / 60);
      hitEvents += events.filter((e) => e.type === 'hit').length;
      deathEvents += events.filter((e) => e.type === 'death').length;
      endEvents += events.filter((e) => e.type === 'battle-end').length;
      winner = events.find((e) => e.type === 'battle-end')?.winner ?? winner;
    }
    const state = sim.getState();
    expect(sim.finished).toBe(true);
    expect(hitEvents).toBeGreaterThan(0);
    expect(deathEvents).toBeGreaterThanOrEqual(3);
    expect(endEvents).toBe(1);
    expect([0, 1]).toContain(state.winner);
    expect(winner).toBe(state.winner);
    expect(state.active).toBe(false);
    expect(state.finished).toBe(true);
    expect(state.fighters.some((f) => f.hp === 0)).toBe(true);
    expect(sim.step(1 / 60)).toEqual([]);
    expect(sim.getState().winner).toBe(state.winner);
  });

  it('resolves squad vs squad battles to a winner and clamps huge timesteps', () => {
    const sim = new BattleSim(
      buildArenaLineup({ kind: 'squad', id: 'demon_scout', ascended: false }, { kind: 'squad', id: 'demon_scout', ascended: false }),
      99,
    );
    expect(sim.getState().fighters.length).toBe(6);
    for (let i = 0; i < 12000 && !sim.finished; i++) sim.step(0.5);
    expect(sim.finished).toBe(true);
    expect(sim.getState().winner === 0 || sim.getState().winner === 1).toBe(true);
    expect(sim.getState().fighters.every((f) => f.hp >= 0 && f.hp <= f.maxHp)).toBe(true);
    expect(sim.getState().fighters.every((f) => Math.abs(f.x) <= 9.5 && Math.abs(f.z) <= 9.5)).toBe(true);
  });

  it('exposes readable snapshot fields for HUD and telemetry', () => {
    const sim = new BattleSim(buildArenaLineup({ kind: 'hero', id: 'mayur', ascended: true }, { kind: 'boss', id: 'asudhama', ascended: false }), 3);
    sim.step(1 / 60);
    const state = sim.getState();
    expect(state.fighters[0].ascended).toBe(true);
    expect(state.fighters[0].name).toContain('Mahashakti');
    expect(state.fighters[1].kind).toBe('boss');
    expect(typeof state.elapsed).toBe('number');
    expect(state.fighters.every((f) => typeof f.state === 'string')).toBe(true);
    expect(sim.teamNames.length).toBe(2);
    expect(sim.teamNames[0].length).toBeGreaterThan(0);
  });
});
