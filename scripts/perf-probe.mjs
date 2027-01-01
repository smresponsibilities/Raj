// Temporary probe v8: hide city parts BEFORE the first frame and compare real
// rendered frame pacing + screenshot timing per configuration.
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
  control: () => {},
  city_hidden: (city) => {
    city.group.visible = false;
  },
  background_hidden: (city) => {
    city.group.traverse((o) => {
      if (/^skyline_|^distant_skyline_spires|spire/i.test(o.name)) o.visible = false;
    });
  },
  ground_plaza_hidden: (city) => {
    for (const n of [
      'ground',
      'golden_temple_plaza',
      'temple_steps',
      'plaza_gold_rings',
      'plaza_spokes',
      'sacred_water_discs',
      'temple_canal',
      'canal_edges',
      'kund_ripples',
    ]) {
      const o = city.group.getObjectByName(n);
      if (o) o.visible = false;
    }
  },
  buildings_hidden: (city) => {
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
    for (const c of city.group.children) {
      if (!keep.has(c.name)) c.visible = false;
    }
  },
  water_hidden: (city) => {
    for (const n of ['sacred_water_discs', 'temple_canal']) {
      const o = city.group.getObjectByName(n);
      if (o) o.visible = false;
    }
  },
};

const server = startServer();
let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });

  for (const [name, cfgFn] of Object.entries(CONFIGS)) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(120_000);
    page.on('pageerror', (err) => console.log(`[perf8][${name}][pageerror]`, err.message));
    const t0 = Date.now();
    await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.__RAJ_PERF__), undefined, { timeout: 120_000 });
    await page.evaluate(({ name, src }) => {
      // eslint-disable-next-line no-new-func
      const fn = new Function('city', `(${src})(city);`);
      fn(window.__RAJ_PERF__.city);
      void name;
    }, { name, src: cfgFn.toString() });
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
    console.log(`[perf8] ${name} ready_ms=${readyMs} frames=${res.n} maxGap=${res.maxGap} calls=${res.calls} tail=${JSON.stringify(res.tail)}`);
    const s = Date.now();
    try {
      const buf = await page.screenshot({ timeout: 10_000, animations: 'allow' });
      console.log(`[perf8] ${name} shot ok ms=${Date.now() - s} bytes=${buf.length}`);
    } catch (err) {
      console.log(`[perf8] ${name} shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 100)}`);
    }
    await page.close();
  }
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf8] done');
