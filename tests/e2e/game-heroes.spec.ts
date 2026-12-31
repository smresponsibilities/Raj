import { test, expect } from '@playwright/test';
import { HERO_ORDER, MOVESETS } from '../../src/combat/Movesets';
import { BOSS_IDS } from '../../src/assets/manifest';
import { gameState, numState, saveShot, waitFrames, waitForGameReady } from './helpers';

const ABILITY_KEYS: [string, string][] = [
  ['j', 'attack1'],
  ['k', 'attack2'],
  ['c', 'special'],
  ['r', 'ultimate'],
];

test('all 8 heroes cast 4-move kits, traversal toggles work, 20-swap VRAM gate holds, 4 bosses phase and die', async ({ page }, testInfo) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?mode=sandbox&hero=raj');
  await waitForGameReady(page);
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'sandbox' && s.state === 'playing' && s.heroId === 'raj';
    },
    undefined,
    { timeout: 30_000 },
  );
  expect((await gameState(page)).masterControl).toBe(true);
  await waitFrames(page, 3);

  // Warm up every hero once so GPU resources (including LOD uploads) are allocated before the VRAM gate.
  await page.evaluate(async (ids: string[]) => {
    const g = window.__RAJ_DEBUG__!.game!;
    for (const id of ids) {
      await g.swapHero(id);
      await new Promise<void>((resolve) => setTimeout(resolve, 500));
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }
  }, [...HERO_ORDER]);
  await waitFrames(page, 2);

  // --- 20-swap VRAM stability gate (before any ability VFX/pillars are instantiated) ---
  const vram = await page.evaluate(async (ids: string[]) => {
    const g = window.__RAJ_DEBUG__!.game!;
    const snaps: ReturnType<typeof g.vramSnapshot>[] = [];
    let failed = 0;
    for (let i = 0; i < 20; i++) {
      const ok = await g.swapHero(ids[(i + 1) % ids.length]);
      if (!ok) failed += 1;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      snaps.push(g.vramSnapshot());
    }
    return { snaps, failed, hero: g.getState().heroId };
  }, [...HERO_ORDER]);
  expect(vram.failed).toBe(0);
  const first = vram.snaps[0];
  const last = vram.snaps[vram.snaps.length - 1];
  for (const snap of vram.snaps) {
    expect(snap.registryGeometries, 'registry geometries must stay constant across swaps').toBe(first.registryGeometries);
    expect(snap.registryTextures, 'registry textures must stay constant across swaps').toBe(first.registryTextures);
  }
  expect(last.geometries, 'renderer geometries must not grow after 20 swaps').toBeLessThanOrEqual(first.geometries);
  expect(last.textures, 'renderer textures must not grow after 20 swaps').toBeLessThanOrEqual(first.textures);
  const monotonic =
    vram.snaps.every((s, i) => i === 0 || s.geometries >= vram.snaps[i - 1].geometries) && last.geometries > first.geometries;
  expect(monotonic, 'no monotonic geometry growth').toBe(false);
  await saveShot(page, testInfo.project.name, 'sandbox-vram');

  // --- All 8 heroes: four moves each + HUD labels ---
  for (const heroId of HERO_ORDER) {
    await page.evaluate((id) => window.__RAJ_DEBUG__!.game!.swapHero(id), heroId);
    await page.waitForFunction((id) => window.__RAJ_DEBUG__!.game!.getState().heroId === id, heroId, {
      timeout: 8000,
    });
    await waitFrames(page, 2);
    for (const [key, slot] of ABILITY_KEYS) {
      const before = await numState(page, 'movesCast');
      await page.keyboard.press(key);
      await page.waitForFunction(
        (b) => Number(window.__RAJ_DEBUG__!.game!.getState().movesCast) > b,
        before,
        { timeout: 8000 },
      );
      const moveSlot = slot as 'attack1' | 'attack2' | 'special' | 'ultimate';
      const expectedName = MOVESETS[heroId].moves[moveSlot].name;
      await expect(page.locator(`[data-slot-name="${slot}"]`).first()).toHaveText(expectedName, { timeout: 5000 });
    }
    expect(Number((await gameState(page)).hp)).toBeGreaterThan(0);
  }

  // --- Traversal toggles: Kaka true 3D flight, Makad Singh mini ↔ giant ---
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('kaka'));
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().heroId === 'kaka');
  await waitFrames(page, 2);
  await page.keyboard.press('g');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().flying === true, undefined, {
    timeout: 6000,
  });
  const flightY0 = await numState(page, 'y');
  await page.keyboard.down('Space');
  await page.waitForFunction(
    (y0) => Number(window.__RAJ_DEBUG__!.game!.getState().y) > y0 + 0.35,
    flightY0,
    { timeout: 8000 },
  );
  await page.keyboard.up('Space');
  await page.keyboard.press('g');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().flying === false, undefined, {
    timeout: 6000,
  });

  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('makad_singh'));
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().heroId === 'makad_singh');
  await waitFrames(page, 2);
  // Three-tier size shift: normal → giant (4.2m) → mini (0.65m) → normal → giant.
  await page.keyboard.press('g');
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().formScale) > 1.4, undefined, {
    timeout: 6000,
  });
  await page.keyboard.press('g');
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().formScale) < 0.7, undefined, {
    timeout: 6000,
  });
  await page.keyboard.press('g');
  await page.waitForFunction(
    () => {
      const s = Number(window.__RAJ_DEBUG__!.game!.getState().formScale);
      return s >= 0.7 && s <= 1.4;
    },
    undefined,
    { timeout: 6000 },
  );
  await page.keyboard.press('g');
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().formScale) > 1.4, undefined, {
    timeout: 6000,
  });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('raj'));
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().heroId === 'raj');
  await waitFrames(page, 3);

  // --- All 4 canon bosses: spawn, 3 phases, defeat ---
  for (const bossId of BOSS_IDS) {
    await page.evaluate((id) => {
      const g = window.__RAJ_DEBUG__!.game!;
      g.clearCombat();
      g.spawnEnemy(id);
    }, bossId);
    await page.waitForFunction(
      (id) => {
        const b = window.__RAJ_DEBUG__!.game!.getBossState();
        return b !== null && b.id === id && b.active && !b.introActive;
      },
      bossId,
      { timeout: 30_000 },
    );
    const initial = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getBossState());
    expect(initial?.phase).toBe(1);
    expect(initial?.hp).toBe(initial?.maxHp);
    const maxHp = initial?.maxHp ?? 0;
    await page.evaluate((dmg) => window.__RAJ_DEBUG__!.game!.damageBoss(dmg), Math.round(maxHp * 0.4));
    await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getBossState()?.phase === 2, undefined, {
      timeout: 8000,
    });
    await page.evaluate((dmg) => window.__RAJ_DEBUG__!.game!.damageBoss(dmg), Math.round(maxHp * 0.3));
    await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getBossState()?.phase === 3, undefined, {
      timeout: 8000,
    });
    await page.evaluate(() => window.__RAJ_DEBUG__!.game!.defeatBoss());
    await page.waitForFunction(
      (id) => {
        const b = window.__RAJ_DEBUG__!.game!.getBossState();
        return b !== null && b.id === id && b.dead === true;
      },
      bossId,
      { timeout: 8000 },
    );
  }
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.clearEnemies());
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().enemiesAlive === 0, undefined, {
    timeout: 8000,
  });

  expect(errors).toEqual([]);
});
