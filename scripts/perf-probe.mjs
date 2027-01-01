// Temporary performance probe for the CI SwiftShader renderer (v2).
// Stops the game animation loop and times ctx.render() + gl.finish() directly,
// so compositor/rAF pacing cannot hide the real software-GL frame cost.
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
  page.on('pageerror', (err) => console.log('[perf2][pageerror]', err.message));

  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 480_000 },
  );
  console.log(`[perf2] boot_ms=${Date.now() - t0}`);

  await page.evaluate(() => {
    const { ctx } = window.__RAJ_PERF__;
    ctx.renderer.setAnimationLoop(null);
  });

  const probe = async (label, action, arg, frames = 1) => {
    const res = await page.evaluate(
      async ([actionName, actionArg, n]) => {
        const { ctx, city } = window.__RAJ_PERF__;
        const gl = ctx.renderer.backend.gl;
        const scene = ctx.scene;
        const apply = () => {
          if (!actionName) return;
          if (actionName === 'hideCity') city.group.visible = false;
          else if (actionName === 'showCity') city.group.visible = true;
          else if (actionName === 'hideSky') {
            for (const name of ['sky_gradient_dome', 'sun_glow']) {
              const o = scene.getObjectByName(name);
              if (o) o.visible = false;
            }
          } else if (actionName === 'showSky') {
            for (const name of ['sky_gradient_dome', 'sun_glow']) {
              const o = scene.getObjectByName(name);
              if (o) o.visible = true;
            }
          } else if (actionName === 'hideGround') {
            for (const name of ['ground', 'golden_temple_plaza']) {
              const o = city.group.getObjectByName(name);
              if (o) o.visible = false;
            }
          } else if (actionName === 'showGround') {
            for (const name of ['ground', 'golden_temple_plaza']) {
              const o = city.group.getObjectByName(name);
              if (o) o.visible = true;
            }
          } else if (actionName === 'hideBackground') {
            city.group.traverse((o) => {
              if (/^skyline_|^distant_skyline_spires|spire/i.test(o.name)) o.visible = false;
            });
          } else if (actionName === 'showAllCity') {
            city.group.traverse((o) => {
              o.visible = true;
            });
          } else if (actionName === 'hideWater') {
            for (const name of ['sacred_water_discs', 'temple_canal']) {
              const o = city.group.getObjectByName(name);
              if (o) o.visible = false;
            }
          } else if (actionName === 'pixelRatio') {
            ctx.renderer.setPixelRatio(actionArg);
            ctx.resize(window.innerWidth, window.innerHeight);
          } else if (actionName === 'shadowsOff') {
            ctx.renderer.shadowMap.enabled = false;
            scene.traverse((o) => {
              if (!o.material) return;
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) if (m) m.needsUpdate = true;
            });
          } else if (actionName === 'shadowsOn') {
            ctx.renderer.shadowMap.enabled = true;
            scene.traverse((o) => {
              if (!o.material) return;
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) if (m) m.needsUpdate = true;
            });
          } else if (actionName === 'aniso1') {
            scene.traverse((o) => {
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
          }
        };
        apply();
        const times = [];
        for (let i = 0; i < n; i++) {
          const start = performance.now();
          if (actionName === 'directRender') {
            ctx.renderer.render(scene, ctx.camera);
          } else {
            ctx.render();
          }
          gl.finish();
          times.push(Math.round(performance.now() - start));
        }
        const info = ctx.renderer.info;
        return {
          times,
          calls: info.render.drawCalls ?? info.render.calls,
          triangles: info.render.triangles,
          pixelRatio: ctx.renderer.getPixelRatio(),
        };
      },
      [action, arg ?? null, frames],
    );
    console.log(`[perf2] ${label} ${JSON.stringify(res)}`);
  };

  await probe('baseline', null, null, 2);
  await probe('baseline_2', null, null, 1);
  await probe('city_hidden', 'hideCity', null, 2);
  await probe('city_shown', 'showCity', null, 2);
  await probe('sky_hidden', 'hideSky', null, 2);
  await probe('sky_shown', 'showSky', null, 1);
  await probe('ground_hidden', 'hideGround', null, 2);
  await probe('ground_shown', 'showGround', null, 1);
  await probe('background_hidden', 'hideBackground', null, 2);
  await probe('all_city_shown', 'showAllCity', null, 1);
  await probe('water_hidden', 'hideWater', null, 2);
  await probe('all_city_shown_2', 'showAllCity', null, 1);
  await probe('pixelratio_0.75', 'pixelRatio', 0.75, 2);
  await probe('pixelratio_0.5', 'pixelRatio', 0.5, 2);
  await probe('pixelratio_0.25', 'pixelRatio', 0.25, 2);
  await probe('pixelratio_1', 'pixelRatio', 1, 1);
  await probe('direct_renderer_render', 'directRender', null, 2);
  await probe('pipeline_again', null, null, 1);
  await probe('shadows_off', 'shadowsOff', null, 2);
  await probe('shadows_on', 'shadowsOn', null, 2);
  await probe('aniso_1', 'aniso1', null, 2);
  await probe('baseline_final', null, null, 1);

  // Also time a real Playwright screenshot after the loop has been stopped.
  const shotStart = Date.now();
  await page.screenshot({ animations: 'allow', timeout: 120_000 });
  console.log(`[perf2] screenshot_ms=${Date.now() - shotStart}`);

  await page.close();
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf2] done');
