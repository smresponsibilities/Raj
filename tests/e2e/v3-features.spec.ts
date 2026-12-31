import { test, expect, type Page } from '@playwright/test';
import { waitForGameReady } from './helpers';

async function bootSandbox(page: Page, hero = 'raj'): Promise<void> {
  await page.goto(`/?mode=sandbox&hero=${hero}&lighting=sunset`);
  await waitForGameReady(page);
  await page.waitForFunction(
    (h) => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'sandbox' && s.state === 'playing' && s.heroId === h;
    },
    hero,
    { timeout: 90_000 },
  );
  await page.waitForTimeout(350);
}

test('V3 settings: renderer + resolution scale toggles persist and resolution changes live', async ({ page }) => {
  test.setTimeout(260_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await bootSandbox(page, 'raj');

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-overlay="pause"]')).toHaveClass(/is-open/, { timeout: 5000 });
  await page.locator('[data-pause-action="settings"]').click();
  await expect(page.locator('[data-overlay="settings"]')).toHaveClass(/is-open/, { timeout: 5000 });

  // Renderer + resolution rows exist with active defaults.
  await expect(page.locator('[data-renderer="auto"]')).toHaveClass(/is-active/);
  await expect(page.locator('[data-renderer="webgl2"]')).toHaveText(/Compatibility WebGL2/);
  await expect(page.locator('[data-resolution="native"]')).toHaveClass(/is-active/);
  await expect(page.locator('[data-resolution="0.75"]')).toHaveText('0.75x');
  await expect(page.locator('[data-resolution="1.0"]')).toHaveText('1.0x');

  // Resolution scale 0.75x applies live to the renderer pixel ratio and persists.
  await page.locator('[data-resolution="0.75"]').click();
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getSettings();
      const t = window.__RAJ_DEBUG__!.game!.getTelemetry();
      return s.resolutionScale === '0.75' && t.pixelRatio <= 0.76;
    },
    undefined,
    { timeout: 6000 },
  );
  await expect(page.locator('[data-resolution="0.75"]')).toHaveClass(/is-active/);
  const saved75 = await page.evaluate(() => JSON.parse(window.localStorage.getItem('raj_mystic_city_save_v2') ?? '{}'));
  expect(saved75?.settings?.resolutionScale).toBe('0.75');

  // 1.0x and Native round-trip through the same toggle row.
  await page.locator('[data-resolution="1.0"]').click();
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getTelemetry().pixelRatio <= 1.001, undefined, {
    timeout: 6000,
  });
  await page.locator('[data-resolution="native"]').click();
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getSettings().resolutionScale === 'native', undefined, {
    timeout: 6000,
  });
  const savedNative = await page.evaluate(() => JSON.parse(window.localStorage.getItem('raj_mystic_city_save_v2') ?? '{}'));
  expect(savedNative?.settings?.resolutionScale).toBe('native');

  await page.locator('[data-settings-close]').click();
  await page.locator('[data-pause-action="resume"]').click();
  expect(errors).toEqual([]);
});

test('V3 quality: soft-particle gating, GPU timer telemetry and GPU HUD row work with fallback', async ({ page }) => {
  test.setTimeout(260_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await bootSandbox(page, 'raj');

  // Desktop High starts with TSL soft particles enabled (touch devices auto-disable them).
  const isTouch = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getState().isTouch === true);
  if (!isTouch) {
    await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().softParticles === true, undefined, {
      timeout: 6000,
    });
  }
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setSetting('graphicsPreset', 'mobile'));
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().softParticles === false, undefined, {
    timeout: 6000,
  });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setSetting('graphicsPreset', 'high'));
  await page.waitForFunction(
    (touch) => window.__RAJ_DEBUG__!.game!.getState().softParticles === !touch,
    isTouch,
    { timeout: 6000 },
  );

  // r188 GPUTimer telemetry degrades gracefully to null when timestamps are unsupported.
  const telemetry = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry());
  expect(typeof telemetry.gpuTimingSupported).toBe('boolean');
  expect(telemetry.gpuMs === null || typeof telemetry.gpuMs === 'number').toBe(true);
  if (typeof telemetry.gpuMs === 'number') {
    expect(Number.isFinite(telemetry.gpuMs)).toBe(true);
    expect(telemetry.gpuMs).toBeGreaterThanOrEqual(0);
  }
  expect(typeof telemetry.pixelRatio).toBe('number');
  expect(telemetry.pixelRatio).toBeGreaterThan(0);

  // Pause HUD debug rows include the GPU frame time (or n/a).
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-overlay="pause"]')).toHaveClass(/is-open/, { timeout: 5000 });
  const statsText = await page.locator('[data-pause="stats"]').textContent();
  expect(statsText ?? '').toContain('GPU frame');
  expect(statsText ?? '').toMatch(/ms|n\/a/);
  expect(errors).toEqual([]);
});

test('V3 9:16 Shorts recorder: 1-tap Record Clip captures canvas + audio and produces a saveable clip', async ({ page }) => {
  test.setTimeout(260_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await bootSandbox(page, 'raj');

  await page.keyboard.press('p');
  await page.waitForFunction(
    () => (window.__RAJ_DEBUG__!.game!.getState().photo as { mode?: string }).mode === 'photo',
    undefined,
    { timeout: 8000 },
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('aspect'));
  await expect(page.locator('[data-ref="record-timer"]')).toHaveText('0:00.0');
  await expect(page.locator('[data-photo-action="record"]')).toContainText('Record Clip');
  await expect(page.locator('[data-photo-action="saveClip"]')).toBeDisabled();

  // 1-tap start: real UI button captures the 9:16 canvas stream + AudioEngine master-gain tap.
  await page.locator('[data-photo-action="record"]').click();
  await page.waitForFunction(
    () => {
      const r = window.__RAJ_DEBUG__!.game!.getRecorderState();
      return r.recording === true && r.elapsedMs >= 350 && r.audioTrack === true;
    },
    undefined,
    { timeout: 12000, polling: 100 },
  );
  const live = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getRecorderState());
  expect(live.recording).toBe(true);
  expect(live.paused).toBe(false);
  expect(live.audioTrack).toBe(true);
  await expect(page.locator('[data-photo-action="record"]')).toContainText('Stop Clip');
  await expect(page.locator('[data-ref="record-timer"]')).toHaveClass(/is-recording/);

  // 1-tap stop: tracks are released inside onstop after final chunks flush.
  await page.locator('[data-photo-action="record"]').click();
  await page.waitForFunction(
    () => {
      const r = window.__RAJ_DEBUG__!.game!.getRecorderState();
      return r.recording === false && r.clips >= 1 && r.lastBytes > 500;
    },
    undefined,
    { timeout: 20000, polling: 100 },
  );
  const clip = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getRecorderState());
  expect(clip.extension === 'mp4' || clip.extension === 'webm').toBe(true);
  expect(clip.mime.length).toBeGreaterThan(4);
  expect(clip.lastFilename).toMatch(/^raj-shorts-.*\.(mp4|webm)$/);
  expect(clip.lastBytes).toBeGreaterThan(500);
  expect(clip.audioTrack).toBe(true);
  await expect(page.locator('[data-photo-action="record"]')).toContainText('Record Clip');
  await expect(page.locator('[data-photo-action="saveClip"]')).toBeEnabled();
  await expect(page.locator('[data-photo-action="shareClip"]')).toBeEnabled();
  await page.locator('[data-photo-action="saveClip"]').click();
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('exit'));
  expect(errors).toEqual([]);
});
