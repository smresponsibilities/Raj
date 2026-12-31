import { describe, expect, it } from 'vitest';
import {
  QUESTS,
  SPEED_RING_COUNT,
  collectRing,
  questMedal,
  startRingRun,
  tickRingRun,
} from '../../src/world/QuestRules';

describe('Rooftop Speed Ring run', () => {
  it('starts active with the full quest timer and zero rings collected', () => {
    const run = startRingRun();
    expect(run.status).toBe('active');
    expect(run.total).toBe(SPEED_RING_COUNT);
    expect(run.collected).toBe(0);
    expect(run.timeLeft).toBe(QUESTS.rings.duration);
    expect(run.duration).toBe(QUESTS.rings.duration);
    expect(run.medal).toBe('none');
  });

  it('counts down to exactly zero and settles in the timeout fail state', () => {
    let run = startRingRun();
    for (let i = 0; i < 56; i++) {
      run = tickRingRun(run, 0.5);
    }
    expect(run.timeLeft).toBe(0);
    expect(run.status).toBe('failed');
    expect(run.medal).toBe('none');
    // A failed run is terminal and never ticks negative.
    const again = tickRingRun(run, 10);
    expect(again.status).toBe('failed');
    expect(again.timeLeft).toBe(0);
    expect(collectRing(run).collected).toBe(0);
  });

  it('stays active while time remains and ignores non-positive dt', () => {
    const start = startRingRun();
    expect(tickRingRun(start, 0)).toBe(start);
    expect(tickRingRun(start, -1)).toBe(start);
    const mid = tickRingRun(start, 10);
    expect(mid.status).toBe('active');
    expect(mid.timeLeft).toBeCloseTo(18, 6);
  });

  it('awards a gold medal on full completion with over half the timer left', () => {
    let run = startRingRun();
    run = tickRingRun(run, 3);
    for (let i = 0; i < SPEED_RING_COUNT; i++) {
      run = collectRing(run);
    }
    expect(run.status).toBe('completed');
    expect(run.collected).toBe(SPEED_RING_COUNT);
    expect(run.timeLeft).toBeCloseTo(25, 6);
    expect(run.medal).toBe('gold');
    expect(run.medal).toBe(questMedal(true, run.timeLeft, run.duration));
  });

  it('awards silver or bronze when rings are completed late and never double-collects', () => {
    let silver = startRingRun();
    silver = tickRingRun(silver, 18);
    for (let i = 0; i < SPEED_RING_COUNT; i++) silver = collectRing(silver);
    expect(silver.status).toBe('completed');
    expect(silver.medal).toBe('silver');

    let bronze = startRingRun();
    bronze = tickRingRun(bronze, 24);
    for (let i = 0; i < SPEED_RING_COUNT; i++) bronze = collectRing(bronze);
    expect(bronze.status).toBe('completed');
    expect(bronze.medal).toBe('bronze');
    expect(collectRing(bronze).collected).toBe(SPEED_RING_COUNT);
  });

  it('fails instead of completing when the clock reaches zero before the last ring', () => {
    let run = startRingRun();
    run = tickRingRun(run, 27.5);
    run = collectRing(run);
    expect(run.status).toBe('active');
    run = tickRingRun(run, 0.6);
    expect(run.status).toBe('failed');
    expect(run.collected).toBe(1);
  });
});
