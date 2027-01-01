// Temporary probe v10: one configuration per CI job (workflow matrix), measure
// rAF frame pacing over a longer 30s window then time a screenshot.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const BASE = 'http://127.0.0.1:4173';
const PAGE_URL = `${BASE}/?mode=sandbox&hero=raj&lighting=sunset&perfprobe=1`;
const CONFIG = process.env.PERF_CONFIG || 'control';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    await sleep(500);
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
  page.on('pageerror', (err) => console.log(`[perf10][${CONFIG}][pageerror]`, err.message));
  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => Boolean(window.__RAJ_PERF__), undefined, { timeout: 120_000 });
  await page.evaluate((cfg) => {
    const { ctx, city } = window.__RAJ_PERF__;
    if (cfg === 'city_hidden') city.group.visible = false;
    if (cfg.includes('pixel_ratio_05')) {
      ctx.renderer.setPixelRatio(0.5);
      ctx.resize(window.innerWidth, window.innerHeight);
    }
    if (cfg.includes('pixel_ratio_025')) {
      ctx.renderer.setPixelRatio(0.25);
      ctx.resize(window.innerWidth, window.innerHeight);
    }
    if (cfg.includes('shadows_off')) {
      ctx.renderer.shadowMap.enabled = false;
    }
    if (cfg.includes('lambert')) {
      // placeholders unavailable in page; handled by build if ever needed
    }
  }, CONFIG);
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 240_000 },
  );
  const readyMs = Date.now() - t0;
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      window.__frames.push([Math.round(now), Math.round(now - last)]);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await sleep(30000);
  const res = await page.evaluate(() => {
    const f = window.__frames;
    const gaps = f.map((x) => x[1]);
    const filtered = gaps.filter((g) => g > 1000);
    return {
      n: f.length,
      maxGap: Math.max(0, ...gaps),
      longGaps: filtered.slice(0, 8),
      tail: f.slice(-4),
      calls: window.__RAJ_DEBUG__.game.getTelemetry().calls,
      tris: window.__RAJ_DEBUG__.game.getTelemetry().triangles,
    };
  });
  console.log(`[perf10] ${CONFIG} ready_ms=${readyMs} frames=${res.n} maxGap=${res.maxGap} longGaps=${JSON.stringify(res.longGaps)} tail=${JSON.stringify(res.tail)} calls=${res.calls} tris=${res.tris}`);
  const s = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 12_000, animations: 'allow' });
    console.log(`[perf10] ${CONFIG} shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[perf10] ${CONFIG} shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 100)}`);
  }
  await browser.close().catch(() => undefined);
} finally {
  server.kill('SIGTERM');
}
console.log(`[perf10] ${CONFIG} done`);
