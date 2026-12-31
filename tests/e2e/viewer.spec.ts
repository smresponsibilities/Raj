import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS } from '../../src/assets/manifest';

const EVIDENCE_DIR = path.join(process.cwd(), 'artifacts', 'e2e');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

test('viewer: loads assets, cross-fades clips, toggles lighting/skeleton/wireframe, 10-clone stress', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?mode=viewer&asset=raj');
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.mode === 'viewer' && window.__RAJ_DEBUG__?.viewer?.ready === true,
    undefined,
    { timeout: 90_000 },
  );

  // --- Raj baseline via debug API ---
  const rajState = await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState());
  await expect(page.locator('#viewer-audit-link')).toHaveAttribute('href', '?mode=audit');
  expect(rajState.id).toBe('raj');
  expect(rajState.clips).toContain('Idle');
  expect(rajState.clips).toContain('Attack1');
  expect(rajState.clips.length).toBeGreaterThanOrEqual(10);
  expect(rajState.triangles).toBe(ASSETS.raj.triangles);
  expect(rajState.stats.triangles).toBeGreaterThan(1000);
  expect(rajState.stats.calls).toBeGreaterThan(0);

  await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.playClip('Run'));
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.viewer!.getAssetState().clipTime > 0.05, undefined, {
    timeout: 10_000,
    polling: 100,
  });
  const runState = await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState());
  expect(runState.currentClip).toBe('Run');
  expect(runState.clipTime).toBeGreaterThan(0.05);

  // Speed control 0.25x-1.5x
  await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.setClipSpeed(1.5));
  expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).clipSpeed).toBeCloseTo(1.5, 4);
  await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.setClipSpeed(0.25));
  expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).clipSpeed).toBeCloseTo(0.25, 4);
  await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.setClipSpeed(1));

  // Lighting presets
  for (const mode of ['day', 'night', 'sunset'] as const) {
    await page.evaluate((m) => window.__RAJ_DEBUG__!.viewer!.setLighting(m), mode);
    expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).lighting).toBe(mode);
    await page.waitForTimeout(120);
  }

  // Skeleton + wireframe via real UI buttons
  await page.click('#viewer-skeleton');
  expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).skeleton).toBe(true);
  await page.click('#viewer-skeleton');
  expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).skeleton).toBe(false);
  await page.click('#viewer-wireframe');
  expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).wireframe).toBe(true);
  await page.click('#viewer-wireframe');
  expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).wireframe).toBe(false);

  // Spawn 10 clones stress test via real UI button, then clear
  await page.click('#viewer-clones');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.viewer!.getAssetState().clones === 10);
  const stress = await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState());
  expect(stress.clones).toBe(10);
  expect(stress.stats.calls).toBeGreaterThan(10);
  await page.waitForTimeout(300);
  await page.click('#viewer-clones');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.viewer!.getAssetState().clones === 0);

  // --- Real UI picker + screenshots for the four showcase assets ---
  const showcase = ['raj', 'kaka', 'kaalicharan', 'temple_spire'];
  for (const id of showcase) {
    await page.click(`.asset-pill[data-asset="${id}"]`);
    await page.waitForFunction((assetId) => window.__RAJ_DEBUG__?.viewer?.getAssetState().id === assetId, id, {
      timeout: 45_000,
    });
    const state = await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState());
    expect(state.id).toBe(id);
    expect(state.stats.triangles).toBeGreaterThan(1000);
    expect(state.stats.calls).toBeGreaterThan(0);
    if (id === 'kaka') {
      expect(state.clips).toContain('Fly');
      expect(state.clips).toContain('DiveBomb');
      await page.waitForTimeout(250);
      await page.click('.clip-pill[data-clip="Fly"]');
      await page.waitForFunction(() => window.__RAJ_DEBUG__!.viewer!.getAssetState().currentClip === 'Fly', undefined, {
        timeout: 10_000,
      });
      expect((await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getAssetState())).currentClip).toBe('Fly');
    }
    if (id === 'kaalicharan') {
      expect(state.clips).toContain('Idle');
      expect(state.joints).toBeGreaterThanOrEqual(14);
    }
    if (id === 'temple_spire') {
      expect(state.triangles).toBeGreaterThan(50000);
      expect(state.clips.length).toBe(0);
    }
    await page.waitForTimeout(350);
    const project = testInfo.project.name.includes('mobile') ? 'mobile' : 'desktop';
    const shotPath = path.join(EVIDENCE_DIR, `viewer-${id}-${project}.png`);
    await page.screenshot({ path: shotPath });
    const stat = fs.statSync(shotPath);
    expect(stat.size).toBeGreaterThan(20_000);
  }

  // Cross-check Kaka clip selection through the UI clip list (done during the showcase loop).
  expect(errors).toEqual([]);
});
