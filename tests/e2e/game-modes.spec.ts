import { test, expect } from '@playwright/test';
import { gameState, numState, pressAndWaitForCast, saveShot, waitForGameReady } from './helpers';

test('menu → sandbox → belt wheel → quick-swap → pillars → boss intro/fight → training', async ({ page }, testInfo) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await waitForGameReady(page);

  // --- Main menu ---
  await expect(page.locator('[data-overlay="menu"]')).toHaveClass(/is-open/);
  expect((await gameState(page)).menuOpen).toBe(true);
  await expect(page.locator('.mode-card[data-mode="adventure"]')).toBeVisible();
  await expect(page.locator('.mode-card[data-mode="sandbox"]')).toBeVisible();
  await expect(page.locator('.mode-card[data-mode="training"]')).toBeVisible();
  await saveShot(page, testInfo.project.name, 'menu');

  // --- Enter Sandbox as Kaka through the real menu UI ---
  await page.click('.mode-card[data-mode="sandbox"]');
  await page.click('.hero-card[data-hero="kaka"]');
  await page.click('[data-menu-action="start"]');
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'sandbox' && s.state === 'playing' && s.heroId === 'kaka';
    },
    undefined,
    { timeout: 30_000 },
  );
  const sandbox = await gameState(page);
  expect(sandbox.masterControl).toBe(true);
  expect(sandbox.masterControlUnlocked).toBe(true);
  expect((sandbox.unlockedHeroes as string[]).length).toBe(8);
  expect((sandbox.pillars as { total: number }).total).toBe(8);
  expect(String(sandbox.renderer).length).toBeGreaterThan(3);

  // --- Movement (camera-relative run) ---
  const beforeMove = await gameState(page);
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(
      ([x0, z0]) => {
        const s = window.__RAJ_DEBUG__!.game!.getState();
        return Math.hypot(Number(s.x) - Number(x0), Number(s.z) - Number(z0)) > 0.8;
      },
      [beforeMove.x, beforeMove.z],
      { timeout: 10_000 },
    );
  } finally {
    await page.keyboard.up('w');
  }

  // --- Jump + double jump ---
  await page.keyboard.press('Space');
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().y) > 0.25, undefined, { timeout: 6000 });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().y) > 2.1, undefined, { timeout: 6000 });
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().grounded === true, undefined, { timeout: 8000 });

  // --- Mystical Belt radial wheel: slow-motion time dilation ---
  await page.keyboard.press('q');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().beltOpen === true, undefined, { timeout: 5000 });
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().slowmo) < 0.6, undefined, { timeout: 8000 });
  await saveShot(page, testInfo.project.name, 'belt-wheel');
  await page.keyboard.press('q');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().beltOpen === false, undefined, { timeout: 5000 });
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().slowmo) > 0.8, undefined, { timeout: 8000 });

  // --- Mid-run quick-swap preserves velocity ---
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(
      () => {
        const s = window.__RAJ_DEBUG__!.game!.getState();
        return Math.hypot(Number(s.vx), Number(s.vz)) > 0.5;
      },
      undefined,
      { timeout: 15_000, polling: 100 },
    );
    const beforeSwap = await gameState(page);
    const speedBefore = Math.hypot(Number(beforeSwap.vx), Number(beforeSwap.vz));
    expect(speedBefore).toBeGreaterThan(0.5);
    await page.keyboard.press('v');
    await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().heroId === 'makad_singh', undefined, {
      timeout: 6000,
    });
    const afterSwap = await gameState(page);
    const speedAfter = Math.hypot(Number(afterSwap.vx), Number(afterSwap.vz));
    expect(speedAfter).toBeGreaterThan(speedBefore * 0.4);
  } finally {
    await page.keyboard.up('w');
  }

  // --- Mid-air quick-swap stays airborne and swaps hero ---
  await page.keyboard.press('Space');
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().y) > 0.2, undefined, { timeout: 6000 });
  await page.keyboard.press('v');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().heroId === 'naga', undefined, { timeout: 6000 });
  // Slow software-WebGL frames advance clamped simulation time, so a jump arc
  // can take well over 8 real seconds to land in CI.
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().grounded === true, undefined, { timeout: 25_000 });

  // --- Sandbox Spawn & World menu ---
  await page.keyboard.press('m');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().spawnMenuOpen === true, undefined, {
    timeout: 5000,
  });
  await expect(page.locator('[data-overlay="spawn"]')).toHaveClass(/is-open/);
  await page.click('[data-spawn="squad"]');
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().enemiesAlive) >= 3, undefined, {
    timeout: 8000,
  });
  await page.keyboard.press('m');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().spawnMenuOpen === false, undefined, {
    timeout: 5000,
  });
  await page.waitForFunction(
    () =>
      window.__RAJ_DEBUG__!.game!.getEnemyStates().some((e) => e.state === 'chase' || e.state === 'telegraph'),
    undefined,
    { timeout: 15_000 },
  );

  // --- Breakable pillar: 8 Voronoi debris chunks + 4s cleanup ---
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.breakPillar(0));
  await page.waitForFunction(
    () => {
      const p = window.__RAJ_DEBUG__!.game!.getPillars();
      return p.broken >= 1 && p.debris >= 8;
    },
    undefined,
    { timeout: 6000 },
  );
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getPillars().debris === 0, undefined, {
    timeout: 70_000,
  });

  // --- Adventure boss intro (skippable) + live fight + victory reward ---
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setMode('adventure', { mission: 0, hero: 'raj' }));
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'adventure' && s.introActive === true;
    },
    undefined,
    { timeout: 25_000 },
  );
  await expect(page.locator('.boss-intro')).toHaveClass(/is-visible/);
  await page.waitForTimeout(350);
  await saveShot(page, testInfo.project.name, 'boss-intro');
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.introActive === false && s.boss !== null && (s.boss as { active: boolean }).active === true;
    },
    undefined,
    { timeout: 12_000 },
  );
  await expect(page.locator('.boss-cluster')).toHaveClass(/is-visible/);
  const bossStart = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getBossState());
  expect(bossStart?.id).toBe('asudhama');
  expect(bossStart?.phase).toBe(1);

  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.teleport(0, -1));
  for (let i = 0; i < 4; i++) {
    await pressAndWaitForCast(page, 'j');
    await page.waitForTimeout(700);
    const boss = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getBossState());
    if (boss && boss.hp < boss.maxHp) break;
  }
  await page.waitForFunction(
    () => {
      const b = window.__RAJ_DEBUG__!.game!.getBossState();
      return b !== null && b.hp < b.maxHp;
    },
    undefined,
    { timeout: 8000 },
  );
  await saveShot(page, testInfo.project.name, 'boss-fight');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.defeatBoss());
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().resultOpen === true, undefined, {
    timeout: 30_000,
  });
  await expect(page.locator('[data-overlay="result"]')).toHaveClass(/is-open/);
  const reward = await page.locator('[data-overlay="result"] [data-result="reward"]').textContent();
  expect(reward ?? '').toContain('Makad Singh');
  await saveShot(page, testInfo.project.name, 'victory');  await page.locator('[data-overlay="result"] [data-result="actions"] button', { hasText: 'Main Menu' }).click();
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().menuOpen === true, undefined, {
    timeout: 10_000,
  });

  // --- Training mode: respawning dummy, combo counter, live DPS, rapid ultimate ---
  await page.click('.mode-card[data-mode="training"]');
  await page.click('.hero-card[data-hero="avasta"]');
  await page.click('[data-menu-action="start"]');
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'training' && s.state === 'playing' && s.heroId === 'avasta';
    },
    undefined,
    { timeout: 25_000 },
  );
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__!.game!.getEnemyStates().some((e) => e.id === 200 && e.state === 'dummy'),
    undefined,
    { timeout: 8000 },
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.teleport(0, 2.5));
  await pressAndWaitForCast(page, 'r');
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return Number(s.trainingDamage) > 0 && Number(s.combo) > 0;
    },
    undefined,
    { timeout: 8000 },
  );
  await expect(page.locator('[data-ref="dps-readout"]')).toContainText('DPS', { timeout: 5000 });
  // Rapid ultimate: training cooldown is 1.6s instead of 10s.
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__!.game!.getEnemyStates().some((e) => e.id === 200 && e.alive),
    undefined,
    { timeout: 5000 },
  );
  await page.waitForTimeout(3000);
  await pressAndWaitForCast(page, 'r');
  await saveShot(page, testInfo.project.name, 'training');

  // No uncaught runtime errors during the entire flow.
  expect(errors).toEqual([]);
});
