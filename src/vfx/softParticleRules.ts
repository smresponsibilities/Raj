/** Pure quality gating for TSL soft particles (desktop/High only; off on touch GPUs). */

export type SoftParticlePreset = 'high' | 'medium' | 'mobile';

/**
 * Soft particles sample the viewport depth texture, which adds a depth resolve
 * and render-pass split on tile-based mobile GPUs (iPhone). Keep them enabled
 * only on Desktop / High and force them off for touch devices and lower presets.
 */
export function softParticlesEnabled(preset: SoftParticlePreset, isTouch: boolean): boolean {
  return preset === 'high' && !isTouch;
}

export const SOFT_PARTICLE_FADE_METERS = 1.4;
