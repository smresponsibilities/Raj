// Temporary probe v9: measure real frame pacing for SwiftShader automation
// quality options applied before the first frame (pixel ratio 0.5, shadows off).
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

const CONFIGS = {
  control: [],
  pixel_ratio_05: ['pixelRatio05'],
  pixel_ratio_075: ['pixelRatio075'],
  shadows_off: ['shadowsOff'],
  pr05_shadows_off: ['pixelRatio05', 'shadowsOff'],
  pr05_shadows_off_no_haze: ['pixelRatio05', 'shadowsOff', 'noHaze'],
};

const server = startServer();
let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  for (const [name, actions] of Object.entries(CONFIGS)) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(120_000);
    page.on('pageerror', (err) => console.log(`[perf9][${name}][pageerror]`, err.message));
    const t0 = Date.now();
    await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.__RAJ_PERF__), undefined, { timeout: 120_000 });
    await page.evaluate((acts) => {
      const { ctx, city } = window.__RAJ_PERF__;
      for (const a of acts) {
        if (a === 'pixelRatio05') {
          ctx.renderer.setPixelRatio(0.5);
          ctx.resize(window.innerWidth, window.innerHeight);
        } else if (a === 'pixelRatio075') {
          ctx.renderer.setPixelRatio(0.75);
          ctx.resize(window.innerWidth, window.innerHeight);
        } else if (a === 'shadowsOff') {
          ctx.renderer.shadowMap.enabled = false;
        } else if (a === 'noHaze') {
          const haze = city.group.getObjectByName('horizon_haze');
          if (haze) haze.visible = false;
        }
      }
    }, actions);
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
        if (window.__frames.length < 400) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await sleep(6000);
    const res = await page.evaluate(() => ({
      n: window.__frames.length,
      tail: window.__frames.slice(-4),
      maxGap: Math.max(0, ...window.__frames.map((f) => f[1])),
      calls: window.__RAJ_DEBUG__.game.getTelemetry().calls,
    }));
    console.log(`[perf9] ${name} ready_ms=${readyMs} frames=${res.n} maxGap=${res.maxGap} calls=${res.calls} tail=${JSON.stringify(res.tail)}`);
    const s = Date.now();
    try {
      const buf = await page.screenshot({ timeout: 10_000, animations: 'allow' });
      console.log(`[perf9] ${name} shot ok ms=${Date.now() - s} bytes=${buf.length}`);
    } catch (err) {
      console.log(`[perf9] ${name} shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 100)}`);
    }
    await page.close();
  }
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf9] done');
