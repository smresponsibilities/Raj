import { test, expect } from '@playwright/test';
import { gameState, numState, saveShot, waitForGameReady } from './helpers';

test('mobile 390x844 touch HUD, joystick movement and ability input stay in viewport', async ({ page }, testInfo) => {
  test.setTimeout(260_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const isMobileProject = testInfo.project.name.includes('mobile');

  await page.goto('/?mode=training&hero=mayur');
  await waitForGameReady(page);
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'training' && s.state === 'playing' && s.heroId === 'mayur';
    },
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(600);

  // Layout fits the target viewport without horizontal overflow.
  const layout = await page.evaluate(() => {
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const rect = (sel: string): { left: number; right: number; top: number; bottom: number } | null => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const touchLayer = document.querySelector('.touch-layer');
    const dock = document.querySelector('.ability-dock');
    return {
      viewportW,
      viewportH,
      scrollWidth: document.documentElement.scrollWidth,
      hero: rect('.hero-cluster'),
      radar: rect('.radar-cluster'),
      touchActive: touchLayer ? touchLayer.classList.contains('is-active') : false,
      touchButtons: document.querySelectorAll('.touch-btn').length,
      dockDisplay: dock ? getComputedStyle(dock).display : 'missing',
    };
  });

  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.viewportW + 1);
  expect(layout.hero).not.toBeNull();
  expect(layout.hero!.right).toBeLessThanOrEqual(layout.viewportW + 1);
  expect(layout.hero!.right - layout.hero!.left).toBeLessThanOrEqual(layout.viewportW * 0.44 + 1);
  expect(layout.radar).not.toBeNull();
  expect(layout.radar!.right).toBeLessThanOrEqual(layout.viewportW + 1);
  expect(layout.touchButtons).toBeGreaterThanOrEqual(6);
  expect(layout.touchButtons).toBeLessThanOrEqual(9);
  if (isMobileProject) {
    expect(layout.viewportW).toBe(390);
    expect(layout.viewportH).toBe(844);
    expect(layout.touchActive).toBe(true);
    expect(layout.dockDisplay).toBe('none');
  } else {
    expect(layout.dockDisplay).not.toBe('none');
  }

  await saveShot(page, testInfo.project.name, 'mobile-hud');

  if (isMobileProject) {
    // Virtual joystick drag moves the player through the shared input intents.
    const joy = await page.locator('[data-ref="joystick"]').boundingBox();
    expect(joy).not.toBeNull();
    const cx = joy!.x + joy!.width / 2;
    const cy = joy!.y + joy!.height / 2;
    const before = await gameState(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 28, cy - 34, { steps: 5 });
    try {
      await page.waitForFunction(
        ([x0, z0]) => {
          const s = window.__RAJ_DEBUG__!.game!.getState();
          return Math.hypot(Number(s.x) - Number(x0), Number(s.z) - Number(z0)) > 0.5;
        },
        [before.x, before.z],
        { timeout: 10000 },
      );
    } finally {
      await page.mouse.up();
    }
    // Touch attack button triggers a real cast.
    const attackBtn = await page.locator('.touch-btn[data-touch="attack1"]').boundingBox();
    expect(attackBtn).not.toBeNull();
    const beforeCast = await numState(page, 'movesCast');
    await page.mouse.click(attackBtn!.x + attackBtn!.width / 2, attackBtn!.y + attackBtn!.height / 2);
    await page.waitForFunction(
      (b) => Number(window.__RAJ_DEBUG__!.game!.getState().movesCast) > b,
      beforeCast,
      { timeout: 8000 },
    );
  } else {
    // Desktop ability dock click casts the ultimate.
    const beforeCast = await numState(page, 'movesCast');
    await page.locator('[data-ref="ability-dock"] .ability-btn[data-slot="ultimate"]').click();
    await page.waitForFunction(
      (b) => Number(window.__RAJ_DEBUG__!.game!.getState().movesCast) > b,
      beforeCast,
      { timeout: 8000 },
    );
  }

  expect(errors).toEqual([]);
});
