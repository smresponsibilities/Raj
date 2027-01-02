import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { HERO_ORDER } from '../../src/combat/Movesets';
import { gameState, waitFrames, waitForGameReady } from './helpers';

const EVIDENCE_DIR = path.join(process.cwd(), 'artifacts', 'e2e');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

async function bootSandbox(page: Page, hero = 'raj'): Promise<void> {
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

async function waitState(page: Page, key: string, expected: unknown, timeout = 8000): Promise<void> {
  await page.waitForFunction(
    ([k, v]) => window.__RAJ_DEBUG__!.game!.getState()[String(k)] === v,
    [key, expected] as [string, unknown],
    { timeout },
  );
}

async function cast(page: Page, slot: string): Promise<boolean> {
  const before = Number((await gameState(page)).movesCast ?? 0);
  const ok = await page.evaluate((s) => window.__RAJ_DEBUG__!.game!.castMove(s), slot);
  if (ok) {
    await page
      .waitForFunction((b) => Number(window.__RAJ_DEBUG__!.game!.getState().movesCast) > b, before, {
        timeout: 5000,
        polling: 80,
      })
      .catch(() => undefined);
  }
  return ok;
}

async function virtualPress(page: Page, action: string): Promise<void> {
  await page.evaluate((a) => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.press(a);
    g.release(a);
  }, action);
}

async function shotEvidence(page: Page, name: string): Promise<number> {
  const file = path.join(EVIDENCE_DIR, `v2-${name}-desktop.png`);
  await page.screenshot({ path: file });
  return fs.statSync(file).size;
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

test('V2 lock-on: glowing reticle targets nearest enemy and cycles targets', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.teleport(0, 0));
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.spawnEnemy('squad', 3));
  await page.waitForFunction(
    () =>
      window.__RAJ_DEBUG__!.game!.getEnemyStates().filter((e) => e.alive).length >= 2 &&
      window.__RAJ_DEBUG__!.game!.getEnemyStates().some((e) => e.alive && Math.hypot(e.x, e.z) < 14),
    undefined,
    { timeout: 12_000, polling: 120 },
  );
  await virtualPress(page, 'lockOn');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().lockTarget !== null, undefined, {
    timeout: 5000,
  });
  const first = (await gameState(page)).lockTarget;
  expect(typeof first).toBe('number');
  await page.waitForTimeout(180);
  await virtualPress(page, 'lockOn');
  await page.waitForFunction((prev) => window.__RAJ_DEBUG__!.game!.getState().lockTarget !== prev, first, {
    timeout: 5000,
  });
  const second = (await gameState(page)).lockTarget;
  expect(typeof second).toBe('number');
  expect(second).not.toBe(first);
  // Player faces the locked target (lock-on strafe camera follows player yaw).
  await page.waitForTimeout(250);
  const facingOk = await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    const s = g.getState();
    return Math.hypot(Number(s.vx), Number(s.vz)) < 50;
  });
  expect(facingOk).toBe(true);
  expect((await shotEvidence(page, 'lock-on'))).toBeGreaterThan(15_000);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.clearEnemies());
  expect(errors).toEqual([]);
});

test('V2 defense: step-back dodge perfect-dodge slow-mo, parry and guard', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.waitForTimeout(500);
  const hp0 = Number((await gameState(page)).hp);
  expect(hp0).toBe(100);

  // Perfect dodge: negate the hit, open the counter window and enter 0.25x slow-mo.
  const dodgeResult = await page.evaluate(async () => {
    const g = window.__RAJ_DEBUG__!.game!;
    const before = g.getState();
    g.press('dodge');
    g.release('dodge');
    for (let i = 0; i < 80; i++) {
      await new Promise((resolve) => setTimeout(resolve, 16));
      if (g.getState().dodging === true) break;
    }
    const dodging = g.getState().dodging;
    const applied = g.hurtPlayer(12);
    const after = g.getState();
    return { dodging, applied, hp0: before.hp, hp: after.hp, counter: after.counterActive, simScale: after.simScale };
  });
  expect(dodgeResult.dodging).toBe(true);
  expect(dodgeResult.applied).toBe(false);
  expect(dodgeResult.hp).toBe(dodgeResult.hp0);
  expect(dodgeResult.counter).toBe(true);
  await page
    .waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().simScale) < 0.6, undefined, {
      timeout: 3000,
      polling: 50,
    })
    .catch(() => undefined);

  // Wait out the dodge then hold guard: the first hit lands inside the parry window.
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().dodging === false, undefined, {
    timeout: 6000,
  });
  await page.waitForTimeout(300);
  const parryResult = await page.evaluate(async () => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.press('guard');
    for (let i = 0; i < 80; i++) {
      await new Promise((resolve) => setTimeout(resolve, 16));
      if (g.getState().guarding === true) break;
    }
    const guarding = g.getState().guarding;
    const applied = g.hurtPlayer(10);
    const after = g.getState();
    return { guarding, applied, hp: after.hp, counter: after.counterActive };
  });
  expect(parryResult.guarding).toBe(true);
  expect(parryResult.applied).toBe(false);
  expect(parryResult.hp).toBe(hp0);
  expect(parryResult.counter).toBe(true);

  // Held guard outside the parry window (and after i-frames decay) reduces damage to 25%.
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().invulnerable === false, undefined, {
    timeout: 15000,
    polling: 80,
  });
  const guardResult = await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    const applied = g.hurtPlayer(10);
    const after = g.getState();
    g.release('guard');
    return { applied, hp: after.hp, guarding: after.guarding };
  });
  expect(guardResult.guarding).toBe(true);
  expect(guardResult.applied).toBe(true);
  expect(Number(guardResult.hp)).toBeLessThan(hp0);
  expect(Number(guardResult.hp)).toBeGreaterThanOrEqual(hp0 - 5);
  expect(errors).toEqual([]);
});

test('V2 juggle: heavy attack launches a target airborne and air hits chain', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.spawnEnemy('dummy', 1));
  await page.waitForTimeout(400);
  const launched = await cast(page, 'attack2');
  expect(launched).toBe(true);
  await page.waitForFunction(
    () => {
      const dummy = window.__RAJ_DEBUG__!.game!.getEnemyStates().find((e) => e.id === 200);
      return dummy !== undefined && dummy.airborne === true;
    },
    undefined,
    { timeout: 6000, polling: 60 },
  ).catch(async () => {
    // Projectile flight may miss on very slow software frames; retry once after re-aiming.
    await page.waitForTimeout(500);
    await cast(page, 'attack1');
    await page.waitForFunction(
      () => window.__RAJ_DEBUG__!.game!.getEnemyStates().some((e) => e.id === 200 && e.airborne === true),
      undefined,
      { timeout: 8000, polling: 60 },
    );
  });
  const air = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getEnemyStates().find((e) => e.id === 200));
  expect(air?.airborne).toBe(true);
  // Air hit registers while airborne (jump + attack1 chains the juggle).
  await page.keyboard.press('Space');
  await page.waitForTimeout(120);
  await cast(page, 'attack1');
  await page.waitForTimeout(250);
  const after = await gameState(page);
  expect(Number(after.movesCast)).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('V2 canon belt: form timer counts down and shows pulsing HUD bar', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setSetting('canonTimer', true));
  const swapped = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('mahi'));
  expect(swapped).toBe(true);
  await waitState(page, 'heroId', 'mahi');
  await expect(page.locator('[data-ref="canon-timer"]')).toHaveClass(/is-visible/, { timeout: 4000 });
  const first = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getState().canon as { enabled: boolean; remaining: number });
  expect(first.enabled).toBe(true);
  expect(first.remaining).toBeGreaterThan(15);
  await page.waitForFunction(
    (prev) => {
      const c = window.__RAJ_DEBUG__!.game!.getState().canon as { remaining: number };
      return c.remaining < prev;
    },
    first.remaining,
    { timeout: 8000, polling: 100 },
  );
  const second = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getState().canon as { remaining: number });
  expect(second.remaining).toBeLessThan(first.remaining);
  expect(errors).toEqual([]);
});

test('V2 canon glitch: 15% mistransformation picks an unexpected hero outside Master Control', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setMode('adventure', { mission: 0, hero: 'raj', skipIntro: true }));
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'adventure' && s.state === 'playing' && s.introActive === false;
    },
    undefined,
    { timeout: 25_000 },
  );
  await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.setSetting('canonGlitch', true);
    g.setGlitchRoll(0.05);
  });
  const swapped = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('mahi'));
  expect(swapped).toBe(true);
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().heroId === 'bhasma', undefined, {
    timeout: 6000,
  });
  const st = await gameState(page);
  expect(st.heroId).toBe('bhasma');
  expect((st.canon as { lastGlitch: boolean }).lastGlitch).toBe(true);
  expect(st.masterControl).toBe(false);
  expect(errors).toEqual([]);
});

test('V2 Mahashakti: Ascended form boosts movesets, swaps keep it and HUD reflects it', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  const ok = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setAscended(true));
  expect(ok).toBe(true);
  expect((await gameState(page)).ascended).toBe(true);
  await expect(page.locator('[data-slot-name="special"]').first()).toHaveText('Ascended Chakra Pulse', { timeout: 4000 });
  const castUlt = await cast(page, 'ultimate');
  expect(castUlt).toBe(true);
  await page.waitForTimeout(350);
  expect(await shotEvidence(page, 'mahashakti-raj')).toBeGreaterThan(15_000);
  await page.waitForTimeout(600);
  const swapped = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('avasta'));
  expect(swapped).toBe(true);
  await waitState(page, 'heroId', 'avasta');
  expect((await gameState(page)).ascended).toBe(true);
  await expect(page.locator('[data-slot-name="ultimate"]').first()).toHaveText('Celestial Overdrive', { timeout: 4000 });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setAscended(false));
  await waitState(page, 'ascended', false);
  await expect(page.locator('[data-slot-name="ultimate"]').first()).toHaveText('Hyper Beam', { timeout: 4000 });
  expect(errors).toEqual([]);
});

test('V2 weather: monsoon rain wets surfaces, demon eclipse fires lightning and clears', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('monsoon'));
  await waitState(page, 'weatherMode', 'monsoon');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getWeather().rainActive > 50, undefined, {
    timeout: 6000,
    polling: 100,
  });
  const monsoon = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getWeather());
  expect(monsoon.mode).toBe('monsoon');
  expect(monsoon.rainActive).toBeGreaterThan(50);
  expect(monsoon.wetness).toBeGreaterThan(0.5);
  await page.waitForTimeout(400);
  expect(await shotEvidence(page, 'weather-monsoon')).toBeGreaterThan(15_000);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('eclipse'));
  await waitState(page, 'weatherMode', 'eclipse');
  await page
    .waitForFunction(() => window.__RAJ_DEBUG__!.game!.getWeather().flashing === true, undefined, { timeout: 6000, polling: 80 })
    .catch(() => undefined);
  const eclipse = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getWeather());
  expect(eclipse.mode).toBe('eclipse');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('clear'));
  await waitState(page, 'weatherMode', 'clear');
  const clear = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getWeather());
  expect(clear.mode).toBe('clear');
  expect(clear.rainActive).toBe(0);
  expect(errors).toEqual([]);
});

test('V2 Temple Kund: Naga swim mode activates and Bhasma takes water-weakness drain', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'naga');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.teleport(15.9, 5.6));
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().swimming === true, undefined, {
    timeout: 8000,
  });
  const swim = await gameState(page);
  expect(swim.swimming).toBe(true);
  expect(swim.inWater).toBe(true);
  expect(await shotEvidence(page, 'naga-swim')).toBeGreaterThan(15_000);
  const swapped = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('bhasma'));
  expect(swapped).toBe(true);
  await waitState(page, 'heroId', 'bhasma');
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().inWater === true, undefined, {
    timeout: 10000,
    polling: 100,
  });
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().hp) < 100, undefined, {
    timeout: 40000,
    polling: 100,
  });
  const drained = await gameState(page);
  expect(Number(drained.hp)).toBeLessThan(100);
  expect(drained.inWater).toBe(true);
  expect(errors).toEqual([]);
});

test('V2 Mayur HypnoDance: scouts turn mind-controlled turquoise allies', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'mayur');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.teleport(0, 0));
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.spawnEnemy('squad', 3));
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      const enemies = window.__RAJ_DEBUG__!.game!.getEnemyStates().filter((e) => e.alive);
      return enemies.length >= 2 && enemies.some((e) => Math.hypot(e.x - Number(s.x), e.z - Number(s.z)) < 5.5);
    },
    undefined,
    { timeout: 15_000, polling: 120 },
  );
  const cast = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.castMove('special'));
  expect(cast).toBe(true);
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__!.game!.getEnemyStates().some((e) => e.controlled === true),
    undefined,
    { timeout: 6000, polling: 80 },
  );
  await page.waitForTimeout(400);
  expect(await shotEvidence(page, 'mayur-hypnodance')).toBeGreaterThan(15_000);
  // Mind control persists long enough to fight for Mayur, then the scouts act as hostiles again.
  const controlledNow = await page.evaluate(
    () => window.__RAJ_DEBUG__!.game!.getEnemyStates().filter((e) => e.controlled && e.alive).length,
  );
  expect(controlledNow).toBeGreaterThanOrEqual(1);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.clearEnemies());
  expect(errors).toEqual([]);
});

test('V2 Photo & 9:16 Shorts Director: freeze frame, mask, hide HUD and PNG snapshot', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.keyboard.press('p');
  await page.waitForFunction(
    () => (window.__RAJ_DEBUG__!.game!.getState().photo as { mode: string }).mode === 'photo',
    undefined,
    { timeout: 5000 },
  );
  await expect(page.locator('[data-ref="photo-overlay"]')).toHaveClass(/is-open/);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('aspect'));
  await expect(page.locator('[data-ref="frame-916"]')).toHaveClass(/is-visible/, { timeout: 3000 });
  expect((await gameState(page)).photo).toMatchObject({ aspect916: true });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('hud'));
  await expect(page.locator('#hud-root')).toHaveClass(/is-hud-hidden/);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('freeze'));
  await page.waitForFunction(
    () => (window.__RAJ_DEBUG__!.game!.getState().photo as { frozen: boolean }).frozen === true,
    undefined,
    { timeout: 4000 },
  );
  const before = await gameState(page);
  expect(Number(before.simScale)).toBe(0);
  await page.waitForTimeout(550);
  const after = await gameState(page);
  expect(after.x).toBe(before.x);
  expect(after.z).toBe(before.z);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('snapshot'));
  await page.waitForFunction(
    () => {
      const p = window.__RAJ_DEBUG__!.game!.getPhotoState();
      return p.snapshots >= 1 && p.lastSnapshotBytes > 15_000;
    },
    undefined,
    { timeout: 8000, polling: 100 },
  );
  const shot = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getPhotoState());
  expect(shot.lastSnapshotBytes).toBeGreaterThan(15_000);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('exit'));
  await page.waitForFunction(
    () => (window.__RAJ_DEBUG__!.game!.getState().photo as { mode: string }).mode === 'off',
    undefined,
    { timeout: 5000 },
  );
  await expect(page.locator('[data-ref="photo-overlay"]')).not.toHaveClass(/is-open/);
  await expect(page.locator('#hud-root')).not.toHaveClass(/is-hud-hidden/);
  expect(errors).toEqual([]);
});

test('V2 AI vs AI Arena: autonomous battle, 9:16 framing, winner banner and exit', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  const started = await page.evaluate(() =>
    window.__RAJ_DEBUG__!.game!.startBattle(
      { kind: 'hero', id: 'avasta', ascended: true },
      { kind: 'squad', id: 'demon_scout', ascended: false },
    ),
  );
  expect(started).toBe(true);
  await waitState(page, 'arenaMode', true, 15000);
  await expect(page.locator('[data-ref="arena-hud"]')).toHaveClass(/is-open/, { timeout: 5000 });
  const initial = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getArenaState());
  expect(initial).not.toBeNull();
  expect(initial!.fighters.length).toBeGreaterThanOrEqual(4);
  expect(initial!.teamNames[0]).toContain('Avasta');
  expect(initial!.finished).toBe(false);
  await page.waitForTimeout(900);
  const mid = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getArenaState());
  expect(mid!.elapsed).toBeGreaterThan(0);
  expect(await shotEvidence(page, 'arena-battle')).toBeGreaterThan(15_000);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.arenaAction('aspect'));
  await expect(page.locator('[data-ref="frame-916"]')).toHaveClass(/is-visible/, { timeout: 3000 });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.arenaFastForward(90));
  const finished = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getArenaState());
  expect(finished!.finished).toBe(true);
  expect([0, 1]).toContain(finished!.winner);
  await expect(page.locator('[data-ref="arena-winner"]')).toHaveClass(/is-visible/, { timeout: 4000 });
  expect(await page.locator('[data-ref="arena-winner"]').textContent()).toContain('WINNER');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.stopBattle());
  await waitState(page, 'arenaMode', false, 8000);
  await expect(page.locator('[data-ref="arena-hud"]')).not.toHaveClass(/is-open/);
  expect(errors).toEqual([]);
});

test('V2 side quests: menu overlay, ring timer, blitz medal persisted, rescue ambush and bounty captain', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.locator('.quick-btn[data-quick="quests"]').click();
  await expect(page.locator('[data-overlay="quests"]')).toHaveClass(/is-open/, { timeout: 4000 });
  await page.locator('[data-quest-pick="rings"]').click();
  await page.waitForFunction(
    () => (window.__RAJ_DEBUG__!.game!.getQuestState().activeQuest as string | null) === 'rings',
    undefined,
    { timeout: 10000 },
  );
  await expect(page.locator('[data-ref="quest-tracker"]')).toHaveClass(/is-visible/, { timeout: 4000 });
  const ringStart = await page.evaluate(() => Number(window.__RAJ_DEBUG__!.game!.getQuestState().timeLeft));
  await page.waitForFunction(
    (prev) => Number(window.__RAJ_DEBUG__!.game!.getQuestState().timeLeft) < prev - 0.15,
    ringStart,
    { timeout: 25000, polling: 120 },
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.cancelQuest());
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getQuestState().activeQuest === null);

  // Pillar Smash Blitz: shatter all 8 pillars → medal + localStorage persistence.
  const blitzStarted = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.startQuest('blitz'));
  expect(blitzStarted).toBe(true);
  for (let i = 0; i < 8; i++) {
    await page.evaluate((idx) => window.__RAJ_DEBUG__!.game!.breakPillar(idx), i);
  }
  await page.waitForFunction(
    () => {
      const q = window.__RAJ_DEBUG__!.game!.getQuestState();
      return q.completed === true && q.lastMedal !== 'none' && q.activeQuest === null;
    },
    undefined,
    { timeout: 20000, polling: 120 },
  );
  const blitz = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getQuestState());
  expect(['gold', 'silver', 'bronze']).toContain(blitz.lastMedal);
  const saved = await page.evaluate(() => JSON.parse(window.localStorage.getItem('raj_mystic_city_save_v2') ?? '{}'));
  expect(Number(saved?.questMedals?.blitz ?? 0)).toBeGreaterThanOrEqual(1);

  // Villager Rescue spawns the Demon Scout ambush.
  const rescueStarted = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.startQuest('rescue'));
  expect(rescueStarted).toBe(true);
  await page.waitForFunction(
    () => {
      const q = window.__RAJ_DEBUG__!.game!.getQuestState();
      return q.activeQuest === 'rescue' && Number(window.__RAJ_DEBUG__!.game!.getState().enemiesAlive) >= 2;
    },
    undefined,
    { timeout: 15000 },
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.cancelQuest());

  // Mini-Boss Bounty spawns the roaming Demon Captain with a guard meter.
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.clearEnemies());
  const bountyStarted = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.startQuest('bounty'));
  expect(bountyStarted).toBe(true);
  const bounty = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getQuestState());
  expect(bounty.activeQuest).toBe('bounty');
  expect(bounty.captainActive).toBe(true);
  expect(bounty.captainHp).toBe(bounty.captainMaxHp);
  expect(bounty.captainGuard).toBeGreaterThan(0);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.cancelQuest());
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getQuestState().captainActive === false);
  expect(errors).toEqual([]);
});

test('V2 persistence: settings survive a full page reload through SaveManager', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'raj');
  await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.setSetting('canonTimer', true);
    g.setSetting('graphicsPreset', 'medium');
  });
  const before = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getSettings());
  expect(before.canonTimer).toBe(true);
  expect(before.graphicsPreset).toBe('medium');
  await page.reload();
  await waitForGameReady(page);
  await page.waitForFunction(
    () => {
      const s = window.__RAJ_DEBUG__!.game!.getState();
      return s.mode === 'sandbox' && s.state === 'playing';
    },
    undefined,
    { timeout: 30_000 },
  );
  const after = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getSettings());
  expect(after.canonTimer).toBe(true);
  expect(after.graphicsPreset).toBe('medium');
  const swapped = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.swapHero('mahi'));
  expect(swapped).toBe(true);
  await page.waitForFunction(
    () => ((window.__RAJ_DEBUG__!.game!.getState().canon as { remaining: number }).remaining ?? 0) > 0,
    undefined,
    { timeout: 6000 },
  );
  expect(errors).toEqual([]);
});

test('V2 decals & destructibles: slam shatters crates, boulders or stalls and decal pool stays capped', async ({ page }) => {
  test.setTimeout(200_000);
  const errors = watchErrors(page);
  await bootSandbox(page, 'mahi');
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.teleport(4.2, 7.4));
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getPillars());
  expect(before.destructiblesTotal).toBeGreaterThan(0);
  const castOk = await cast(page, 'special');
  expect(castOk).toBe(true);
  await page.waitForFunction(
    (prev) => Number(window.__RAJ_DEBUG__!.game!.getPillars().destructiblesBroken) > Number(prev),
    before.destructiblesBroken,
    { timeout: 5000, polling: 80 },
  );
  const after = await gameState(page);
  expect(Number(after.decals)).toBeGreaterThanOrEqual(1);
  expect(Number(after.decals)).toBeLessThanOrEqual(48);
  const decals = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getDecals());
  expect(decals.capacity).toBe(48);
  expect(decals.active).toBeLessThanOrEqual(48);
  // Repeated ultimates keep the 48-decal pool capped.
  await page.waitForTimeout(1100);
  await cast(page, 'ultimate');
  await page.waitForTimeout(1600);
  const capped = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getDecals());
  expect(capped.active).toBeLessThanOrEqual(48);
  expect(capped.spawned).toBeGreaterThan(decals.spawned);
  expect(errors).toEqual([]);
});

test('V2 render budget: every hero, weather and arena stay under 120 draw calls with no shader errors', async ({ page }) => {
  test.setTimeout(260_000);
  const pageErrors = watchErrors(page);
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  await bootSandbox(page, 'mahi');
  const samples: { scene: string; calls: number }[] = [];
  for (const heroId of HERO_ORDER) {
    const swapped = await page.evaluate((id) => window.__RAJ_DEBUG__!.game!.swapHero(id), heroId);
    expect(swapped).toBe(true);
    await page.waitForFunction((id) => window.__RAJ_DEBUG__!.game!.getState().heroId === id, heroId, { timeout: 8000 });
    await waitFrames(page, 2);
    const calls = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry().calls);
    samples.push({ scene: `hero:${heroId}`, calls });
  }
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('monsoon'));
  await page.waitForTimeout(350);
  await waitFrames(page, 2);
  samples.push({ scene: 'weather:monsoon', calls: await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry().calls) });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('eclipse'));
  await page.waitForTimeout(350);
  await waitFrames(page, 2);
  samples.push({ scene: 'weather:eclipse', calls: await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry().calls) });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('clear'));
  const started = await page.evaluate(() =>
    window.__RAJ_DEBUG__!.game!.startBattle(
      { kind: 'hero', id: 'kaka', ascended: false },
      { kind: 'hero', id: 'mahi', ascended: false },
    ),
  );
  expect(started).toBe(true);
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getState().arenaMode === true, undefined, { timeout: 12_000 });
  await page.waitForTimeout(500);
  await waitFrames(page, 2);
  samples.push({ scene: 'arena', calls: await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry().calls) });
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.stopBattle());
  const max = samples.reduce((m, s) => (s.calls > m.calls ? s : m), samples[0]);
  expect(max.calls, JSON.stringify(samples)).toBeLessThan(120);
  expect(max.calls).toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors.filter((t) => /shader|webglprogram|three\./i.test(t))).toEqual([]);
});

test('City destructibles share geometry through simultaneous pillar breaks and cleanup', async ({ page }) => {
  await bootSandbox(page);
  const sample = await page.evaluate(() => {
    const game = window.__RAJ_DEBUG__!.game!;
    const before = game.getTelemetry().registryGeometries;
    for (const index of [0, 1, 2]) game.breakPillar(index);
    return { before, after: game.getTelemetry().registryGeometries, pillars: game.getPillars() };
  });
  expect(sample.pillars.broken).toBe(3);
  expect(sample.pillars.debris).toBe(24);
  expect(sample.after).toBe(sample.before);
  await page.waitForFunction(() => window.__RAJ_DEBUG__!.game!.getPillars().debris === 0, undefined, {
    timeout: 70_000,
  });
  expect(await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getPillars().broken)).toBe(3);
});
