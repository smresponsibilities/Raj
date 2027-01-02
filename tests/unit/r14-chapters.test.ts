import { describe, expect, it, vi } from 'vitest';
import {
  BLOOD_IMP_MAX_ALIVE,
  KAVACH_TEMPLE_JUMPS,
  MAYUR_DIAMOND_FEATHER_HITS_REQUIRED,
  MAYUR_HYPNO_STEPS_REQUIRED,
  NIDRASUR_FLUTE_AOE_S,
  SOLAR_RULE_MULTIPLIERS,
  YAKSHI_MATKA_TOTAL,
  YANTRA_LAYERS,
  applyMaaraShieldHit,
  mayurDiamondFeatherHit,
  mayurHypnoDanceStep,
  netranFlankMultiplier,
  nidrasurFluteInterrupted,
  purifyingBeamDamageScale,
  purifyingChakraBeamExorcism,
  redEyeGazeResolved,
  retDanavDissolve,
  solarBeltDrainMultiplier,
  vizzukamaCounterFor,
  vizzukamaCounterMultiplier,
  yakshiMatkaComplete,
  zohakFinalePhase,
} from '../../src/game/ChapterRules';
import { CHAPTERS, HUB_CAST, RANKED_VILLAINS, chapterForFilm, chapterForMission } from '../../src/game/ChapterData';
import { ChapterDirector } from '../../src/game/ChapterDirector';

describe('R14-4 Chapter 1 — Pali Nagar / Asudhama cave', () => {
  it('resolves the red-eye gaze with a timed Raj mirror parry', () => {
    expect(redEyeGazeResolved({ parried: true, mirrorRaised: true, elapsed: 0.4 })).toBe('reflected');
    expect(redEyeGazeResolved({ parried: true, mirrorRaised: false, elapsed: 0.4 })).toBe('pending');
    expect(redEyeGazeResolved({ parried: false, mirrorRaised: true, elapsed: 1.2 })).toBe('petrify');
    expect(redEyeGazeResolved({ parried: false, mirrorRaised: false, elapsed: 0.3 })).toBe('pending');
  });

  it('spawns blood imps in phase 3 up to the cap and reflects gaze via director', () => {
    const spawnScouts = vi.fn();
    const damageBoss = vi.fn();
    const director = new ChapterDirector({
      toast: vi.fn(),
      spawnScouts,
      petrifyPlayer: vi.fn(),
      sleepPlayer: vi.fn(),
      spawnYantra: vi.fn(),
      bossStagger: vi.fn(),
      damageBoss,
      drainEnergy: vi.fn(),
      speakHero: vi.fn(),
    });
    const ctx = {
      heroId: 'raj' as const,
      heroX: 0,
      heroZ: 0,
      heroInWater: false,
      heroMiniMakad: false,
      lighting: 'sunset' as const,
      eclipse: false,
      bossId: 'asudhama' as const,
      bossAlive: true,
      bossPhase: 3,
      bossX: 0,
      bossZ: -7.5,
      enemyDistance: null,
      enemyAngleDeg: null,
      solarRuleEnabled: true,
      matkaPositions: [],
    };
    for (let i = 0; i < 200; i++) director.update(0.5, ctx);
    expect(spawnScouts.mock.calls.length).toBeLessThanOrEqual(BLOOD_IMP_MAX_ALIVE);
    expect(spawnScouts).toHaveBeenCalledWith(1, 'blood_imp');
    // Fast-forward to the gaze window and parry with Raj.
    const gazeCtx = { ...ctx, bossPhase: 2 };
    for (let i = 0; i < 80; i++) director.update(0.5, gazeCtx);
    const state = director.getState();
    expect(state.gazeActive || state.gazeResolved !== 'none').toBe(true);
    if (director.getState().gazeActive) {
      expect(director.onPlayerParry('raj', true)).toBe(true);
      expect(damageBoss).toHaveBeenCalled();
    }
  });
});

describe('R14-4 Chapter 2 — Desert Oasis, Backwaters, Kavach Temple', () => {
  it('uses 7 Kavach jumps, 3 Yakshi matkas and Maara shield counter', () => {
    expect(KAVACH_TEMPLE_JUMPS).toBe(7);
    expect(YAKSHI_MATKA_TOTAL).toBe(3);
    expect(yakshiMatkaComplete(2)).toBe(false);
    expect(yakshiMatkaComplete(3)).toBe(true);
    const start = { shieldHp: 60, maxShieldHp: 60, broken: false, miniMakadInside: false };
    const frontal = applyMaaraShieldHit(start, { miniMakadInside: false, frontal: true, damage: 30 });
    expect(frontal.ignored).toBe(true);
    const inside = applyMaaraShieldHit(start, { miniMakadInside: true, frontal: true, damage: 30 });
    expect(inside.ignored).toBe(false);
    expect(inside.damageDealt).toBe(60);
    expect(inside.next.broken).toBe(true);
  });
});

describe('R14-4 Chapter 3 — Aflatoon arcade + Nightmare Realm', () => {
  it('dissolves Ret Danav clay demons in water, exposes Mahi side blindspot and interrupts flute', () => {
    expect(retDanavDissolve(30, true, true).dissolved).toBe(true);
    expect(retDanavDissolve(60, true, true).hp).toBe(30);
    expect(retDanavDissolve(60, true, false).hp).toBe(60);
    expect(netranFlankMultiplier(90, 'mahi')).toBeGreaterThan(netranFlankMultiplier(90, 'raj'));
    expect(netranFlankMultiplier(0, 'mahi')).toBe(1);
    expect(netranFlankMultiplier(160, 'mahi')).toBe(1);
    expect(nidrasurFluteInterrupted(18)).toBe(true);
    expect(nidrasurFluteInterrupted(12)).toBe(false);
    expect(NIDRASUR_FLUTE_AOE_S).toBe(2);
  });
});

describe('R14-4 Chapter 4 — Vizzukama adaptive counters', () => {
  it('maps avatar counters and breaks guard with 3 HypnoDance steps + 3 diamond feathers', () => {
    expect(vizzukamaCounterFor('mahi')).toBe('red-cape-mahi');
    expect(vizzukamaCounterFor('bhasma')).toBe('water-blast-bhasma');
    expect(vizzukamaCounterFor('makad_singh')).toBe('water-blast-makad');
    expect(vizzukamaCounterFor('kaka')).toBe('stamina-drain-kaka');
    expect(vizzukamaCounterMultiplier('red-cape-mahi')).toBeGreaterThan(1);
    let guard = { hypnoSteps: 0, featherHits: 0, guardBroken: false };
    for (let i = 0; i < MAYUR_HYPNO_STEPS_REQUIRED; i++) guard = mayurHypnoDanceStep(guard);
    expect(guard.hypnoSteps).toBe(3);
    expect(guard.guardBroken).toBe(false);
    for (let i = 0; i < MAYUR_DIAMOND_FEATHER_HITS_REQUIRED; i++) guard = mayurDiamondFeatherHit(guard);
    expect(guard.guardBroken).toBe(true);
  });
});

describe('R14-4 Chapter 5 — Nimti Fort & Crystal Astral Sanctum', () => {
  it('defines the 2-layer Yantra VFX, solar sunlight rule and Zohak 3-phase finale', () => {
    expect(YANTRA_LAYERS.layer1.petals).toBe(5);
    expect(YANTRA_LAYERS.layer2.points).toBe(5);
    expect(YANTRA_LAYERS.layer2.crimsonLightningBolts).toBe(6);
    expect(solarBeltDrainMultiplier('day', false, true)).toBe(1);
    expect(solarBeltDrainMultiplier('night', false, true)).toBe(SOLAR_RULE_MULTIPLIERS.night);
    expect(solarBeltDrainMultiplier('night', true, true)).toBe(SOLAR_RULE_MULTIPLIERS.eclipse);
    expect(solarBeltDrainMultiplier('night', true, false)).toBe(1);
    expect(zohakFinalePhase(1).adds).toContain('jackal-guard');
    expect(zohakFinalePhase(2).beltStolen).toBe(true);
    expect(zohakFinalePhase(2).shadowAvatars).toBe(true);
    expect(zohakFinalePhase(2).adds).toEqual(
      expect.arrayContaining(['corrupted-shadow-mahi', 'corrupted-shadow-kaka', 'corrupted-shadow-mayur', 'corrupted-shadow-naga']),
    );
    expect(zohakFinalePhase(3).exorcism).toBe(true);
    expect(purifyingChakraBeamExorcism('avasta', 3, true)).toBe(true);
    expect(purifyingChakraBeamExorcism('raj', 3, true)).toBe(false);
    expect(purifyingBeamDamageScale('avasta', 3)).toBe(2);
  });
});

describe('R14-4 five-film chapters, living hub cast and 14 ranked villains', () => {
  it('defines all five film chapters and maps missions', () => {
    expect(Object.keys(CHAPTERS)).toHaveLength(5);
    expect(CHAPTERS['chapter-1'].film).toBe(1);
    expect(CHAPTERS['chapter-2'].film).toBe(2);
    expect(CHAPTERS['chapter-3'].film).toBe(3);
    expect(CHAPTERS['chapter-4'].film).toBe(4);
    expect(CHAPTERS['chapter-5'].film).toBe(5);
    expect(chapterForMission(0)).toBe('chapter-1');
    expect(chapterForMission(1)).toBe('chapter-2');
    expect(chapterForMission(2)).toBe('chapter-4');
    expect(chapterForMission(3)).toBe('chapter-5');
    expect(chapterForFilm(3)).toBe('chapter-3');
  });

  it('places the five verified hub allies with dialogue/codex', () => {
    const ids = HUB_CAST.map((m) => m.id);
    expect(ids).toEqual(['meera', 'bala', 'roshan', 'rishi_satya_vachan', 'bakra']);
    const meera = HUB_CAST.find((m) => m.id === 'meera')!;
    expect(meera.outfit).toMatch(/pink kurta/i);
    expect(meera.outfit).toMatch(/yellow dotted hem/i);
    expect(meera.outfit).toMatch(/red leggings/i);
    expect(HUB_CAST.find((m) => m.id === 'bala')!.outfit).toMatch(/laptop/i);
    for (const member of HUB_CAST) {
      expect(member.dialogue.length).toBeGreaterThan(0);
      expect(member.codex.length).toBeGreaterThan(20);
    }
  });

  it('covers all 14 ranked villains with canon counter entries', () => {
    expect(RANKED_VILLAINS).toHaveLength(14);
    const ranks = RANKED_VILLAINS.map((v) => v.rank);
    expect(new Set(ranks).size).toBe(14);
    for (const villain of RANKED_VILLAINS) {
      expect(villain.codex.length).toBeGreaterThan(20);
      expect(villain.counter.length).toBeGreaterThan(5);
    }
    const names = RANKED_VILLAINS.map((v) => v.name).join(' | ');
    for (const needle of ['Zohak', 'Vizzukama', 'Asudhama', 'Nidrasur', 'Netran', 'Maara', 'Yakshi']) {
      expect(names).toContain(needle);
    }
  });
});
