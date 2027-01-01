// Temporary performance probe v3: measure the live animation loop.
// Records rAF gaps, JS time inside ctx.render(), optional gl.finish() time and
// a readPixels check so we can separate WebGL work from other frame costs.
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
  page.on('pageerror', (err) => console.log('[perf3][pageerror]', err.message));

  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 480_000 },
  );
  console.log(`[perf3] boot_ms=${Date.now() - t0}`);

  const direct = await page.evaluate(() => {
    const { ctx } = window.__RAJ_PERF__;
    const gl = ctx.renderer.backend.gl;
    const out = {};
    // Render one frame through the normal pipeline and read back the centre pixel.
    let s = performance.now();
    ctx.render();
    gl.finish();
    out.render_plus_finish_ms = Math.round(performance.now() - s);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const px = new Uint8Array(4);
    gl.readPixels(Math.floor(gl.drawingBufferWidth / 2), Math.floor(gl.drawingBufferHeight / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out.center_pixel = Array.from(px);
    out.drawing_buffer = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const info = ctx.renderer.info;
    out.calls = info.render.drawCalls ?? info.render.calls;
    out.triangles = info.render.triangles;
    // Now check gl.finish alone with a second render.
    s = performance.now();
    ctx.render();
    const tRender = Math.round(performance.now() - s);
    s = performance.now();
    gl.finish();
    out.render_js_ms = tRender;
    out.finish_after_ms = Math.round(performance.now() - s);
    return out;
  });
  console.log('[perf3] direct ' + JSON.stringify(direct));

  const loop = await page.evaluate(async () => {
    const { ctx } = window.__RAJ_PERF__;
    const gl = ctx.renderer.backend.gl;
    const frames = [];
    let renderJs = 0;
    let renderSync = 0;
    let sync = false;
    const orig = ctx.render.bind(ctx);
    ctx.render = () => {
      const s = performance.now();
      orig();
      renderJs = performance.now() - s;
      if (sync) {
        const s2 = performance.now();
        gl.finish();
        renderSync = performance.now() - s2;
      }
    };
    await new Promise((resolve) => {
      let last = performance.now();
      let count = 0;
      const tick = () => {
        const now = performance.now();
        const t = window.__RAJ_DEBUG__.game.getTelemetry();
        frames.push({
          gap: Math.round(now - last),
          renderJs: Math.round(renderJs),
          renderSync: Math.round(renderSync),
          calls: t.calls,
          tris: t.triangles,
          fps: Math.round(t.fps),
        });
        last = now;
        count += 1;
        if (count < 4) {
          if (count === 3) sync = true;
          requestAnimationFrame(tick);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(tick);
    });
    return frames;
  });
  console.log('[perf3] loop ' + JSON.stringify(loop));

  // Lower pixel ratio and watch the loop again (no shader changes).
  await page.evaluate(() => {
    const { ctx } = window.__RAJ_PERF__;
    ctx.renderer.setPixelRatio(0.5);
    ctx.resize(window.innerWidth, window.innerHeight);
  });
  const loopLow = await page.evaluate(async () => {
    const { ctx } = window.__RAJ_PERF__;
    const gl = ctx.renderer.backend.gl;
    const frames = [];
    let renderJs = 0;
    let renderSync = 0;
    const win = window;
    // Re-wrap render to capture sync finish timing.
    const orig = ctx.render.bind(ctx);
    ctx.render = () => {
      const s = performance.now();
      orig();
      renderJs = performance.now() - s;
      const s2 = performance.now();
      gl.finish();
      renderSync = performance.now() - s2;
    };
    await new Promise((resolve) => {
      let last = performance.now();
      let count = 0;
      const tick = () => {
        const now = performance.now();
        const t = window.__RAJ_DEBUG__.game.getTelemetry();
        frames.push({ gap: Math.round(now - last), renderJs: Math.round(renderJs), renderSync: Math.round(renderSync), calls: t.calls, tris: t.triangles });
        last = now;
        count += 1;
        if (count < 3) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    void win;
    return frames;
  });
  console.log('[perf3] loop_0.5 ' + JSON.stringify(loopLow));

  await page.close();
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf3] done');
