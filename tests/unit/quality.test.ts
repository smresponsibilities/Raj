import { describe, expect, it } from 'vitest';
import { SOFT_PARTICLE_FADE_METERS, softParticlesEnabled } from '../../src/vfx/softParticleRules';

describe('V3 quality gating', () => {
  it('enables TSL soft particles only on Desktop / High quality', () => {
    expect(softParticlesEnabled('high', false)).toBe(true);
    expect(softParticlesEnabled('high', true)).toBe(false);
    expect(softParticlesEnabled('medium', false)).toBe(false);
    expect(softParticlesEnabled('mobile', false)).toBe(false);
    expect(softParticlesEnabled('mobile', true)).toBe(false);
  });

  it('keeps a short world-space fade distance', () => {
    expect(SOFT_PARTICLE_FADE_METERS).toBeGreaterThan(0.5);
    expect(SOFT_PARTICLE_FADE_METERS).toBeLessThan(3);
  });
});
