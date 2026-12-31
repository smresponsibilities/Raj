import { describe, expect, it } from 'vitest';
import { HERO_IDS } from '../../src/assets/manifest';
import { MOVESETS } from '../../src/combat/Movesets';
import {
  ASCENDED_FORMS,
  ASCENDED_SCALE,
  ascendDamageMultiplier,
  ascendOrRevert,
  ascendScale,
  getAscendedMoveset,
  isAscendedUnlocked,
} from '../../src/combat/Mahashakti';

describe('Mahashakti Ascended forms', () => {
  it('defines an ascended form for all 8 canon heroes', () => {
    expect(Object.keys(ASCENDED_FORMS).sort()).toEqual([...HERO_IDS].sort());
    for (const id of HERO_IDS) {
      const form = ASCENDED_FORMS[id];
      expect(form.heroId).toBe(id);
      expect(form.name).toContain('Mahashakti');
      expect(form.title.length).toBeGreaterThan(3);
      expect(form.ultimateName.length).toBeGreaterThan(4);
      expect(form.features.length).toBeGreaterThanOrEqual(3);
      expect(form.scale).toBeGreaterThan(1);
      expect(form.damageMultiplier).toBeGreaterThan(1);
      expect(typeof form.auraColor).toBe('number');
    }
  });

  it('keeps ascended forms cached and never mutates base movesets', () => {
    const baseUlt = MOVESETS.raj.moves.ultimate.damage;
    const first = getAscendedMoveset('raj');
    const second = getAscendedMoveset('raj');
    expect(first).toBe(second);
    expect(first).not.toBe(MOVESETS.raj);
    expect(MOVESETS.raj.moves.ultimate.damage).toBe(baseUlt);
    expect(first.moves.ultimate.name).toBe('Chakra Storm Barrage');
  });

  it('boosts every ascended ultimate above its base damage', () => {
    for (const id of HERO_IDS) {
      const base = MOVESETS[id].moves.ultimate;
      const ascended = getAscendedMoveset(id).moves.ultimate;
      expect(ascended.damage, id).toBeGreaterThan(base.damage);
      expect(ascended.name, id).not.toBe(base.name);
      expect(ascended.color).toBe(ASCENDED_FORMS[id].auraColor);
    }
  });

  it('gives Raj a 14-hit chakra storm barrage with pillar-breaking shockwaves', () => {
    const m = getAscendedMoveset('raj');
    expect(m.moves.ultimate.hits).toBe(14);
    expect(m.moves.ultimate.breakPillars).toBe(true);
    expect(m.moves.special.name).toBe('Ascended Chakra Pulse');
    expect(m.moves.special.hits).toBe(2);
    expect(m.moves.special.breakPillars).toBe(true);
  });

  it('gives Mahi tectonic spike slams', () => {
    const m = getAscendedMoveset('mahi');
    expect(m.moves.special.name).toBe('Tectonic Spike Slam');
    expect(m.moves.special.radius).toBe(7);
    expect(m.moves.special.breakPillars).toBe(true);
    expect(m.moves.ultimate.name).toBe('Tectonic Shatter');
    expect(m.moves.ultimate.hits).toBe(6);
  });

  it('gives Bhasma ascended meteor rain with a wider zone', () => {
    const m = getAscendedMoveset('bhasma');
    expect(m.moves.ultimate.name).toBe('Meteor Rain');
    expect(m.moves.ultimate.hits).toBe(5);
    expect(m.moves.ultimate.radius).toBe(9.5);
    expect(m.moves.attack1.name).toBe('Ascended Meteor Ember');
  });

  it('gives Kaka a twin sonic dive and aerial kick chains', () => {
    const m = getAscendedMoveset('kaka');
    expect(m.moves.ultimate.name).toBe('Twin Sonic Dive');
    expect(m.moves.ultimate.radius).toBe(8.2);
    expect(m.moves.attack1.hits).toBe(2);
    expect(m.moves.attack1.name).toBe('Ascended Talon Kick');
  });

  it('gives Makad Singh a colossal web domain and extended snare', () => {
    const m = getAscendedMoveset('makad_singh');
    expect(m.moves.attack1.stun).toBe(3);
    expect(m.moves.ultimate.name).toBe('Colossal Web Domain');
    expect(m.moves.ultimate.hits).toBe(7);
    expect(m.moves.attack2.radius).toBe(5);
  });

  it('gives Naga an abyssal serpent storm with stronger venom holds', () => {
    const m = getAscendedMoveset('naga');
    expect(m.moves.special.name).toBe('Abyssal Coil Crush');
    expect(m.moves.special.stun).toBe(1.6);
    expect(m.moves.ultimate.hits).toBe(5);
    expect(m.moves.ultimate.name).toBe('Abyssal Serpent Storm');
  });

  it('gives Mayur celestial feather tempest and longer mind-control dances', () => {
    const m = getAscendedMoveset('mayur');
    expect(m.moves.attack1.hits).toBe(7);
    expect(m.moves.attack2.homing).toBe(9.5);
    expect(m.moves.special.stun).toBe(4);
    expect(m.moves.ultimate.name).toBe('Celestial Feather Tempest');
  });

  it('gives Avasta celestial overdrive with sweeping hyper-beam hits', () => {
    const m = getAscendedMoveset('avasta');
    const form = ASCENDED_FORMS.avasta;
    expect(m.moves.ultimate.name).toBe('Celestial Overdrive');
    expect(m.moves.ultimate.hits).toBe(5);
    expect(m.moves.ultimate.damage).toBe(Math.round(110 * form.damageMultiplier));
    expect(m.moves.attack1.hits).toBe(3);
  });

  it('boosts ascended movement speed and jump velocity for every hero', () => {
    for (const id of HERO_IDS) {
      const base = MOVESETS[id];
      const asc = getAscendedMoveset(id);
      expect(asc.movement.runSpeed).toBeGreaterThan(base.movement.runSpeed);
      expect(asc.movement.sprintSpeed).toBeGreaterThan(base.movement.sprintSpeed);
      expect(asc.movement.jumpVelocity).toBeGreaterThan(base.movement.jumpVelocity);
      expect(asc.traversal.name.startsWith('Ascended ')).toBe(true);
      expect(asc.moves.attack2.damage).toBeGreaterThan(base.moves.attack2.damage);
    }
  });

  it('reports scale and damage multipliers consistent with the form table', () => {
    expect(ASCENDED_SCALE).toBeGreaterThan(1);
    for (const id of HERO_IDS) {
      expect(ascendScale(id)).toBe(ASCENDED_FORMS[id].scale);
      expect(ascendDamageMultiplier(id)).toBe(ASCENDED_FORMS[id].damageMultiplier);
    }
  });

  it('unlocks Mahashakti immediately in Sandbox and Training, and after Zohak in Adventure', () => {
    expect(isAscendedUnlocked('sandbox', false)).toBe(true);
    expect(isAscendedUnlocked('training', false)).toBe(true);
    expect(isAscendedUnlocked('adventure', false)).toBe(false);
    expect(isAscendedUnlocked('adventure', true)).toBe(true);
  });

  it('resolves ascend / revert transitions', () => {
    expect(ascendOrRevert(false, true)).toBe(true);
    expect(ascendOrRevert(false, false)).toBe(false);
    expect(ascendOrRevert(true, false)).toBe(false);
    expect(ascendOrRevert(true, true)).toBe(false);
  });
});
