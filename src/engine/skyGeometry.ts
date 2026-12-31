/**
 * Sky shell geometry contract shared by RendererSetup and the unit suite.
 *
 * Three r188 traps this module pins down:
 *  - `SkyMesh.turbidity` is deprecated: haze is driven by `mieCoefficient` alone,
 *    so no code may assign `turbidity` (a stray assignment silently no-ops).
 *  - The gradient dome and SkyMesh must never receive scene fog: the world's
 *    linear Fog (65-270 m in clear weather) would wash the sky to flat grey.
 *  - Both shells are re-centred on the camera every frame, so their radius must
 *    stay strictly inside `camera.far` or walking to Mystic City's edge clips
 *    the sky open into the indigo clear colour.
 */

/** Radius of the camera-locked gradient fallback dome, in metres. */
export const SKY_DOME_RADIUS = 240;

/** SkyMesh scale: r188 SkyMesh is a unit box, so half-extent is this / 2. */
export const SKY_MESH_SCALE = 460;

/** Additive sun-glow sprite distance from the camera (inside both shells). */
export const SUN_GLOW_DISTANCE = 150;

/** Camera far plane, in metres. */
export const CAMERA_FAR = 560;

/** Floor the far plane may never drop below (rain / eclipse presets included). */
export const SKY_MIN_CAMERA_FAR = 500;

export interface SkyFogSpec {
  /** Always false: sky shells are fog-exempt. */
  fog: false;
  depthWrite: boolean;
}

/** Gradient dome material flags (map/side/renderOrder are added by the caller). */
export const SKY_DOME_MATERIAL: Readonly<SkyFogSpec> = Object.freeze({
  fog: false,
  depthWrite: false,
});

/** SkyMesh material flags applied after construction. */
export const SKY_MESH_MATERIAL: Readonly<SkyFogSpec> = Object.freeze({
  fog: false,
  depthWrite: true,
});

/** Largest sky shell radius the camera must be able to see. */
export function skyRadius(): number {
  return Math.max(SKY_DOME_RADIUS, SKY_MESH_SCALE / 2);
}

/** True when every sky shell and its far plane satisfy the r188 clipping gate. */
export function skyFitsInCameraFar(cameraFar: number = CAMERA_FAR): boolean {
  return cameraFar >= SKY_MIN_CAMERA_FAR && cameraFar > skyRadius();
}
