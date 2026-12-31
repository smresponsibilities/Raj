import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, BOSS_IDS, CITY_IDS, HERO_IDS, getAsset } from '../../src/assets/manifest';

const ROOT = process.cwd();
const STANDARD_CLIPS = [
  'Idle', 'Run', 'Jump', 'Attack1', 'Attack2', 'Special', 'Ultimate', 'Transform', 'HitReact', 'Defeat',
];

describe('typed asset manifest', () => {
  it('lists all 17 assets with unique ids', () => {
    const entries = Object.values(ASSETS);
    expect(entries.length).toBe(17);
    expect(new Set(entries.map((e) => e.id)).size).toBe(17);
    expect(HERO_IDS.length).toBe(8);
    expect(BOSS_IDS.length).toBe(4);
    expect(CITY_IDS.length).toBe(4);
  });

  it('matches byte sizes and presence of every committed GLB', () => {
    for (const entry of Object.values(ASSETS)) {
      const filePath = path.join(ROOT, 'public', entry.path);
      expect(fs.existsSync(filePath), filePath).toBe(true);
      expect(fs.statSync(filePath).size, entry.id).toBe(entry.bytes);
      expect(entry.bytes).toBeGreaterThan(100_000);
      expect(entry.triangles).toBeGreaterThan(1000);
      expect(entry.path.startsWith('assets/models/')).toBe(true);
    }
  });

  it('records complete canonical clip lists for every character', () => {
    for (const entry of Object.values(ASSETS)) {
      if (entry.kind === 'city') continue;
      for (const clip of STANDARD_CLIPS) {
        expect(entry.clips, `${entry.id} missing ${clip}`).toContain(clip);
      }
      expect(entry.joints).toBeGreaterThanOrEqual(14);
      expect(entry.height).toBeGreaterThan(0);
    }
  });

  it('keeps capsule specs and camera offsets consistent with canon height', () => {
    for (const entry of Object.values(ASSETS)) {
      expect(entry.capsule.radius).toBeGreaterThanOrEqual(0);
      if (entry.kind !== 'city') {
        expect(entry.capsule.radius).toBeGreaterThan(0.2);
        expect(entry.capsule.halfHeight).toBeCloseTo(entry.height / 2 - entry.capsule.radius, 2);
        expect(entry.camera.distance).toBeGreaterThan(4);
        expect(entry.camera.fov).toBeGreaterThanOrEqual(50);
      }
    }
  });

  it('declares canon weaknesses explicitly', () => {
    expect(getAsset('mahi').weakness).toBe('red');
    expect(getAsset('bhasma').weakness).toBe('water');
    expect(getAsset('raj').weakness).toBe('none');
    expect(getAsset('asudhama').kind).toBe('boss');
    expect(getAsset('temple_spire').nodes).toEqual(['Temple_Spire']);
  });
});
