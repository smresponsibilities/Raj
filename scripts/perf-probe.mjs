// Temporary validation: measure the final automation quality tier as shipped.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const BASE = 'http://127.0.0.1:4173';
const PAGE_URL = `${BASE}/?mode=sandbox&hero=raj&lighting=sunset`;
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
  page.on('pageerror', (err) => console.log('[probe][pageerror]', err.message));
  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 180_000 },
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
  await sleep(8000);
  const res = await page.evaluate(() => {
    const f = window.__frames;
    const gaps = f.map((x) => x[1]);
    const tel = window.__RAJ_DEBUG__.game.getTelemetry();
    const first = f[0]?.[0] ?? 0;
    const lastT = f[f.length - 1]?.[0] ?? first;
    return {
      n: f.length,
      avgGap: f.length > 1 ? Math.round((lastT - first) / (f.length - 1)) : 0,
      maxGap: Math.max(0, ...gaps),
      tail: f.slice(-4),
      calls: tel.calls,
      tris: tel.triangles,
      pr: tel.pixelRatio,
    };
  });
  console.log(`[probe] final ready_ms=${readyMs} frames=${res.n} avgGap=${res.avgGap} maxGap=${res.maxGap} calls=${res.calls} tris=${res.tris} pr=${res.pr} tail=${JSON.stringify(res.tail)}`);
  const s = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 12_000, animations: 'allow' });
    console.log(`[probe] final shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[probe] final shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 100)}`);
  }
  await browser.close().catch(() => undefined);
} finally {
  server.kill('SIGTERM');
}
console.log('[probe] done');
