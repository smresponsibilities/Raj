import { describe, expect, it } from 'vitest';
import {
  Rng,
  clamp,
  computeCapsuleHalfHeight,
  computeDashVelocity,
  damp,
  dampAngle,
  easeInOutCubic,
  easeOutCubic,
  wrapAngle,
  worldToRadar,
} from '../../src/engine/MathUtil';

describe('math utilities', () => {
  it('clamps and interpolates deterministically', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-2, 0, 1)).toBe(0);
    expect(damp(0, 10, 100, 1)).toBeCloseTo(10, 3);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5);
  });

  it('wraps angles and damps the short way around', () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 5);
    expect(wrapAngle(-Math.PI * 3)).toBeCloseTo(-Math.PI, 5);
    const from = Math.PI - 0.05;
    const to = -Math.PI + 0.05;
    const result = dampAngle(from, to, 50, 0.1);
    expect(Math.abs(wrapAngle(result - to))).toBeLessThan(Math.abs(wrapAngle(from - to)));
  });

  it('produces reproducible RNG streams', () => {
    const a = new Rng(1337);
    const b = new Rng(1337);
    const seqA = Array.from({ length: 8 }, () => a.next());
    const seqB = Array.from({ length: 8 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Rng(99).int(0, 3)).toBeGreaterThanOrEqual(0);
  });

  it('computes Rapier capsule half-heights matching the manifest contract', () => {
    expect(computeCapsuleHalfHeight(1.8, 0.36)).toBe(0.54);
    expect(computeCapsuleHalfHeight(2.0, 0.5)).toBe(0.5);
    expect(computeCapsuleHalfHeight(0.5, 0.4)).toBe(0.05);
  });

  it('falls back to facing direction for empty dash input', () => {
    const out = { x: 0, y: 0, z: 0 };
    computeDashVelocity(0, 0, 0, -1, 15, out);
    expect(out.x).toBe(0);
    expect(out.z).toBe(-15);
    computeDashVelocity(1, 0, 0, -1, 10, out);
    expect(out.x).toBeCloseTo(10, 5);
    expect(out.z).toBeCloseTo(0, 5);
  });

  it('maps world coordinates onto the minimap radar', () => {
    const out = { x: 0, y: 0 };
    worldToRadar(0, 0, 24, 120, out);
    expect(out.x).toBe(60);
    expect(out.y).toBe(60);
    worldToRadar(24, -24, 24, 120, out);
    expect(out.x).toBeCloseTo(120, 5);
    expect(out.y).toBeCloseTo(0, 5);
  });
});
