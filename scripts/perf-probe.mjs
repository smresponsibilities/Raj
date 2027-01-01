// Temporary probe v5: timeline of rAF gaps, evaluate round-trips and screenshots.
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

  // 1) Plain page screenshot baseline in the same browser.
  const blank = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await blank.setContent('<h1 style="font:48px sans-serif">blank test</h1>');
  let s = Date.now();
  try {
    const buf = await blank.screenshot({ timeout: 10_000 });
    console.log(`[perf5] blank_shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[perf5] blank_shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 160)}`);
  }
  await blank.close();

  // 2) Game page timeline.
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(120_000);
  page.on('pageerror', (err) => console.log('[perf5][pageerror]', err.message));
  const t0 = Date.now();
  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.ready === true && window.__RAJ_DEBUG__?.game?.ready === true,
    undefined,
    { timeout: 480_000 },
  );
  console.log(`[perf5] boot_ms=${Date.now() - t0}`);

  await page.evaluate(() => {
    window.__gaps = [];
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      window.__gaps.push([Math.round(now), Math.round(now - last)]);
      last = now;
      if (window.__gaps.length < 2000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  for (let i = 0; i < 8; i++) {
    await sleep(1500);
    const s2 = Date.now();
    try {
      const st = await page.evaluate(() => ({
        t: Math.round(performance.now()),
        n: window.__gaps.length,
        tail: window.__gaps.slice(-6),
        tele: window.__RAJ_DEBUG__.game.getTelemetry(),
      }));
      console.log(
        `[perf5] poll i=${i} rt=${Date.now() - s2}ms t=${st.t} frames=${st.n} tail=${JSON.stringify(st.tail)} calls=${st.tele.calls} fps=${Math.round(st.tele.fps)}`,
      );
    } catch (err) {
      console.log(`[perf5] poll i=${i} FAIL rt=${Date.now() - s2}ms ${String(err).slice(0, 160)}`);
    }
  }

  s = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 10_000, animations: 'allow' });
    console.log(`[perf5] game_shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[perf5] game_shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 160)}`);
  }

  // 3) Pause the animation loop and try again.
  await page.evaluate(() => {
    window.__RAJ_PERF__.ctx.renderer.setAnimationLoop(null);
  });
  await sleep(300);
  s = Date.now();
  try {
    const buf = await page.screenshot({ timeout: 10_000, animations: 'allow' });
    console.log(`[perf5] stopped_shot ok ms=${Date.now() - s} bytes=${buf.length}`);
  } catch (err) {
    console.log(`[perf5] stopped_shot FAIL ms=${Date.now() - s} ${String(err).slice(0, 160)}`);
  }

  await page.close();
} finally {
  if (browser) await browser.close().catch(() => undefined);
  server.kill('SIGTERM');
}
console.log('[perf5] done');
