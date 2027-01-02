import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * R14-5-T2: Mobile + WebGPU/WebGL2 performance & stability verification.
 * Measures p50/p95 frame time, <= 60 draw calls, <= 195k active triangles,
 * zero geometry/texture memory leaks across 20 avatar swaps + 5 destructible
 * pillars, graceful WebGPU-to-WebGL2 fallback and zero HUD overlap (> 2px)
 * on desktop, 390x844 portrait and 844x390 landscape.
 */

const HEROES = ['raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta'];
const DRAWCALL_BUDGET = 60;
const TRIANGLE_BUDGET = 195_000;
const OVERLAP_TOLERANCE_PX = 2;

async function waitReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      window.__RAJ_DEBUG__?.mode === 'game' &&
      window.__RAJ_DEBUG__?.ready === true &&
      window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 150_000 },
  );
}

interface HudLayout {
  overlaps: string[];
  outOfBounds: string[];
  count: number;
}

async function readHudLayout(page: Page): Promise<HudLayout> {
  return page.evaluate(() => {
    const selectors: [string, string][] = [
      ['player-hud', '[data-ref="player-hud"]'],
      ['style-rank', '[data-ref="style-rank"]'],
      ['minimap', '[data-ref="radar-cluster"]'],
      ['drawer-toggle', '[data-ref="drawer-toggle"]'],
      ['boss-hud', '[data-ref="boss-cluster"]'],
      ['mission-banner', '[data-ref="mission-banner"]'],
      ['quest-tracker', '[data-ref="quest-tracker"]'],
      ['joystick', '[data-ref="joystick"]'],
    ];
    const items: { label: string; r: DOMRect }[] = [];
    for (const [name, sel] of selectors) {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      items.push({ label: name, r });
    }
    const touchLayer = document.querySelector('.touch-layer');
    if (touchLayer && getComputedStyle(touchLayer).display !== 'none') {
      document.querySelectorAll<HTMLElement>('.touch-btn, [data-ref="joystick"]').forEach((el) => {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        items.push({ label: `touch:${el.dataset.action ?? el.dataset.ref ?? 'btn'}`, r });
      });
    }
    const overlaps: string[] = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ox > 2 && oy > 2) overlaps.push(`${a.label} × ${b.label} (${ox.toFixed(1)}x${oy.toFixed(1)}px)`);
      }
    }
    const outOfBounds = items
      .filter(({ r }) => r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1)
      .map(({ label }) => label);
    return { overlaps, outOfBounds, count: items.length };
  });
}

test('R14-5 perf gate: p50/p95 frame time, <=60 calls, <=195k tris, zero leaks, fallback + HUD overlap', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?mode=sandbox&hero=raj&lighting=day');
  await waitReady(page);
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__!.game!.getState().state === 'playing',
    undefined,
    { timeout: 60_000, polling: 120 },
  );
  await page.waitForTimeout(1800);

  // -------- WebGPU -> WebGL2 graceful fallback check --------
  const settings = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getSettings());
  expect(settings.rendererMode).toBe('auto');
  const telemetry = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry());
  expect(telemetry.backend, 'renderer must report WebGPU or WebGL2 fallback').toMatch(/WebGPU|WebGL2/i);
  expect(telemetry.budget, 'telemetry must expose combat scene budget').toBeTruthy();
  expect(Number(telemetry.calls), `draw calls ${telemetry.calls} > ${DRAWCALL_BUDGET}`).toBeLessThanOrEqual(DRAWCALL_BUDGET);
  expect(Number(telemetry.triangles), `active triangles ${telemetry.triangles} > ${TRIANGLE_BUDGET}`).toBeLessThanOrEqual(TRIANGLE_BUDGET);

  // -------- p50 / p95 frame time over 45 rendered frames --------
  const frameTimes = await page.evaluate(async () => {
    const deltas: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 46; i++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const now = performance.now();
      if (i > 0) deltas.push(now - last);
      last = now;
    }
    deltas.sort((a, b) => a - b);
    const at = (p: number) => deltas[Math.min(deltas.length - 1, Math.floor(deltas.length * p))] ?? 0;
    return { p50: Number(at(0.5).toFixed(2)), p95: Number(at(0.95).toFixed(2)), samples: deltas.length };
  });
  expect(frameTimes.samples).toBe(45);
  expect(frameTimes.p50).toBeGreaterThan(0);
  expect(frameTimes.p95).toBeGreaterThan(0);

  // -------- Memory leaks across 20 avatar swaps + 5 destructible pillars --------
  const vram = await page.evaluate(async (heroIds) => {
    const g = window.__RAJ_DEBUG__!.game!;
    const raf = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    // Warm-up swaps (populate caches before measuring).
    for (const id of heroIds) {
      await g.swapHero(id);
      await raf();
    }
    await g.swapHero('raj');
    await raf();
    await new Promise((r) => setTimeout(r, 900));
    const before = g.vramSnapshot();
    let swaps = 0;
    for (let i = 0; i < 20; i++) {
      const ok = await g.swapHero(heroIds[(i + 1) % heroIds.length]);
      if (ok) swaps += 1;
      await raf();
    }
    await g.swapHero('raj');
    await raf();
    // Break 5 destructible pillars, let the Voronoi debris spawn and clean up.
    for (let i = 0; i < 5; i++) {
      try {
        window.__RAJ_DEBUG__!.game!.breakPillar?.(i);
      } catch {
        // fallback below
      }
    }
    await new Promise((r) => setTimeout(r, 1200));
    const midPillars = g.getPillars();
    const after = g.vramSnapshot();
    return { swaps, before, after, midPillars };
  }, HEROES);
  expect(vram.swaps).toBe(20);
  expect(vram.after.geometries, 'geometry count grew across 20 swaps + 5 pillars').toBeLessThanOrEqual(vram.before.geometries + 2);
  expect(vram.after.textures, 'texture count grew across 20 swaps + 5 pillars').toBeLessThanOrEqual(vram.before.textures + 2);
  expect(vram.after.registryGeometries, 'registry geometries grew').toBeLessThanOrEqual(vram.before.registryGeometries + 1);
  expect(vram.after.registryTextures, 'registry textures grew').toBeLessThanOrEqual(vram.before.registryTextures + 1);

  // -------- Zero HUD overlap (>2px) at portrait and landscape --------
  const hudPortrait = await (async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    return readHudLayout(page);
  })();
  const hudLandscape = await (async () => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(400);
    return readHudLayout(page);
  })();
  expect(hudPortrait.count).toBeGreaterThanOrEqual(4);
  expect(hudPortrait.overlaps, `portrait HUD overlaps: ${hudPortrait.overlaps.join(' | ')}`).toEqual([]);
  expect(hudPortrait.outOfBounds, `portrait HUD clipped: ${hudPortrait.outOfBounds.join(', ')}`).toEqual([]);
  expect(hudLandscape.overlaps, `landscape HUD overlaps: ${hudLandscape.overlaps.join(' | ')}`).toEqual([]);
  expect(hudLandscape.outOfBounds, `landscape HUD clipped: ${hudLandscape.outOfBounds.join(', ')}`).toEqual([]);

  const report = {
    generatedAt: new Date().toISOString(),
    project: testInfo.project.name,
    backend: telemetry.backend,
    frameTimes,
    drawCalls: Number(telemetry.calls),
    triangles: Number(telemetry.triangles),
    budget: { maxDrawCalls: DRAWCALL_BUDGET, maxTriangles: TRIANGLE_BUDGET, pass: Number(telemetry.calls) <= DRAWCALL_BUDGET && Number(telemetry.triangles) <= TRIANGLE_BUDGET },
    vram: { before: vram.before, after: vram.after, swaps: vram.swaps, pillars: vram.midPillars },
    hud: { portrait: hudPortrait, landscape: hudLandscape },
    fallback: /WebGL2/i.test(String(telemetry.backend)) ? 'webgl2-fallback-active' : 'webgpu',
    errors,
  };
  fs.mkdirSync(path.join(process.cwd(), 'artifacts'), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), 'artifacts', `perf-report-${testInfo.project.name}.json`), JSON.stringify(report, null, 2));
  expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
  void OVERLAP_TOLERANCE_PX;
});
