import { test, expect } from '@playwright/test';

test('audit mode: bundled Blender sheets and in-browser Capture Live Gallery runner', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?mode=audit');
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.mode === 'audit' && window.__RAJ_DEBUG__?.ready === true,
    undefined,
    { timeout: 30_000 },
  );

  // Bundled Blender 4-view sheets render and load inside the app.
  expect(await page.locator('.audit-sheet').count()).toBe(17);
  await page.waitForFunction(
    () => {
      const img = document.querySelector('.audit-sheet') as HTMLImageElement | null;
      return img !== null && img.complete && img.naturalWidth > 0;
    },
    undefined,
    { timeout: 20_000 },
  );
  await expect(page.locator('.audit-links a[href*="audit/"]')).toHaveCount(1);

  // Capture Live Gallery boots the sandbox in an iframe, renders 6 frames and reports telemetry.
  await page.locator('#audit-capture-live').click();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-ref="audit-live-card"]').length >= 6,
    undefined,
    { timeout: 240_000, polling: 500 },
  );
  const status = (await page.locator('[data-ref="audit-capture-status"]').textContent()) ?? '';
  expect(status).toContain('Captured 6/6');
  const firstCard = await page.evaluate(() => {
    const img = document.querySelector('.audit-live-card img') as HTMLImageElement | null;
    const card = document.querySelector('.audit-live-card') as HTMLElement | null;
    return {
      srcPrefix: img?.src.slice(0, 22) ?? '',
      width: img?.naturalWidth ?? 0,
      badges: card?.querySelectorAll('.audit-badge').length ?? 0,
      captureId: card?.dataset.captureId ?? '',
    };
  });
  expect(firstCard.srcPrefix).toBe('data:image/png;base64,');
  expect(firstCard.width).toBeGreaterThan(100);
  expect(firstCard.badges).toBeGreaterThanOrEqual(5);
  expect(firstCard.captureId).toBe('raj-sunset');
  expect(await page.locator('[data-ref="audit-live-card"] a[download]').count()).toBe(6);
  expect(errors).toEqual([]);
});
