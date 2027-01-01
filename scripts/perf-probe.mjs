// Temporary probe: isolate the post-ready SwiftShader stall by hiding city
// parts or disabling light shadows before the first frame (one config/job).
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
  await page.evaluate((cfg) => {
    const { ctx, city } = window.__RAJ_PERF__;
    const hide = (predicate) => {
      city.group.traverse((o) => {
        if (predicate(o)) o.visible = false;
      });
    };
    if (cfg === 'hide_roofs') hide((o) => o.name === 'jumpable_rooftops');
    if (cfg === 'hide_pillars') hide((o) => /^destructible_pillars/.test(o.name));
    if (cfg === 'hide_props') hide((o) => /^(lanterns_|stalls_|boulder_|arch_gate)/.test(o.name) || o.name === 'arch_gate_LOD');
    if (cfg === 'hide_crates_banners_haze') {
      hide((o) => /^(wooden_crates|crimson_banner|horizon_haze)/.test(o.name));
    }
    if (cfg === 'hide_spire') hide((o) => /Temple_Spire_LOD/i.test(o.name));
    if (cfg === 'disable_light_shadows') {
      ctx.renderer.shadowMap.enabled = false;
      ctx.scene.traverse((o) => {
        if (o.isLight && 'castShadow' in o) o.castShadow = false;
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) if (m) m.needsUpdate = true;
        }
      });
    }
    if (cfg === 'no_caster_shadows') {
      city.group.traverse((o) => {
        if (o.isMesh || o.isLOD) o.castShadow = false;
      });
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
  await sleep(8000);
  const res = await page.evaluate(() => {
    const f = window.__frames;
    const gaps = f.map((x) => x[1]);
    const tel = window.__RAJ_DEBUG__.game.getTelemetry();
    return {
      n: f.length,
      maxGap: Math.max(0, ...gaps),
      tail: f.slice(-4),
      calls: tel.calls,
      tris: tel.triangles,
    };
  });
  console.log(`[probe] ${CONFIG} ready_ms=${readyMs} frames=${res.n} maxGap=${res.maxGap} calls=${res.calls} tris=${res.tris} tail=${JSON.stringify(res.tail)}`);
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
