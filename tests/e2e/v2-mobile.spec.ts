import { test, expect, type Page } from '@playwright/test';
import { gameState, waitForGameReady } from './helpers';

async function bootMobile(page: Page, hero = 'raj'): Promise<void> {
  await page.goto(`/?mode=sandbox&hero=${hero}&lighting=sunset`);
  await waitForGameReady(page);
  await page.waitForFunction(
    (h) => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'sandbox' && s.state === 'playing' && s.heroId === h;
    },
    hero,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(350);
}

async function tapDrawer(page: Page, action: string): Promise<void> {
  const toggle = await page.locator('[data-ref="drawer-toggle"]').boundingBox();
  expect(toggle, 'utility drawer toggle').not.toBeNull();
  await page.mouse.click(toggle!.x + toggle!.width / 2, toggle!.y + toggle!.height / 2);
  await expect(page.locator('[data-ref="utility-drawer"]')).toHaveClass(/is-open/, { timeout: 3000 });
  const item = await page.locator(`[data-drawer="${action}"]`).boundingBox();
  expect(item, `drawer item ${action}`).not.toBeNull();
  await page.mouse.click(item!.x + item!.width / 2, item!.y + item!.height / 2);
}

test('V2 mobile touch HUD: new combat buttons and quests overlay start a side quest', async ({ page }) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await bootMobile(page, 'raj');
  const layout = await page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll('.touch-btn')).map((el) => {
      const r = el.getBoundingClientRect();
      return { touch: (el as HTMLElement).dataset.touch ?? '', left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    return {
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      touchButtons: boxes.length,
      actions: boxes.map((b) => b.touch),
      outOfBounds: boxes.filter((b) => b.left < -1 || b.right > window.innerWidth + 1 || b.top < 0 || b.bottom > window.innerHeight + 1),
    };
  });
  expect(layout.viewportW).toBe(390);
  expect(layout.viewportH).toBe(844);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.viewportW + 1);
  expect(layout.touchButtons).toBeGreaterThanOrEqual(6);
  expect(layout.touchButtons).toBeLessThanOrEqual(9);
  for (const action of ['attack1', 'attack2', 'special', 'ultimate', 'dodge', 'jump', 'lockOn', 'belt', 'ascend']) {
    expect(layout.actions).toContain(action);
  }
  expect(layout.outOfBounds, JSON.stringify(layout.outOfBounds)).toEqual([]);

  await tapDrawer(page, 'quests');
  await expect(page.locator('[data-overlay="quests"]')).toHaveClass(/is-open/, { timeout: 5000 });
  await page.locator('[data-quest-pick="bounty"]').click();
  await page.waitForFunction(
    () => {
      const q = window.__RAJ_DEBUG__!.game!.getQuestState();
      return q.activeQuest === 'bounty' && q.captainActive === true;
    },
    undefined,
    { timeout: 6000 },
  );
  expect((await gameState(page)).quest).not.toBeNull();
  expect(errors).toEqual([]);
});

test('V2 mobile photo mode: touch Photo button opens director, 9:16 mask and PNG snapshot work', async ({ page }) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await bootMobile(page, 'mahi');
  await tapDrawer(page, 'photo');
  await page.waitForFunction(
    () => (window.__RAJ_DEBUG__!.game!.getState().photo as { mode: string }).mode === 'photo',
    undefined,
    { timeout: 6000 },
  );
  await expect(page.locator('[data-ref="photo-overlay"]')).toHaveClass(/is-open/, { timeout: 4000 });
  await page.locator('[data-photo-action="aspect"]').click();
  await expect(page.locator('[data-ref="frame-916"]')).toHaveClass(/is-visible/, { timeout: 3000 });
  await page.locator('[data-photo-action="snapshot"]').click();
  await page.waitForFunction(
    () => {
      const p = window.__RAJ_DEBUG__!.game!.getPhotoState();
      return p.snapshots >= 1 && p.lastSnapshotBytes > 4_000;
    },
    undefined,
    { timeout: 8000, polling: 100 },
  );
  const shot = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getPhotoState());
  expect(shot.lastSnapshotBytes).toBeGreaterThan(4_000);
  await page.locator('[data-photo-action="exit"]').click();
  await page.waitForFunction(
    () => (window.__RAJ_DEBUG__!.game!.getState().photo as { mode: string }).mode === 'off',
    undefined,
    { timeout: 5000 },
  );
  await expect(page.locator('[data-ref="photo-overlay"]')).not.toHaveClass(/is-open/);
  expect(errors).toEqual([]);
});

test('V2 mobile world menu: weather buttons and VS Battle start/exit through real touch UI', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await bootMobile(page, 'raj');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.spawnMenu(true));
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().spawnMenuOpen === true, undefined, {
    timeout: 6000,
  });
  await expect(page.locator('[data-overlay="spawn"]')).toHaveClass(/is-open/);
  await page.locator('[data-weather="monsoon"]').click();
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().weatherMode === 'monsoon', undefined, {
    timeout: 5000,
  });
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getWeather().rainActive > 50, undefined, {
    timeout: 6000,
    polling: 100,
  });
  expect((await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getWeather())).rainActive).toBeGreaterThan(50);
  await page.locator('[data-vs-select="a"]').selectOption('hero:kaka');
  await page.locator('[data-vs-select="b"]').selectOption('squad:demon_scout');
  await page.locator('[data-vs-start="1"]').click();
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().arenaMode === true, undefined, {
    timeout: 25000,
  });
  await expect(page.locator('[data-ref="arena-hud"]')).toHaveClass(/is-open/, { timeout: 5000 });
  await page.waitForTimeout(700);
  const arena = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getArenaState());
  expect(arena).not.toBeNull();
  expect(arena!.fighters.length).toBeGreaterThanOrEqual(4);
  expect(arena!.teamNames[0]).toContain('Kaka');
  await page.locator('[data-arena-action="stop"]').click();
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().arenaMode === false, undefined, {
    timeout: 10000,
  });
  await expect(page.locator('[data-ref="arena-hud"]')).not.toHaveClass(/is-open/);
  expect(errors).toEqual([]);
});
