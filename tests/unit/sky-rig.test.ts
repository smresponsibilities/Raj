import { describe, expect, it } from 'vitest';
import {
  CAMERA_FAR,
  SKY_DOME_MATERIAL,
  SKY_DOME_RADIUS,
  SKY_MESH_MATERIAL,
  SKY_MESH_SCALE,
  SKY_MIN_CAMERA_FAR,
  SUN_GLOW_DISTANCE,
  skyFitsInCameraFar,
  skyRadius,
} from '../../src/engine/skyGeometry';

describe('r188 sky rig', () => {
  it('keeps the gradient dome and SkyMesh exempt from scene fog', () => {
    expect(SKY_DOME_MATERIAL.fog).toBe(false);
    expect(SKY_MESH_MATERIAL.fog).toBe(false);
  });

  it('keeps every sky shell strictly inside the camera far plane', () => {
    expect(CAMERA_FAR).toBeGreaterThanOrEqual(SKY_MIN_CAMERA_FAR);
    expect(CAMERA_FAR).toBeGreaterThan(skyRadius());
    expect(skyRadius()).toBe(Math.max(SKY_DOME_RADIUS, SKY_MESH_SCALE / 2));
    expect(skyFitsInCameraFar(CAMERA_FAR)).toBe(true);
    // Regression guard: a far plane equal to the sky radius still clips the shell.
    expect(skyFitsInCameraFar(skyRadius())).toBe(false);
    expect(skyFitsInCameraFar(CAMERA_FAR - 200)).toBe(false);
  });

  it('keeps the sun glow between the camera and both sky shells', () => {
    expect(SUN_GLOW_DISTANCE).toBeGreaterThan(0);
    expect(SUN_GLOW_DISTANCE).toBeLessThan(SKY_MESH_SCALE / 2);
    expect(SUN_GLOW_DISTANCE).toBeLessThan(SKY_DOME_RADIUS);
  });
});
