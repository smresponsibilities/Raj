// Temporary probe: hybrid Basic city + Standard characters, bloom on/off cost,
// all Basic/Lambert and Standard at 0.5 DPR with shadows truly off.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const BASE = 'http://127.0.0.1:4173';
const CONFIG = process.env.PERF_CONFIG || 'control';
const PAGE_URL = `${BASE}/?mode=sandbox&hero=raj&lighting=sunset&perfprobe=1${CONFIG.includes('nobloom') ? '&nobloom=1' : ''}`;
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
    const { ctx, city, THREE: T } = window.__RAJ_PERF__;
    if (cfg.includes('_pr05')) {
      ctx.renderer.setPixelRatio(0.5);
      ctx.resize(window.innerWidth, window.innerHeight);
    }
    if (cfg.includes('noenv')) ctx.scene.environment = null;
    if (cfg.includes('noshadow')) {
      ctx.renderer.shadowMap.enabled = false;
      ctx.scene.traverse((o) => {
        if (o.isLight && 'castShadow' in o) o.castShadow = false;
      });
    }
    let kind = null;
    let root = null;
    if (cfg.startsWith('basicall')) {
      kind = 'basic';
      root = ctx.scene;
    } else if (cfg.startsWith('lambertall')) {
      kind = 'lambert';
      root = ctx.scene;
    } else if (cfg.startsWith('lambertcity')) {
      kind = 'lambert';
      root = city.group;
    } else if (cfg.startsWith('basiccity')) {
      kind = 'basic';
      root = city.group;
    } else if (cfg.startsWith('hybrid')) {
      kind = 'basic';
      root = city.group;
    }
    if (!kind) return;
    const cache = new Map();
    const convert = (mat) => {
      if (!mat || mat.isMeshBasicMaterial) return mat;
      const cached = cache.get(mat);
      if (cached) return cached;
      let out;
      if (kind === 'lambert') {
        out = new T.MeshLambertMaterial({
          color: mat.color ?? 0xffffff,
          map: mat.map ?? null,
          emissive: mat.emissive ?? 0x000000,
          emissiveMap: mat.emissiveMap ?? null,
          emissiveIntensity: mat.emissiveIntensity ?? 1,
          transparent: mat.transparent,
          opacity: mat.opacity,
          alphaTest: mat.alphaTest,
          side: mat.side,
          fog: mat.fog,
          depthWrite: mat.depthWrite,
        });
      } else {
        out = new T.MeshBasicMaterial({
          color: mat.color ?? 0xffffff,
          map: mat.map ?? null,
          transparent: mat.transparent,
          opacity: mat.opacity,
          alphaTest: mat.alphaTest,
          side: mat.side,
          fog: mat.fog,
        });
      }
      cache.set(mat, out);
      return out;
    };
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if (Array.isArray(o.material)) o.material = o.material.map(convert);
      else o.material = convert(o.material);
    });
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
  console.log(`[probe] ${CONFIG} ready_ms=${readyMs} frames=${res.n} avgGap=${res.avgGap} maxGap=${res.maxGap} calls=${res.calls} tris=${res.tris} pr=${res.pr} tail=${JSON.stringify(res.tail)}`);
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
