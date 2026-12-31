import { cameraFar, cameraNear, float, linearDepth, smoothstep, viewportLinearDepth } from 'three/tsl';

/**
 * TSL depth-fade for soft particles (r188 has no built-in `softParticles` export).
 * Fades a fragment out as it approaches opaque scene geometry behind it, using
 * the r188 `viewportLinearDepth` / `linearDepth()` nodes and camera near/far.
 */
export function softParticles(fadeMeters = 1.4) {
  const range = Math.max(0.01, fadeMeters);
  const behindWorld = viewportLinearDepth.sub(linearDepth()).max(float(0)).mul(cameraFar.sub(cameraNear));
  return smoothstep(float(0), float(range), behindWorld);
}
