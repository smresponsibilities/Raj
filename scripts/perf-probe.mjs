// Temporary performance probe for the CI SwiftShader renderer.
// Measures real rAF frame times with the Mystic City visible and with parts
// toggled off, so we can see where software-WebGL time is actually spent.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const BASE = 'http://127.0.0.1:4173';
const PAGE_URL = `${BASE}/?mode=sandbox&hero=raj&lighting=sunset&perfprobe=1`;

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
    await new Promise((r) => setTimeout(r, 500));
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
  page.on('pageerror', (err) => console.log('[perf][pageerror]', err.message));

  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 480_000 },
  );
  console.log(`[perf] boot_ms=${Date.now() - t0}`);

  const measure = async (label, frames = 3) => {
    const res = await page.evaluate(async (n) => {
      const gaps = [];
      let last = performance.now();
      for (let i = 0; i < n; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        const now = performance.now();
        gaps.push(Math.round(now - last));
        last = now;
      }
      const g = window.__RAJ_DEBUG__.game;
      const t = g.getTelemetry();
      return { gaps, calls: t.calls, triangles: t.triangles, fps: Math.round(t.fps) };
    }, frames);
    console.log(`[perf] ${label} ${JSON.stringify(res)}`);
  };

  const run = async (label, fn) => {
    await page.evaluate(fn);
    await measure(label);
  };

  const inventory = await page.evaluate(() => {
    const { ctx, city } = window.__RAJ_PERF__;
    const rows = [];
    city.group.traverse((o) => {
      if (!o.isMesh && !o.isLOD) return;
      let tris = 0;
      const geo = o.geometry;
      if (geo) {
        const per = Math.round((geo.index ? geo.index.count : geo.attributes.position?.count ?? 0) / 3);
        tris = per * (o.isInstancedMesh ? o.count : 1);
      }
      rows.push({
        name: o.name || '(anon)',
        type: o.type,
        tris,
        cast: !!o.castShadow,
        recv: !!o.receiveShadow,
        mat: o.material?.type,
      });
    });
    const info = ctx.renderer.info;
    return {
      rows,
      calls: info.render.drawCalls ?? info.render.calls,
      triangles: info.render.triangles,
      memory: info.memory,
      backend: ctx.backendLabel,
    };
  });
  console.log('[perf] inventory ' + JSON.stringify(inventory));

  await measure('warmup', 2);
  await measure('baseline', 3);

  await run('city_hidden', () => {
    window.__RAJ_PERF__.city.group.visible = false;
  });
  await run('city_shown', () => {
    window.__RAJ_PERF__.city.group.visible = true;
  });

  await run('sky_hidden', () => {
    const s = window.__RAJ_PERF__.ctx.scene;
    for (const n of ['sky_gradient_dome', 'sun_glow']) {
      const o = s.getObjectByName(n);
      if (o) o.visible = false;
    }
  });
  await run('sky_shown', () => {
    const s = window.__RAJ_PERF__.ctx.scene;
    for (const n of ['sky_gradient_dome', 'sun_glow']) {
      const o = s.getObjectByName(n);
      if (o) o.visible = true;
    }
  });

  await run('ground_plaza_hidden', () => {
    const g = window.__RAJ_PERF__.city.group;
    for (const n of ['ground', 'golden_temple_plaza']) {
      const o = g.getObjectByName(n);
      if (o) o.visible = false;
    }
  });
  await run('ground_plaza_shown', () => {
    const g = window.__RAJ_PERF__.city.group;
    for (const n of ['ground', 'golden_temple_plaza']) {
      const o = g.getObjectByName(n);
      if (o) o.visible = true;
    }
  });

  await run('city_children_hidden_except_ground', () => {
    const g = window.__RAJ_PERF__.city.group;
    for (const c of g.children) {
      if (c.name !== 'ground' && c.name !== 'golden_temple_plaza') c.visible = false;
    }
  });
  await run('city_children_restored', () => {
    const g = window.__RAJ_PERF__.city.group;
    for (const c of g.children) c.visible = true;
  });

  await run('background_instances_hidden', () => {
    const g = window.__RAJ_PERF__.city.group;
    g.traverse((o) => {
      if (/^skyline_|^distant_skyline_spires|spire/i.test(o.name)) o.visible = false;
    });
  });
  await run('background_instances_restored', () => {
    const g = window.__RAJ_PERF__.city.group;
    g.traverse((o) => {
      o.visible = true;
    });
  });

  await run('pixelratio_0.75', () => {
    const { ctx } = window.__RAJ_PERF__;
    ctx.renderer.setPixelRatio(0.75);
    ctx.resize(window.innerWidth, window.innerHeight);
  });
  await measure('pixelratio_0.75_again', 3);
  await run('pixelratio_0.5', () => {
    const { ctx } = window.__RAJ_PERF__;
    ctx.renderer.setPixelRatio(0.5);
    ctx.resize(window.innerWidth, window.innerHeight);
  });
  await measure('pixelratio_0.5_again', 3);
  await run('pixelratio_0.5_city_hidden', () => {
    window.__RAJ_PERF__.city.group.visible = false;
  });
  await run('pixelratio_0.5_city_shown', () => {
    const { ctx } = window.__RAJ_PERF__;
    window.__RAJ_PERF__.city.group.visible = true;
    ctx.renderer.setPixelRatio(1);
    ctx.resize(window.innerWidth, window.innerHeight);
  });

  await run('shadows_disabled', () => {
    const { ctx } = window.__RAJ_PERF__;
    ctx.renderer.shadowMap.enabled = false;
    ctx.scene.traverse((o) => {
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m && 'needsUpdate' in m) m.needsUpdate = true;
        }
      }
    });
  });
  await measure('shadows_disabled_again', 3);

  await run('material_aniso_1', () => {
    const { ctx } = window.__RAJ_PERF__;
    ctx.scene.traverse((o) => {
      if (!o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const key of ['map', 'normalMap', 'bumpMap', 'roughnessMap']) {
          const tex = m && m[key];
          if (tex && typeof tex.anisotropy === 'number') {
            tex.anisotropy = 1;
            tex.needsUpdate = true;
          }
        }
      }
    });
  });
  await measure('material_aniso_1_again', 3);

  await page.close();
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf] done');
