// Temporary probe v6: instrument ctx.render as soon as the game exposes it
// (before ready) to catch long stalls inside or between frames.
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
  page.setDefaultTimeout(600_000);
  page.on('pageerror', (err) => console.log('[perf6][pageerror]', err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('[perf6][console-error]', msg.text().slice(0, 300));
  });

  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => Boolean(window.__RAJ_PERF__), undefined, { timeout: 120_000 });
  console.log(`[perf6] perf_hook_ms=${Date.now() - t0}`);

  await page.evaluate(() => {
    const { ctx } = window.__RAJ_PERF__;
    window.__frameLog = [];
    window.__compileLog = [];
    const origCompile = ctx.compileAsync.bind(ctx);
    ctx.compileAsync = async (object, camera, targetScene, onProgress) => {
      const s = performance.now();
      const label = object?.name || object?.type || 'object';
      const res = await origCompile(object, camera, targetScene, onProgress);
      window.__compileLog.push({ label, ms: Math.round(performance.now() - s) });
      return res;
    };
    const origRender = ctx.render.bind(ctx);
    ctx.render = () => {
      const s = performance.now();
      origRender();
      const e = performance.now();
      window.__frameLog.push({ s: Math.round(s), e: Math.round(e), dur: Math.round(e - s), calls: ctx.lastFrameCalls });
      if (window.__frameLog.length > 400) window.__frameLog.splice(0, 100);
    };
  });

  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 480_000 },
  );
  console.log(`[perf6] ready_ms=${Date.now() - t0}`);

  for (let i = 0; i < 12; i++) {
    await sleep(2000);
    const res = await page.evaluate(() => ({
      t: Math.round(performance.now()),
      ready: window.__RAJ_DEBUG__?.ready,
      err: window.__RAJ_DEBUG__?.error ?? null,
      frames: window.__frameLog.slice(-4),
      compiles: window.__compileLog.slice(-6),
      tele: window.__RAJ_DEBUG__?.game?.getTelemetry ? { calls: window.__RAJ_DEBUG__.game.getTelemetry().calls, fps: Math.round(window.__RAJ_DEBUG__.game.getTelemetry().fps) } : null,
    }));
    console.log(`[perf6] poll i=${i} ${JSON.stringify(res)}`);
  }

  const shotStart = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 15_000, animations: 'allow' });
    console.log(`[perf6] shot ok ms=${Date.now() - shotStart} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[perf6] shot FAIL ms=${Date.now() - shotStart} ${String(err).slice(0, 140)}`);
  }

  await page.close();
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf6] done');
