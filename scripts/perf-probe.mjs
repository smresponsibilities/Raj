// Temporary inventory probe: logs triangle counts per city mesh and per group.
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
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(() => Boolean(window.__RAJ_PERF__), undefined, { timeout: 120_000 });
  const inv = await page.evaluate(() => {
    const { city } = window.__RAJ_PERF__;
    const rows = [];
    city.group.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      let tris = 0;
      if (g) {
        const count = g.index ? g.index.count : g.attributes.position?.count ?? 0;
        tris = Math.round(count / 3);
      }
      const inst = o.isInstancedMesh ? o.count : 1;
      rows.push({ name: o.name || '(anon)', inst, per: tris, total: tris * inst, mat: o.material?.type });
    });
    rows.sort((a, b) => b.total - a.total);
    const total = rows.reduce((s, r) => s + r.total, 0);
    const groups = {};
    for (const r of rows) {
      const key = /^skyline_/.test(r.name)
        ? 'skyline'
        : /distant_skyline_spires/.test(r.name)
        ? 'distant_spires'
        : /spire/i.test(r.name)
        ? 'near_spire'
        : /rooftop|block_|haat|haveli|tower/.test(r.name)
        ? 'blocks_other'
        : /pillar/i.test(r.name)
        ? 'pillars'
        : /stall|lantern|boulder|arch|crate|banner/i.test(r.name)
        ? 'props'
        : 'ground_other';
      groups[key] = (groups[key] || 0) + r.total;
    }
    return { total, groups, top: rows.slice(0, 25) };
  });
  console.log(`[inv] total=${inv.total} groups=${JSON.stringify(inv.groups)}`);
  for (const r of inv.top) {
    console.log(`[inv] ${r.name} total=${r.total} per=${r.per} inst=${r.inst} mat=${r.mat}`);
  }
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[inv] done');
