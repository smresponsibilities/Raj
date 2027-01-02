import { describe, expect, it } from 'vitest';
import {
  AVASTA_TELEPORT_STEPS,
  BHASMA_WATER_DPS,
  MAHI_RAGE_BANNER_RATE,
  MAHI_RAGE_BANNER_RADIUS,
  MAHI_RAGE_DAMAGE_MULT,
  MAHI_RAGE_DEFENSE_MULT,
  MAHI_RAGE_DRAIN,
  MAHI_RAGE_DURATION,
  MAHI_RAGE_HIT_GAIN,
  MAHI_RAGE_MAX,
  MAKAD_TIER_HEIGHTS,
  NAGA_SWIM_SPEED_MULT,
  avastaTeleportOffsets,
  bhasmaWaterDrain,
  bhasmaWaterMoveScale,
  canBeMindControlled,
  gainMahiRage,
  isMahiRaging,
  mahiIncomingDamageScale,
  mahiRageDamageScale,
  makadFormScale,
  makadRadiantRadius,
  makadTierFromScale,
  mayurMindControlDuration,
  nagaSwimBoost,
  nagaSwimSpeedMultiplier,
  nextMakadTier,
  shouldFlipFaction,
} from '../../src/combat/CanonAvatars';
import {
  isWeatherMode,
  lightningFlashCurve,
  nextWeather,
  shouldAutoTriggerEclipse,
  weatherModifiers,
  wetSurfaceResponse,
} from '../../src/world/WeatherRules';
import {
  CAPTAIN_GUARD_BREAK_DAMAGE,
  QUESTS,
  QUEST_ORDER,
  SPEED_RING_COUNT,
  VILLAGER_COUNT,
  blitzScore,
  captainGuardBroken,
  isQuestId,
  medalFromTimeFraction,
  questMedal,
  questTimerFraction,
  rescueProgress,
  ringsRemaining,
} from '../../src/world/QuestRules';

describe('Mahi Red-Rage math', () => {
  it('builds rage near crimson banners and clamps at 100', () => {
    expect(MAHI_RAGE_BANNER_RATE).toBe(26);
    expect(MAHI_RAGE_BANNER_RADIUS).toBeGreaterThan(3);
    expect(gainMahiRage(0, true, 1)).toBe(26);
    expect(gainMahiRage(0, false, 1)).toBe(0);
    expect(gainMahiRage(90, true, 1)).toBe(MAHI_RAGE_MAX);
  });

  it('grants bonus rage when struck by red attacks and ignores negative dt', () => {
    expect(gainMahiRage(10, false, 1, true)).toBe(10 + MAHI_RAGE_HIT_GAIN);
    expect(gainMahiRage(10, true, 0.5, true)).toBe(10 + MAHI_RAGE_BANNER_RATE * 0.5 + MAHI_RAGE_HIT_GAIN);
    expect(gainMahiRage(40, true, -2)).toBe(40);
  });

  it('activates rage at full meter and applies +40% damage / +15% incoming damage', () => {
    expect(MAHI_RAGE_MAX).toBe(100);
    expect(isMahiRaging(100, false)).toBe(true);
    expect(isMahiRaging(60, true)).toBe(true);
    expect(isMahiRaging(99, false)).toBe(false);
    expect(mahiRageDamageScale(true)).toBe(MAHI_RAGE_DAMAGE_MULT);
    expect(mahiRageDamageScale(false)).toBe(1);
    expect(MAHI_RAGE_DAMAGE_MULT).toBe(1.4);
    expect(mahiIncomingDamageScale(true)).toBe(MAHI_RAGE_DEFENSE_MULT);
    expect(mahiIncomingDamageScale(false)).toBe(1);
    expect(MAHI_RAGE_DEFENSE_MULT).toBe(1.15);
  });

  it('drains the full rage meter across the 12 second duration', () => {
    expect(MAHI_RAGE_DRAIN * MAHI_RAGE_DURATION).toBeCloseTo(100, 6);
  });
});

describe('Bhasma water weakness', () => {
  it('drains HP only while standing in water', () => {
    expect(bhasmaWaterDrain(false, 1)).toBe(0);
    expect(bhasmaWaterDrain(true, 1)).toBe(BHASMA_WATER_DPS);
    expect(bhasmaWaterDrain(true, 0.5)).toBeCloseTo(BHASMA_WATER_DPS * 0.5, 6);
    expect(bhasmaWaterDrain(true, -1)).toBe(0);
  });

  it('slows Bhasma movement in water', () => {
    expect(bhasmaWaterMoveScale(true)).toBeLessThan(1);
    expect(bhasmaWaterMoveScale(false)).toBe(1);
  });
});

describe('Naga swim surge', () => {
  it('doubles speed only for Naga swimming inside water', () => {
    expect(NAGA_SWIM_SPEED_MULT).toBe(2);
    expect(nagaSwimSpeedMultiplier('naga', true, true)).toBe(2);
    expect(nagaSwimSpeedMultiplier('naga', true, false)).toBe(1);
    expect(nagaSwimSpeedMultiplier('naga', false, true)).toBe(1);
    expect(nagaSwimSpeedMultiplier('raj', true, true)).toBe(1);
  });

  it('boosts Naga sprint velocity in water', () => {
    expect(nagaSwimBoost(10, true)).toBe(20);
    expect(nagaSwimBoost(10, false)).toBe(10);
  });
});

describe('Mayur HypnoDance mind control', () => {
  it('lasts 6 seconds normally and 8 seconds in Ascended form', () => {
    expect(mayurMindControlDuration(false)).toBe(6);
    expect(mayurMindControlDuration(true)).toBe(8);
  });

  it('only converts living, uncontrolled demon scouts', () => {
    expect(canBeMindControlled({ alive: true, targetKind: 'enemy' })).toBe(true);
    expect(canBeMindControlled({ alive: true, targetKind: 'enemy', controlled: false })).toBe(true);
    expect(canBeMindControlled({ alive: true, targetKind: 'enemy', controlled: true })).toBe(false);
    expect(canBeMindControlled({ alive: true, targetKind: 'boss' })).toBe(false);
    expect(canBeMindControlled({ alive: true, targetKind: 'dummy' })).toBe(false);
    expect(canBeMindControlled({ alive: false, targetKind: 'enemy' })).toBe(false);
  });

  it('flips factions once per dance', () => {
    expect(shouldFlipFaction(false, 6)).toBe(true);
    expect(shouldFlipFaction(true, 6)).toBe(false);
    expect(shouldFlipFaction(false, 0)).toBe(false);
  });
});

describe('Makad Singh three-tier size shift', () => {
  it('cycles Normal → Giant → Mini → Normal', () => {
    expect(nextMakadTier('normal')).toBe('giant');
    expect(nextMakadTier('giant')).toBe('mini');
    expect(nextMakadTier('mini')).toBe('normal');
  });

  it('maps canon heights (0.65m / 1.9m / 4.2m) onto form scale multipliers', () => {
    expect(MAKAD_TIER_HEIGHTS).toEqual({ mini: 0.65, normal: 1.9, giant: 4.2 });
    expect(makadFormScale('normal', 1.9)).toBeCloseTo(1, 5);
    expect(makadFormScale('giant', 1.9)).toBeCloseTo(4.2 / 1.9, 5);
    expect(makadFormScale('mini', 1.9)).toBeCloseTo(0.65 / 1.9, 5);
    expect(makadFormScale('giant', 0)).toBeGreaterThan(0);
  });

  it('recovers the tier from current form scale', () => {
    expect(makadTierFromScale(2.2)).toBe('giant');
    expect(makadTierFromScale(1)).toBe('normal');
    expect(makadTierFromScale(0.35)).toBe('mini');
  });

  it('scales the radiation heat aura radius with tier', () => {
    expect(makadRadiantRadius('giant')).toBeGreaterThan(makadRadiantRadius('normal'));
    expect(makadRadiantRadius('normal')).toBeGreaterThan(makadRadiantRadius('mini'));
  });
});

describe('Avasta teleport dash steps', () => {
  it('produces ascending offsets for the chain teleport', () => {
    const offsets = avastaTeleportOffsets(9, AVASTA_TELEPORT_STEPS);
    expect(offsets.length).toBe(AVASTA_TELEPORT_STEPS);
    expect(offsets).toEqual([3, 6, 9]);
  });

  it('handles single-step and fractional step counts safely', () => {
    expect(avastaTeleportOffsets(5, 1)).toEqual([5]);
    expect(avastaTeleportOffsets(6, 0)).toEqual([6]);
  });
});

describe('Weather rules', () => {
  it('keeps clear weather neutral', () => {
    const mods = weatherModifiers('clear');
    expect(mods.rainCount).toBe(0);
    expect(mods.wetness).toBe(0);
    expect(mods.fogDensityMul).toBe(1);
    expect(mods.bloomBoost).toBe(1);
  });

  it('makes monsoon rainy and wet with dense fog', () => {
    const mods = weatherModifiers('monsoon');
    expect(mods.rainCount).toBeGreaterThan(100);
    expect(mods.wetness).toBeGreaterThan(0.5);
    expect(mods.fogDensityMul).toBeGreaterThan(1);
    expect(mods.exposureMul).toBeLessThan(1);
  });

  it('makes the demon eclipse pulse lightning faster with stronger bloom', () => {
    const eclipse = weatherModifiers('eclipse');
    const monsoon = weatherModifiers('monsoon');
    expect(eclipse.lightningInterval).toBeLessThan(monsoon.lightningInterval);
    expect(eclipse.bloomBoost).toBeGreaterThan(monsoon.bloomBoost);
    expect(eclipse.fogColor).not.toBe(monsoon.fogColor);
  });

  it('cycles weather in order and validates names', () => {
    expect(nextWeather('clear')).toBe('monsoon');
    expect(nextWeather('monsoon')).toBe('eclipse');
    expect(nextWeather('eclipse')).toBe('clear');
    expect(isWeatherMode('monsoon')).toBe(true);
    expect(isWeatherMode('snow')).toBe(false);
  });

  it('wets stone by lowering roughness and raising metalness within bounds', () => {
    const dry = wetSurfaceResponse(0.94, 0.02, 0);
    const wet = wetSurfaceResponse(0.94, 0.02, 0.85);
    expect(dry.roughness).toBe(0.94);
    expect(wet.roughness).toBeLessThan(dry.roughness);
    expect(wet.metalness).toBeGreaterThan(dry.metalness);
    const clamped = wetSurfaceResponse(0.05, 0.95, 5);
    expect(clamped.roughness).toBeGreaterThanOrEqual(0.08);
    expect(clamped.metalness).toBeLessThanOrEqual(0.95);
  });

  it('triggers the eclipse automatically only in Zohak phase 3', () => {
    expect(shouldAutoTriggerEclipse('zohak', 3)).toBe(true);
    expect(shouldAutoTriggerEclipse('zohak', 2)).toBe(false);
    expect(shouldAutoTriggerEclipse('asudhama', 3)).toBe(false);
    expect(shouldAutoTriggerEclipse(null, 3)).toBe(false);
  });

  it('shapes lightning flashes with a decaying curve', () => {
    expect(lightningFlashCurve(-0.1)).toBe(0);
    expect(lightningFlashCurve(1)).toBe(0);
    const mid = lightningFlashCurve(0.08);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThanOrEqual(1);
    expect(lightningFlashCurve(0.08, 0.5)).toBeGreaterThan(0);
  });
});

describe('Side quest rules', () => {
  it('defines all four living-city quests with timers and objectives', () => {
    expect(QUEST_ORDER).toEqual(['rings', 'rescue', 'bounty', 'blitz', 'kavach']);
    for (const id of QUEST_ORDER) {
      expect(QUESTS[id].id).toBe(id);
      expect(QUESTS[id].name.length).toBeGreaterThan(4);
      expect(QUESTS[id].description.length).toBeGreaterThan(20);
      expect(QUESTS[id].objective.length).toBeGreaterThan(10);
      expect(QUESTS[id].duration).toBeGreaterThan(0);
      expect(isQuestId(id)).toBe(true);
    }
    expect(isQuestId('unknown')).toBe(false);
  });

  it('awards gold, silver and bronze medals from remaining time', () => {
    expect(medalFromTimeFraction(0.9)).toBe('gold');
    expect(medalFromTimeFraction(0.5)).toBe('gold');
    expect(medalFromTimeFraction(0.49)).toBe('silver');
    expect(medalFromTimeFraction(0.25)).toBe('silver');
    expect(medalFromTimeFraction(0.1)).toBe('bronze');
    expect(medalFromTimeFraction(0)).toBe('bronze');
    expect(medalFromTimeFraction(-0.1)).toBe('none');
    expect(questMedal(false, 20, 24)).toBe('none');
    expect(questMedal(true, 18, 24)).toBe('gold');
    expect(questMedal(true, 4, 24)).toBe('bronze');
  });

  it('computes ring, rescue, blitz and timer progress safely', () => {
    expect(SPEED_RING_COUNT).toBe(6);
    expect(VILLAGER_COUNT).toBe(3);
    expect(ringsRemaining(6, 2)).toBe(4);
    expect(ringsRemaining(6, 9)).toBe(0);
    expect(rescueProgress(0, 3)).toBe(0);
    expect(rescueProgress(2, 3)).toBeCloseTo(2 / 3, 5);
    expect(rescueProgress(3, 3)).toBe(1);
    expect(rescueProgress(1, 0)).toBe(0);
    expect(blitzScore(8, 8, 10)).toBeGreaterThan(blitzScore(8, 8, 2));
    expect(blitzScore(4, 8, 10)).toBeLessThan(blitzScore(8, 8, 10));
    expect(blitzScore(1, 0, 10)).toBe(0);
    expect(questTimerFraction(12, 24)).toBe(0.5);
    expect(questTimerFraction(30, 24)).toBe(1);
    expect(questTimerFraction(5, 0)).toBe(0);
  });

  it('breaks the Demon Captain guard with heavy hits or parries only', () => {
    expect(CAPTAIN_GUARD_BREAK_DAMAGE).toBe(30);
    expect(captainGuardBroken(80, 20, true, false)).toBe(false);
    expect(captainGuardBroken(80, 30, true, false)).toBe(true);
    expect(captainGuardBroken(80, 12, false, false)).toBe(false);
    expect(captainGuardBroken(80, 5, false, true)).toBe(true);
    expect(captainGuardBroken(0, 5, false, false)).toBe(true);
  });
});
