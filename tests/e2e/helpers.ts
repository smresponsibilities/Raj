import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const EVIDENCE_DIR = path.join(process.cwd(), 'artifacts', 'e2e');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

export async function waitForGameReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      window.__RAJ_DEBUG__?.mode === 'game' &&
      window.__RAJ_DEBUG__?.ready === true &&
      window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 150_000 },
  );
}

export async function gameState(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => window.__RAJ_DEBUG__!.game!.getState());
}

export async function numState(page: Page, key: string): Promise<number> {
  const s = await gameState(page);
  return Number(s[key]);
}

export function shotPath(projectName: string, name: string): string {
  const project = projectName.includes('mobile') ? 'mobile' : 'desktop';
  return path.join(EVIDENCE_DIR, `${name}-${project}.png`);
}

export async function saveShot(page: Page, projectName: string, name: string): Promise<string> {
  const target = shotPath(projectName, name);
  await page.screenshot({ path: target });
  const stat = fs.statSync(target);
  expect(stat.size, `${name} screenshot should not be blank`).toBeGreaterThan(15_000);
  return target;
}

export async function pressAndWaitForCast(page: Page, key: string): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const before = await numState(page, 'movesCast');
    await page.keyboard.press(key);
    try {
      await page.waitForFunction(
        (b) => Number(window.__RAJ_DEBUG__!.game!.getState().movesCast) > b,
        before,
        { timeout: 3500, polling: 100 },
      );
      return;
    } catch (err) {
      const s = await gameState(page);
      console.warn(
        `[e2e] cast ${key} attempt ${attempt + 1} not registered yet: ` +
          JSON.stringify({
            state: s.state,
            mode: s.mode,
            heroId: s.heroId,
            movesCast: s.movesCast,
            ultimateCooldown: s.ultimateCooldown,
            trainingMode: s.trainingMode,
            beltOpen: s.beltOpen,
            paused: s.paused,
            resultOpen: s.resultOpen,
            menuOpen: s.menuOpen,
            spawnMenuOpen: s.spawnMenuOpen,
            playerDead: s.playerDead,
            introActive: s.introActive,
            hp: s.hp,
            energy: s.energy,
          }),
      );
    }
  }
  throw new Error(`Ability key ${key} never registered a cast`);
}

export async function swapHeroDebug(page: Page, id: string): Promise<void> {
  const result = await page.evaluate((hero) => window.__RAJ_DEBUG__!.game!.swapHero(hero), id);
  expect(result, `swapHero(${id})`).toBe(true);
  await page.waitForFunction(
    (hero) => window.__RAJ_DEBUG__!.game!.getState().heroId === hero,
    id,
    { timeout: 8000 },
  );
}

export async function waitFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const tick = (): void => {
          left -= 1;
          if (left <= 0) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}
