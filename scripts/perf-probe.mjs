// Temporary probe: measure full/reduced categories with AA off and with pixel
// ratio 0.25 to see whether the remaining per-frame cost is fragment-bound.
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
  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => Boolean(window.__RAJ_PERF__), undefined, { timeout: 120_000 });
  await page.evaluate((rawCfg) => {
    const { ctx, city } = window.__RAJ_PERF__;
    let cfg = rawCfg;
    if (cfg.endsWith('_pr025')) {
      ctx.renderer.setPixelRatio(0.25);
      ctx.resize(window.innerWidth, window.innerHeight);
      cfg = cfg.slice(0, -'_pr025'.length);
    }
    if (cfg === 'control' || cfg === 'only_skyline' || cfg === 'only_spire' || cfg === 'only_roofs' || cfg === 'only_pillars' || cfg === 'only_props' || cfg === 'only_distant_spires') {
      const baseNames = new Set([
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
      const patterns = {
        control: /.*/,
        only_skyline: /^skyline_/,
        only_spire: /Temple_Spire_LOD/i,
        only_roofs: /^jumpable_rooftops$/,
        only_pillars: /^destructible_pillars_/,
        only_props: /^(lanterns_|stalls_|boulder_|arch_gate|wooden_crates|crimson_banner|horizon_haze)/,
        only_distant_spires: /^distant_skyline_spires_/,
      };
      const pattern = patterns[cfg];
      for (const c of city.group.children) {
        if (!baseNames.has(c.name) && !pattern.test(c.name)) c.visible = false;
      }
    }
  }, CONFIG);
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
  await sleep(10000);
  const res = await page.evaluate(() => {
    const f = window.__frames;
    const gaps = f.map((x) => x[1]);
    const tel = window.__RAJ_DEBUG__.game.getTelemetry();
    return {
      n: f.length,
      maxGap: Math.max(0, ...gaps),
      tail: f.slice(-5),
      calls: tel.calls,
      tris: tel.triangles,
      pr: tel.pixelRatio,
    };
  });
  console.log(`[probe] ${CONFIG} ready_ms=${readyMs} frames=${res.n} maxGap=${res.maxGap} calls=${res.calls} tris=${res.tris} pr=${res.pr} tail=${JSON.stringify(res.tail)}`);
  const s = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 12_000, animations: 'allow' });
    console.log(`[probe] ${CONFIG} shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[probe] ${CONFIG} shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 100)}`);
  }
  await browser.close().catch(() => undefined);
} finally {
  server.kill('SIGTERM');
}
console.log(`[probe] ${CONFIG} done`);
