// Temporary probe v4: find why Playwright page.screenshot hangs with Mystic City.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const BASE = 'http://127.0.0.1:4173';
const PAGE_URL = `${BASE}/?mode=sandbox&hero=raj&lighting=sunset&perfprobe=1`;

function startServer() {
  return spawn('npm', ['run', 'preview'], { stdio: 'ignore' });
}

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(BASE + '/');
      if (res.ok) return;
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('preview server did not come up');
}

const server = startServer();
let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(120_000);
  page.on('pageerror', (err) => console.log('[perf4][pageerror]', err.message));

  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 480_000 },
  );
  console.log(`[perf4] boot_ms=${Date.now() - t0}`);
  await page.waitForTimeout(500);

  const shot = async (label, options = {}) => {
    const s = Date.now();
    try {
      const buf = await page.screenshot({ timeout: 20_000, animations: 'allow', ...options });
      console.log(`[perf4] shot ${label} ok ms=${Date.now() - s} bytes=${buf.length}`);
    } catch (err) {
      console.log(`[perf4] shot ${label} FAIL ms=${Date.now() - s} ${String(err).slice(0, 200)}`);
    }
  };

  const tel = async (label) => {
    const t = await page.evaluate(() => window.__RAJ_DEBUG__.game.getTelemetry());
    console.log(`[perf4] telemetry ${label} calls=${t.calls} tris=${t.triangles} fps=${Math.round(t.fps)}`);
  };

  await tel('initial');
  await shot('baseline');

  await page.evaluate(() => {
    window.__RAJ_PERF__.city.group.visible = false;
  });
  await page.waitForTimeout(300);
  await shot('city_hidden');

  await page.evaluate(() => {
    window.__RAJ_PERF__.city.group.visible = true;
    const hud = document.getElementById('hud-root');
    const ui = document.getElementById('ui-root');
    if (hud) hud.style.display = 'none';
    if (ui) ui.style.display = 'none';
  });
  await page.waitForTimeout(300);
  await shot('hud_hidden');

  await page.evaluate(() => {
    const hud = document.getElementById('hud-root');
    const ui = document.getElementById('ui-root');
    if (hud) hud.style.display = '';
    if (ui) ui.style.display = '';
    const canvas = document.getElementById('game-canvas');
    if (canvas) canvas.style.visibility = 'hidden';
  });
  await page.waitForTimeout(300);
  await shot('canvas_hidden');

  await page.evaluate(() => {
    const canvas = document.getElementById('game-canvas');
    if (canvas) canvas.style.visibility = '';
    const city = window.__RAJ_PERF__.city.group;
    city.getObjectByName('skyline_block_haveli').visible = false;
    city.getObjectByName('skyline_block_haat').visible = false;
    city.getObjectByName('skyline_block_tower').visible = false;
    const spires = city.getObjectByName('distant_skyline_spires');
    if (spires) spires.visible = false;
  });
  await page.waitForTimeout(300);
  await shot('background_hidden');

  await page.evaluate(() => {
    const city = window.__RAJ_PERF__.city.group;
    city.traverse((o) => {
      o.visible = true;
    });
    for (const n of ['ground', 'golden_temple_plaza', 'temple_steps', 'plaza_gold_rings', 'plaza_spokes']) {
      const o = city.getObjectByName(n);
      if (o) o.visible = false;
    }
  });
  await page.waitForTimeout(300);
  await shot('ground_hidden');

  await page.evaluate(() => {
    const city = window.__RAJ_PERF__.city.group;
    city.traverse((o) => {
      o.visible = true;
    });
    for (const n of ['sacred_water_discs', 'temple_canal']) {
      const o = city.getObjectByName(n);
      if (o) o.visible = false;
    }
  });
  await page.waitForTimeout(300);
  await shot('water_hidden');

  await page.evaluate(() => {
    const city = window.__RAJ_PERF__.city.group;
    city.traverse((o) => {
      o.visible = true;
    });
  });
  await page.waitForTimeout(300);
  await shot('baseline_again');

  await page.close();
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf4] done');
