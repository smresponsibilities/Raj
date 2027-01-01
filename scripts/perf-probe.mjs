// Temporary probe v7: does the HUD / backdrop-filter CSS stall compositor frames?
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

  const runMode = async (label, css) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(120_000);
    page.on('pageerror', (err) => console.log(`[perf7][${label}][pageerror]`, err.message));
    if (css) {
      await page.addInitScript((styleText) => {
        const style = document.createElement('style');
        style.textContent = styleText;
        const attach = () => {
          (document.head || document.documentElement).appendChild(style);
        };
        if (document.documentElement) attach();
        else document.addEventListener('DOMContentLoaded', attach);
      }, css);
    }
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
        if (window.__frames.length < 400) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await sleep(8000);
    const res = await page.evaluate(() => ({
      n: window.__frames.length,
      first: window.__frames.slice(0, 4),
      last: window.__frames.slice(-4),
      maxGap: Math.max(0, ...window.__frames.map((f) => f[1])),
    }));
    console.log(`[perf7] ${label} ready_ms=${readyMs} frames=${res.n} maxGap=${res.maxGap} first=${JSON.stringify(res.first)} last=${JSON.stringify(res.last)}`);
    const s = Date.now();
    try {
      const buf = await page.screenshot({ timeout: 15_000, animations: 'allow' });
      console.log(`[perf7] ${label} shot ok ms=${Date.now() - s} bytes=${buf.length}`);
    } catch (err) {
      console.log(`[perf7] ${label} shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 120)}`);
    }
    await page.close();
  };

  await runMode('control', '');
  await runMode('no_backdrop_filter', '*{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;}');
  await runMode('hud_hidden', '#hud-root,#ui-root{display:none !important;}');
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf7] done');
