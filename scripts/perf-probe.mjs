// Temporary perf check after the city LOD / automation-quality optimizations.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const BASE = 'http://127.0.0.1:4173';
const PAGE_URL = `${BASE}/?mode=sandbox&hero=raj&lighting=sunset&perfprobe=1`;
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
  page.on('pageerror', (err) => console.log('[perf][pageerror]', err.message));
  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 240_000 },
  );
  const readyMs = Date.now() - t0;
  const tel0 = await page.evaluate(() => window.__RAJ_DEBUG__.game.getTelemetry());
  console.log(`[perf] ready_ms=${readyMs} calls=${tel0.calls} tris=${tel0.triangles} pixelRatio=${tel0.pixelRatio} backend=${tel0.backend}`);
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
  await sleep(15000);
  const res = await page.evaluate(() => {
    const f = window.__frames;
    const gaps = f.map((x) => x[1]);
    return {
      n: f.length,
      maxGap: Math.max(0, ...gaps),
      median: gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0,
      tail: f.slice(-4),
      calls: window.__RAJ_DEBUG__.game.getTelemetry().calls,
      tris: window.__RAJ_DEBUG__.game.getTelemetry().triangles,
    };
  });
  console.log(`[perf] frames=${res.n} medianGap=${res.median} maxGap=${res.maxGap} calls=${res.calls} tris=${res.tris} tail=${JSON.stringify(res.tail)}`);
  const s = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 15_000, animations: 'allow' });
    console.log(`[perf] shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[perf] shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 120)}`);
  }
  await browser.close().catch(() => undefined);
} finally {
  server.kill('SIGTERM');
}
console.log('[perf] done');
