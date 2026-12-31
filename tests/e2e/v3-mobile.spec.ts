import { test, expect, type Page } from '@playwright/test';
import { waitForGameReady } from './helpers';

async function bootMobile(page: Page): Promise<void> {
  await page.goto('/?mode=sandbox&hero=raj&lighting=sunset');
  await waitForGameReady(page);
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'sandbox' && s.state === 'playing';
    },
    undefined,
    { timeout: 90_000 },
  );
  await page.waitForTimeout(350);
}

interface RectInfo {
  touch: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

async function readTouchLayout(page: Page): Promise<{
  viewport: { w: number; h: number };
  scrollWidth: number;
  count: number;
  core: string[];
  outOfBounds: RectInfo[];
  overlaps: string[];
  tooSmall: string[];
  touchActive: boolean;
}> {
  return page.evaluate(() => {
    const els: HTMLElement[] = Array.from(document.querySelectorAll('.touch-btn'));
    const joystick = document.querySelector('.joystick-zone') as HTMLElement | null;
    const rects: RectInfo[] = els.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        touch: el.dataset.touch ?? '',
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
      };
    });
    const all = [...rects];
    if (joystick) {
      const r = joystick.getBoundingClientRect();
      all.push({ touch: 'joystick', left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    const overlaps: string[] = [];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 0.5 && oy > 0.5) overlaps.push(`${a.touch}×${b.touch}`);
      }
    }
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
      count: rects.length,
      core: rects.map((r) => r.touch),
      outOfBounds: all.filter(
        (b) => b.left < -1 || b.right > window.innerWidth + 1 || b.top < -1 || b.bottom > window.innerHeight + 1,
      ),
      overlaps,
      tooSmall: rects.filter((r) => r.right - r.left < 28 || r.bottom - r.top < 28).map((r) => r.touch),
      touchActive: document.querySelector('.touch-layer')?.classList.contains('is-active') ?? false,
    };
  });
}

test('V3 mobile touch clusters: portrait 390x844 and landscape 844x390 have zero overlap', async ({ page }) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await bootMobile(page);

  const coreActions = ['attack1', 'attack2', 'special', 'ultimate', 'dodge', 'jump', 'lockOn', 'belt', 'ascend'];

  const portrait = await readTouchLayout(page);
  expect(portrait.viewport).toEqual({ w: 390, h: 844 });
  expect(portrait.touchActive).toBe(true);
  expect(portrait.count).toBeGreaterThanOrEqual(6);
  expect(portrait.count).toBeLessThanOrEqual(9);
  for (const action of coreActions) expect(portrait.core).toContain(action);
  expect(portrait.overlaps, `portrait overlaps: ${portrait.overlaps.join(', ')}`).toEqual([]);
  expect(portrait.outOfBounds, JSON.stringify(portrait.outOfBounds)).toEqual([]);
  expect(portrait.tooSmall, `portrait small buttons: ${portrait.tooSmall.join(', ')}`).toEqual([]);
  expect(portrait.scrollWidth).toBeLessThanOrEqual(portrait.viewport.w + 1);

  // Rotate to landscape (844x390) and re-check the adaptive cluster.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(500);
  const landscape = await readTouchLayout(page);
  expect(landscape.viewport).toEqual({ w: 844, h: 390 });
  expect(landscape.touchActive).toBe(true);
  expect(landscape.count).toBeGreaterThanOrEqual(6);
  expect(landscape.count).toBeLessThanOrEqual(9);
  expect(landscape.overlaps, `landscape overlaps: ${landscape.overlaps.join(', ')}`).toEqual([]);
  expect(landscape.outOfBounds, JSON.stringify(landscape.outOfBounds)).toEqual([]);
  expect(landscape.tooSmall, `landscape small buttons: ${landscape.tooSmall.join(', ')}`).toEqual([]);
  expect(landscape.scrollWidth).toBeLessThanOrEqual(landscape.viewport.w + 1);

  // Reset back to portrait to leave the device-like viewport intact.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});
