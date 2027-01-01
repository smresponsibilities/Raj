// Temporary probe: isolate what makes SwiftShader frames stall after a few
// frames by hiding city parts before the first frame (one config per CI job).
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
  page.on('pageerror', (err) => console.log(`[probe][${CONFIG}][pageerror]`, err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      console.log(`[probe][${CONFIG}][console-${msg.type()}]`, msg.text().slice(0, 240));
    }
  });
  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => Boolean(window.__RAJ_PERF__), undefined, { timeout: 120_000 });
  await page.evaluate((cfg) => {
    const { ctx, city } = window.__RAJ_PERF__;
    const canvas = document.getElementById('game-canvas');
    window.__ctxLost = false;
    if (canvas) canvas.addEventListener('webglcontextlost', () => { window.__ctxLost = true; });
    const hide = (names) => {
      for (const n of names) {
        const o = city.group.getObjectByName(n);
        if (o) o.visible = false;
      }
    };
    if (cfg === 'hide_water') hide(['sacred_water_discs', 'temple_canal']);
    if (cfg === 'hide_ground') {
      hide(['ground', 'golden_temple_plaza', 'temple_steps', 'plaza_gold_rings', 'plaza_spokes', 'canal_edges', 'kund_ripples']);
    }
    if (cfg === 'hide_haze') hide(['horizon_haze']);
    if (cfg === 'hide_banners') hide(['crimson_banner_poles', 'crimson_banners']);
    if (cfg === 'hide_buildings') {
      const keep = new Set([
        'ground',
        'golden_temple_plaza',
        'temple_steps',
        'plaza_gold_rings',
        'plaza_spokes',
        'sacred_water_discs',
        'temple_canal',
        'canal_edges',
        'kund_ripples',
      ]);
      for (const c of city.group.children) if (!keep.has(c.name)) c.visible = false;
    }
    if (cfg === 'hide_skyline_spires') {
      city.group.traverse((o) => {
        if (/^skyline_|^distant_skyline_spires|Temple_Spire_LOD/i.test(o.name)) o.visible = false;
      });
    }
    void ctx;
  }, CONFIG);
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 180_000 },
  );
  const readyMs = Date.now() - t0;
  const info0 = await page.evaluate(() => {
    const { ctx } = window.__RAJ_PERF__;
    const mem = ctx.renderer.info.memory;
    return { geometries: mem.geometries, textures: mem.textures };
  });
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
    const gl = window.__RAJ_PERF__.ctx.renderer.backend.gl;
    const tel = window.__RAJ_DEBUG__.game.getTelemetry();
    return {
      n: f.length,
      maxGap: Math.max(0, ...gaps),
      tail: f.slice(-4),
      calls: tel.calls,
      tris: tel.triangles,
      lost: gl ? gl.isContextLost() : null,
      lostEvent: window.__ctxLost,
    };
  });
  console.log(`[probe] ${CONFIG} ready_ms=${readyMs} frames=${res.n} maxGap=${res.maxGap} calls=${res.calls} tris=${res.tris} lost=${res.lost}/${res.lostEvent} mem=${JSON.stringify(info0)} tail=${JSON.stringify(res.tail)}`);
  const s = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 10_000, animations: 'allow' });
    console.log(`[probe] ${CONFIG} shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[probe] ${CONFIG} shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 100)}`);
  }
  await browser.close().catch(() => undefined);
} finally {
  server.kill('SIGTERM');
}
console.log(`[probe] ${CONFIG} done`);
