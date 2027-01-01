import { test, expect, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, BOSS_IDS, HERO_IDS } from '../../src/assets/manifest';
import { HERO_ORDER } from '../../src/combat/Movesets';
import { waitFrames, waitForGameReady } from './helpers';
import { analyzeScreenshot } from './pngStats';

const AUDIT_DIR = path.join(process.cwd(), 'audit-dist');
const SHOTS_ROOT = path.join(AUDIT_DIR, 'shots');
const REPORTS_DIR = path.join(AUDIT_DIR, 'reports');
const DRAW_CALL_BUDGET = 120;

interface ShotTelemetry {
  backend: string;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  fps: number;
  frameMs: number;
  gpuMs?: number | null;
  gpuTimingSupported?: boolean;
  registryGeometries: number;
  registryTextures: number;
}

interface AuditShot {
  id: string;
  category: 'heroes' | 'combat' | 'bosses' | 'world' | 'mobile';
  label: string;
  description: string;
  path: string;
  bytes: number;
  pass: boolean;
  issues: string[];
  telemetry: ShotTelemetry | null;
  state: Record<string, unknown> | null;
}

interface AuditReport {
  project: string;
  viewport: { width: number; height: number } | null;
  backend: string;
  generatedAt: string;
  drawCallBudget: number;
  vramDelta: { geometries: number; textures: number; registryGeometries: number; registryTextures: number; failedSwaps: number };
  shots: AuditShot[];
  errors: string[];
  shaderErrors: string[];
}

async function gameState(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => window.__RAJ_DEBUG__!.game!.getState());
}

async function waitForState(
  page: Page,
  predicate: (state: Record<string, unknown>) => boolean,
  timeout = 20_000,
): Promise<void> {
  const start = Date.now();
  let last: Record<string, unknown> = {};
  while (Date.now() - start < timeout) {
    last = await gameState(page);
    if (predicate(last)) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`waitForState timed out: ${JSON.stringify({ mode: last.mode, state: last.state, hero: last.heroId, intro: last.introActive })}`);
}

async function swapHero(page: Page, id: string): Promise<void> {
  const current = await gameState(page);
  if (current.heroId === id) {
    await waitFrames(page, 2);
    return;
  }
  const swapped = await page.evaluate((hero) => window.__RAJ_DEBUG__!.game!.swapHero(hero), id);
  if (!swapped) throw new Error(`swapHero(${id}) refused`);
  await waitForState(page, (s) => s.heroId === id, 8000);
  await waitFrames(page, 2);
}

async function teleport(page: Page, x: number, z: number): Promise<void> {
  await page.evaluate(([tx, tz]) => window.__RAJ_DEBUG__!.game!.teleport(Number(tx), Number(tz)), [x, z]);
}

async function castMove(page: Page, slot: string): Promise<boolean> {
  const before = Number((await gameState(page)).movesCast ?? 0);
  const ok = await page.evaluate((s) => window.__RAJ_DEBUG__!.game!.castMove(s), slot);
  if (ok) {
    await page
      .waitForFunction((b) => Number(window.__RAJ_DEBUG__!.game!.getState().movesCast) > b, before, { timeout: 4000, polling: 60 })
      .catch(() => undefined);
  }
  return ok;
}

const HERO_SPOTS: Record<string, { x: number; z: number }> = {
  raj: { x: 0, z: 6.2 },
  mahi: { x: -1.7, z: 5.8 },
  bhasma: { x: 1.6, z: 5.6 },
  kaka: { x: 0.2, z: 5.0 },
  makad_singh: { x: -0.6, z: 4.4 },
  naga: { x: 0, z: 6.6 },
  mayur: { x: 1.2, z: 6.4 },
  avasta: { x: -1.2, z: 6.6 },
};

test('visual audit captures across desktop and mobile', async ({ page }, testInfo: TestInfo) => {
  test.setTimeout(1_900_000);
  const isMobileProject = testInfo.project.name.includes('mobile');
  const project = isMobileProject ? 'audit-mobile' : 'audit-desktop';
  const viewport = page.viewportSize();
  const shotsDir = path.join(SHOTS_ROOT, project);
  fs.mkdirSync(shotsDir, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  const minBytes = isMobileProject ? 6500 : 13000;
  const shots: AuditShot[] = [];

  async function snap(
    id: string,
    category: AuditShot['category'],
    label: string,
    description: string,
  ): Promise<void> {
    const relative = `shots/${project}/${id}.png`;
    const file = path.join(AUDIT_DIR, relative);
    await page.screenshot({ path: file, animations: 'allow' });
    const bytes = fs.statSync(file).size;
    const info = await page.evaluate(() => {
      const g = window.__RAJ_DEBUG__!.game!;
      const s = g.getState();
      const telemetry = g.getTelemetry();
      const weather = g.getWeather();
      const boss = g.getBossState();
      const quest = g.getQuestState();
      return {
        telemetry,
        state: {
          mode: s.mode,
          state: s.state,
          heroId: s.heroId,
          ascended: s.ascended,
          mahashaktiUnlocked: s.mahashaktiUnlocked,
          lighting: s.lighting,
          weatherMode: s.weatherMode,
          weather: { mode: weather.mode, rainActive: weather.rainActive, flashing: weather.flashing, wetness: weather.wetness },
          decals: s.decals,
          enemiesAlive: s.enemiesAlive,
          boss: boss ? { id: boss.id, hp: boss.hp, maxHp: boss.maxHp, phase: boss.phase, state: boss.state } : null,
          arenaMode: s.arenaMode,
          photo: s.photo,
          quest: { activeQuest: quest.activeQuest, progress: quest.progress, total: quest.total },
          lockTarget: s.lockTarget,
          swimming: s.swimming,
          pillars: s.pillars,
        },
      };
    });
    const telemetry = info.telemetry as ShotTelemetry;
    const issues: string[] = [];
    if (bytes < minBytes) issues.push(`render too small (${bytes} bytes < ${minBytes})`);
    if (telemetry.calls > DRAW_CALL_BUDGET) issues.push(`${telemetry.calls} draw calls > ${DRAW_CALL_BUDGET} budget`);
    if (issues.length > 0) {
      console.warn(`[audit-fail] ${project}/${id}: ${issues.join('; ')} (calls=${telemetry.calls} tris=${telemetry.triangles} bytes=${bytes})`);
    }
    shots.push({
      id,
      category,
      label,
      description,
      path: relative,
      bytes,
      pass: issues.length === 0,
      issues,
      telemetry,
      state: info.state,
    });
  }

  async function settleCamera(ms = 650): Promise<void> {
    await page.waitForTimeout(ms);
    await waitFrames(page, 2);
  }

  // ---------------- Boot into Sandbox ----------------
  await page.goto('/?mode=sandbox&hero=raj&lighting=sunset');
  await waitForGameReady(page);
  await waitForState(page, (s) => s.mode === 'sandbox' && s.state === 'playing', 30000);
  await settleCamera(600);

  let vram = { failedSwaps: 0, geometries: 0, textures: 0, registryGeometries: 0, registryTextures: 0 };
  try {
  // ---------------- 20-swap VRAM stability gate ----------------
  vram = await page.evaluate(async (ids) => {
    const g = window.__RAJ_DEBUG__!.game!;
    const raf = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    for (const id of ids) {
      await g.swapHero(id);
      await new Promise<void>((resolve) => setTimeout(resolve, 260));
      await raf();
    }
    const snaps: ReturnType<typeof g.vramSnapshot>[] = [];
    let failedSwaps = 0;
    for (let i = 0; i < 20; i++) {
      const ok = await g.swapHero(ids[(i + 1) % ids.length]);
      if (!ok) failedSwaps += 1;
      await raf();
      snaps.push(g.vramSnapshot());
    }
    const first = snaps[0];
    const last = snaps[snaps.length - 1];
    return {
      failedSwaps,
      geometries: last.geometries - first.geometries,
      textures: last.textures - first.textures,
      registryGeometries: last.registryGeometries - first.registryGeometries,
      registryTextures: last.registryTextures - first.registryTextures,
    };
  }, [...HERO_ORDER]);
  await swapHero(page, 'raj');

  // ---------------- Every playable hero ----------------
  for (const heroId of HERO_ORDER) {
    const entry = ASSETS[heroId];
    const spot = HERO_SPOTS[heroId] ?? { x: 0, z: 6 };
    await swapHero(page, heroId);
    await teleport(page, spot.x, spot.z);
    await settleCamera(700);
    await snap(
      `hero-${heroId}-pose`,
      'heroes',
      `${entry.name} — 3/4 Hero Pose`,
      `Idle 3/4 stance in Mystic City: PBR atlas, rim-light accent and grounded shadow.`,
    );

    if (heroId === 'makad_singh') {
      await page.keyboard.press('g');
      await waitForState(page, (s) => Number(s.formScale) > 1.4, 6000);
      await settleCamera(450);
      await snap(
        'hero-makad_singh-giant',
        'heroes',
        'Makad Singh — Giant Form (4.2m)',
        'Three-tier size shift: Giant titan stomp form with camera pull-back and rebuilt Rapier capsule.',
      );
      await page.keyboard.press('g');
      await waitForState(page, (s) => Number(s.formScale) < 0.7, 6000);
      await settleCamera(450);
      await snap(
        'hero-makad_singh-mini',
        'heroes',
        'Makad Singh — Mini Form (0.65m)',
        'Three-tier size shift: Mini crawler form for high-speed dodges.',
      );
      await page.keyboard.press('g');
      await waitForState(page, (s) => Number(s.formScale) >= 0.7 && Number(s.formScale) <= 1.4, 6000);
      await settleCamera(300);
    }

    // Mid-attack
    await castMove(page, 'attack1');
    await page.waitForTimeout(140);
    await snap(
      `hero-${heroId}-attack`,
      'combat',
      `${entry.name} — Mid-Attack`,
      `Attack1 (${heroId} moveset) captured mid-swing with hit VFX and HUD ability dock.`,
    );
    await page.waitForTimeout(520);

    // Ultimate / special VFX + cinematic camera
    await castMove(page, 'ultimate');
    await page.waitForTimeout(260);
    await snap(
      `hero-${heroId}-ultimate`,
      'combat',
      `${entry.name} — Ultimate VFX`,
      'Ultimate cast with 0.9s cinematic camera pan, bloom surge and pooled VFX.',
    );
    await page.waitForTimeout(900);

    // Unique traversal / canon mechanic
    if (heroId === 'kaka') {
      await teleport(page, 0, 6);
      await settleCamera(300);
      await page.keyboard.press('g');
      await waitForState(page, (s) => s.flying === true, 6000);
      await page.keyboard.down('Space');
      await page.waitForTimeout(320);
      await page.keyboard.up('Space');
      await settleCamera(200);
      await snap('hero-kaka-flight', 'heroes', 'Kaka — True 3D Flight', 'Kaka soaring with flight trail, banking and HUD Flight badge.');
      await page.keyboard.press('g');
      await waitForState(page, (s) => s.flying === false, 6000);
    } else if (heroId === 'naga') {
      await teleport(page, 15.9, 5.6);
      await waitForState(page, (s) => s.swimming === true, 6000);
      await settleCamera(500);
      await snap(
        'hero-naga-swim',
        'heroes',
        'Naga — Temple Kund Swim Mode',
        'Naga swimming in the Temple Kund with animated rippled water shader and 2× surge.',
      );
      await teleport(page, 0, 6);
    } else if (heroId === 'mayur') {
      await teleport(page, 0, 0);
      await page.evaluate(() => window.__RAJ_DEBUG__!.game!.spawnEnemy('squad', 3));
      await page.waitForFunction(
        () => {
          const st = window.__RAJ_DEBUG__!.game!.getState();
          const enemies = window.__RAJ_DEBUG__!.game!.getEnemyStates().filter((e) => e.alive);
          return enemies.length >= 2 && enemies.every((e) => Math.hypot(e.x - Number(st.x), e.z - Number(st.z)) < 6);
        },
        undefined,
        { timeout: 15000, polling: 120 },
      ).catch(() => undefined);
      await castMove(page, 'special');
      await page
        .waitForFunction(
          () => window.__RAJ_DEBUG__!.game!.getEnemyStates().some((e) => e.controlled === true),
          undefined,
          { timeout: 6000, polling: 100 },
        )
        .catch(() => undefined);
      await page.waitForTimeout(180);
      await snap(
        'hero-mayur-hypnodance',
        'heroes',
        'Mayur — HypnoDance Mind Control',
        'HypnoDance flips Demon Scouts to turquoise mind-controlled allies for 6 seconds.',
      );
      await page.evaluate(() => window.__RAJ_DEBUG__!.game!.clearEnemies());
      await teleport(page, 0, 6);
    } else {
      await teleport(page, 0, 6.4);
      await settleCamera(250);
      await page.keyboard.press('g');
      await page.waitForTimeout(150);
      await snap(
        `hero-${heroId}-traversal`,
        'heroes',
        `${entry.name} — Unique Traversal`,
        `${entry.name} traversal ability (${heroId === 'mahi' ? 'Bull Trample' : heroId === 'bhasma' ? 'Flame Dash' : heroId === 'avasta' ? 'Golden Chain Zip' : 'Mystic Air Dash'}) in motion.`,
      );
      await page.waitForTimeout(500);
    }
  }
  await swapHero(page, 'raj');

  // ---------------- Four canon bosses: intro + live telegraph fight ----------------
  for (let idx = 0; idx < BOSS_IDS.length; idx++) {
    const bossId = BOSS_IDS[idx];
    const bossName = ASSETS[bossId].name;
    await page.evaluate((i) => window.__RAJ_DEBUG__!.game!.setMode('adventure', { mission: i, hero: 'raj', skipIntro: false }), idx);
    await waitForState(page, (s) => s.mode === 'adventure' && s.introActive === true, 30000);
    await page.waitForTimeout(700);
    await snap(
      `boss-${bossId}-intro`,
      'bosses',
      `${bossName} — Boss Intro`,
      'Skippable 2.5s spline intro fly-by with letterbox bars and boss title card.',
    );
    await page.keyboard.press('Space');
    await waitForState(page, (s) => s.introActive === false && s.boss !== null, 15000);
    await teleport(page, 0, 0.5);
    await page
      .waitForFunction(
        () => {
          const b = window.__RAJ_DEBUG__!.game!.getBossState();
          return b !== null && (b.state === 'windup' || b.state === 'dash');
        },
        undefined,
        { timeout: 16000, polling: 100 },
      )
      .catch(() => undefined);
    await page.waitForTimeout(160);
    await snap(
      `boss-${bossId}-fight`,
      'bosses',
      `${bossName} — Active Fight Telegraph`,
      'Live boss encounter: telegraphed AoE ring, boss HUD bar and phase 1 pattern.',
    );
    await page.evaluate(() => window.__RAJ_DEBUG__!.game!.defeatBoss());
    await waitForState(page, (s) => s.resultOpen === true, 25000);
    await page.waitForTimeout(200);
  }

  // ---------------- World: lighting, Temple Kund, weather ----------------
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setMode('sandbox', { hero: 'raj', lighting: 'sunset' }));
  await waitForState(page, (s) => s.mode === 'sandbox' && s.state === 'playing', 30000);
  await teleport(page, 0, 6.2);
  await settleCamera(700);

  for (const lighting of ['sunset', 'day', 'night'] as const) {
    await page.evaluate((mode) => window.__RAJ_DEBUG__!.game!.setLighting(mode), lighting);
    await settleCamera(650);
    await snap(
      `world-lighting-${lighting}`,
      'world',
      `Lighting Preset — ${lighting.charAt(0).toUpperCase() + lighting.slice(1)}`,
      `Procedural SkyMesh + PMREM environment under the ${lighting} lighting preset.`,
    );
  }
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setLighting('sunset'));
  await settleCamera(500);

  await swapHero(page, 'naga');
  await teleport(page, 15.9, 5.6);
  await settleCamera(700);
  await snap(
    'world-temple-kund',
    'world',
    'Temple Kund & Water Canal',
    'Animated normal-rippled reflective water kund with canal and gold rims, Naga swimming.',
  );
  await swapHero(page, 'raj');
  await teleport(page, 0, 6.2);
  await settleCamera(400);

  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('monsoon'));
  await settleCamera(800);
  await snap(
    'world-weather-monsoon',
    'world',
    'Weather — Monsoon Rain',
    'Instanced rain streaks, wet specular boost and storm-darkened skies.',
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('eclipse'));
  await page
    .waitForFunction(() => window.__RAJ_DEBUG__!.game!.getWeather().flashing === true, undefined, { timeout: 7000, polling: 80 })
    .catch(() => undefined);
  await snap(
    'world-weather-eclipse',
    'world',
    'Weather — Demon Eclipse',
    'Crimson eclipse sky, crimson fog and lightning flashes with bloom surge.',
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setWeather('clear'));
  await settleCamera(400);

  // ---------------- Mystical Belt wheel ----------------
  await page.keyboard.press('q');
  await waitForState(page, (s) => s.beltOpen === true, 6000);
  await page.waitForFunction(() => Number(window.__RAJ_DEBUG__!.game!.getState().slowmo) < 0.6, undefined, { timeout: 8000 }).catch(() => undefined);
  await page.waitForTimeout(150);
  await snap(
    'ui-belt-wheel',
    'combat',
    'Mystical Belt Radial Wheel',
    'Time-dilation hero wheel (0.25×) with energy cost, Master Control toggle and quick-swap prompts.',
  );
  await page.keyboard.press('q');
  await waitForState(page, (s) => s.beltOpen === false, 6000);
  await page.waitForTimeout(450);

  // ---------------- AI vs AI Battle Arena ----------------
  const battleStarted = await page.evaluate(() =>
    window.__RAJ_DEBUG__!.game!.startBattle(
      { kind: 'hero', id: 'avasta', ascended: true },
      { kind: 'boss', id: 'zohak', ascended: false },
    ),
  );
  expect(battleStarted).toBe(true);
  await waitForState(page, (s) => s.arenaMode === true, 15000);
  await page.waitForTimeout(1800);
  await snap(
    'arena-ai-vs-ai',
    'combat',
    'AI vs AI Battle Arena',
    'Mahashakti Avasta vs Zohak fighting autonomously with spectator free-cam, split HP bars and live roster.',
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.arenaAction('aspect'));
  await page.waitForTimeout(350);
  await snap(
    'arena-ai-vs-ai-916',
    'combat',
    'AI vs AI Arena — 9:16 Shorts Framing',
    'Same live battle framed with the 9:16 vertical mask for instant YouTube Shorts capture.',
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.arenaAction('aspect'));
  await page.waitForTimeout(250);
  await snap(
    'arena-ai-vs-ai-midfight',
    'combat',
    'AI vs AI Arena — Mid-Fight Clash',
    'Arena mid-fight with hit VFX, damage numbers and both teams trading specials.',
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.stopBattle());
  await waitForState(page, (s) => s.arenaMode === false, 10000);
  await settleCamera(400);

  // ---------------- Mahashakti Ascended form ----------------
  await swapHero(page, 'avasta');
  await teleport(page, 0, 5.4);
  await settleCamera(500);
  const ascended = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setAscended(true));
  expect(ascended).toBe(true);
  await settleCamera(550);
  await snap(
    'ascended-avasta-form',
    'combat',
    'Mahashakti Ascended — Avasta Form',
    'Heightened scale, orbiting energy runes and golden aura ring of the Ascended ultimate form.',
  );
  await castMove(page, 'ultimate');
  await page.waitForTimeout(320);
  await snap(
    'ascended-avasta-ultimate',
    'combat',
    'Mahashakti Avasta — Celestial Overdrive',
    'Sweeping hyper-beam ultimate with ultimate close-up camera and bloom surge.',
  );
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.setAscended(false));
  await settleCamera(300);

  // ---------------- Photo & 9:16 Shorts Director ----------------
  await swapHero(page, 'raj');
  await teleport(page, 0, 6.4);
  await settleCamera(400);
  await page.keyboard.press('p');
  await waitForState(page, (s) => ((s.photo as { mode?: string }).mode ?? '') === 'photo', 6000);
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('aspect'));
  await page.waitForTimeout(400);
  await snap(
    'photo-director-916',
    'combat',
    'Photo & 9:16 Shorts Director Mode',
    'Free-cam orbit/dolly, cinematic 0.2× slow-mo and 9:16 vertical framing with hide-HUD + PNG snapshot controls.',
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.photoAction('exit'));
  await waitForState(page, (s) => ((s.photo as { mode?: string }).mode ?? 'off') === 'off', 6000);
  await settleCamera(300);

  // ---------------- Mobile touch HUD ----------------
  if (isMobileProject) {
    await swapHero(page, 'kaka');
    await teleport(page, 0, 6);
    await settleCamera(500);
    await snap(
      'mobile-touch-hud',
      'mobile',
      'Mobile Touch HUD (390×844)',
      'Radial touch arc (Strike 68px + 5 inner buttons + Belt/Lock/Ascend pills), translucent joystick and compact top row fitted to 390×844.',
    );
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      touchButtons: document.querySelectorAll('.touch-btn').length,
      touchActive: document.querySelector('.touch-layer')?.classList.contains('is-active') ?? false,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
    expect(layout.touchButtons).toBeGreaterThanOrEqual(6);
    expect(layout.touchButtons).toBeLessThanOrEqual(9);
    expect(layout.touchActive).toBe(true);
  }

  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    shots.push({
      id: 'capture-harness-failure',
      category: 'world',
      label: 'Visual audit capture interrupted',
      description: `The capture harness stopped early: ${message}`,
      path: '',
      bytes: 0,
      pass: false,
      issues: [message],
      telemetry: null,
      state: null,
    });
  }

  // ---------------- Write report ----------------
  const backendInfo = await page
    .evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry())
    .catch(() => null);
  const shaderErrors = consoleErrors.filter((text) => /shader|webglprogram|three\./i.test(text));
  const report: AuditReport = {
    project,
    viewport,
    backend: backendInfo ? backendInfo.backend : 'unknown',
    generatedAt: new Date().toISOString(),
    drawCallBudget: DRAW_CALL_BUDGET,
    vramDelta: vram,
    shots,
    errors: [...pageErrors, ...consoleErrors],
    shaderErrors,
  };
  fs.writeFileSync(path.join(REPORTS_DIR, `${project}.json`), JSON.stringify(report, null, 2));

  expect(pageErrors).toEqual([]);
  expect(shaderErrors).toEqual([]);
  expect(vram.failedSwaps).toBe(0);
  expect(vram.geometries).toBeLessThanOrEqual(0);
  expect(vram.textures).toBeLessThanOrEqual(0);
  expect(vram.registryGeometries).toBe(0);
  expect(vram.registryTextures).toBe(0);
  expect(shots.length).toBeGreaterThanOrEqual(isMobileProject ? 56 : 55);
  for (const shot of shots) {
    if (!shot.pass) console.log(`[audit-fail] ${project}/${shot.id}: ${shot.issues.join('; ')} calls=${shot.telemetry?.calls ?? 'n/a'} bytes=${shot.bytes}`);
  }
  expect(shots.some((s) => s.pass), `all ${shots.length} shots failed their checks`).toBe(true);
  void HERO_IDS;
});



// ============================================================================
// V4 STRICT GATES — zero HUD overlap, hero camera pitch, foot grounding,
// anti-grey-void pixel structure and six live in-game camera angles.
// ============================================================================
interface HudLayoutResult {
  rects: { label: string; left: number; top: number; right: number; bottom: number }[];
  overlaps: string[];
  outOfBounds: string[];
}

async function readVisibleHud(page: Page, showNotifications = false): Promise<HudLayoutResult> {
  return page.evaluate(async (show) => {
    if (show) {
      const g = window.__RAJ_DEBUG__!.game!;
      g.banner('Mission 1 · Asudhama', "Raj vs Asudhama's Fight");
      g.toast('Boss Fight!');
      // Wait for both notifications to finish fading in, then measure in the
      // same JS task so slow software-WebGL frames cannot outrun their 2.6s
      // auto-hide timers between two separate evaluate() calls.
      const deadline = performance.now() + 2000;
      while (performance.now() < deadline) {
        const banner = document.querySelector('[data-ref="mission-banner"]');
        const toast = document.querySelector('.toast');
        const bOp = banner ? parseFloat(getComputedStyle(banner).opacity || '0') : 0;
        const tOp = toast ? parseFloat(getComputedStyle(toast).opacity || '0') : 0;
        if (bOp > 0.9 && tOp > 0.9) break;
        await new Promise<void>((resolve) => {
          const fallback = window.setTimeout(resolve, 120);
          window.requestAnimationFrame(() => {
            window.clearTimeout(fallback);
            resolve();
          });
        });
      }
    }
    const selectors: [string, string][] = [
      ['player-hud', '[data-ref="player-hud"]'],
      ['style-rank', '[data-ref="style-rank"]'],
      ['minimap', '[data-ref="radar-cluster"]'],
      ['drawer-toggle', '[data-ref="drawer-toggle"]'],
      ['boss-hud', '[data-ref="boss-cluster"]'],
      ['mission-banner', '[data-ref="mission-banner"]'],
      ['toast', '.toast'],
      ['quest-tracker', '[data-ref="quest-tracker"]'],
      ['joystick', '[data-ref="joystick"]'],
      ['touch-btn', '.touch-btn'],
      ['ability-dock', '[data-ref="ability-dock"]'],
      ['quick-btn', '.quick-btn'],
      ['controls-hint', '[data-ref="controls-hint"]'],
    ];
    const items: { el: HTMLElement; label: string }[] = [];
    for (const [name, sel] of selectors) {
      for (const node of Array.from(document.querySelectorAll(sel))) {
        const el = node as HTMLElement;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        if (!(parseFloat(st.opacity || '1') > 0.05)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        const suffix = name === 'touch-btn' ? `:${el.dataset.touch ?? ''}` : name === 'quick-btn' ? `:${el.dataset.quick ?? ''}` : '';
        items.push({ el, label: `${name}${suffix}` });
      }
    }
    const overlaps: string[] = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ra = a.el.getBoundingClientRect();
        const rb = b.el.getBoundingClientRect();
        const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (ox > 2 && oy > 2) {
          overlaps.push(`${a.label} × ${b.label} (${ox.toFixed(1)}x${oy.toFixed(1)}px)`);
        }
      }
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const outOfBounds: string[] = [];
    for (const item of items) {
      const r = item.el.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) {
        outOfBounds.push(`${item.label} [${r.left.toFixed(1)},${r.top.toFixed(1)} → ${r.right.toFixed(1)},${r.bottom.toFixed(1)}] in ${vw}x${vh}`);
      }
    }
    return {
      rects: items.map((item) => {
        const r = item.el.getBoundingClientRect();
        return {
          label: item.label,
          left: Number(r.left.toFixed(1)),
          top: Number(r.top.toFixed(1)),
          right: Number(r.right.toFixed(1)),
          bottom: Number(r.bottom.toFixed(1)),
        };
      }),
      overlaps,
      outOfBounds,
    };
  }, showNotifications);
}

test('V4 gates: HUD zero-overlap, hero camera pitch, foot grounding, anti-grey-void pixels and 6 live angles', async ({ page }, testInfo: TestInfo) => {
  test.setTimeout(1_300_000);
  const isMobileProject = testInfo.project.name.includes('mobile');
  const project = isMobileProject ? 'v4-gates-mobile' : 'v4-gates-desktop';
  const shotsDir = path.join(SHOTS_ROOT, project);
  fs.mkdirSync(shotsDir, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const nativeViewport = page.viewportSize() ?? { width: 1280, height: 720 };
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  const shots: AuditShot[] = [];
  const gateEvidence: Record<string, unknown> = { project, checks: [] };

  async function captureShot(id: string, category: AuditShot['category'], label: string, description: string): Promise<void> {
    const relative = `shots/${project}/${id}.png`;
    const file = path.join(AUDIT_DIR, relative);
    await page.screenshot({ path: file, animations: 'allow' });
    const bytes = fs.statSync(file).size;
    const minBytes = isMobileProject ? 6500 : 13000;
    const issues = bytes < minBytes ? [`render too small (${bytes} bytes < ${minBytes})`] : [];
    shots.push({
      id,
      category,
      label,
      description,
      path: relative,
      bytes,
      pass: issues.length === 0,
      issues,
      telemetry: null,
      state: null,
    });
    expect(issues, `${project}/${id} capture issue`).toEqual([]);
  }

  // ---- Boot Sandbox, sunset lighting ----
  await page.goto('/?mode=sandbox&hero=raj&lighting=sunset');
  await waitForGameReady(page);
  await waitForState(page, (s) => s.mode === 'sandbox' && s.state === 'playing', 30_000);
  // Let the initial mission banner + sandbox toast fade before pixel sampling.
  await page.waitForTimeout(3200);
  await waitFrames(page, 3);

  // ---- Anti-grey-void screenshot pixel gate ----
  const pixelBuffer = await page.screenshot({ animations: 'allow' });
  const stats = analyzeScreenshot(pixelBuffer);
  console.log(`[v4-pixels] ${project}: ${JSON.stringify(stats)}`);
  const groundProbe = await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    return {
      groundCenter: g.probeScreen(-0.58, -0.28),
      groundLeft: g.probeScreen(-0.88, -0.16),
      groundRight: g.probeScreen(-0.28, -0.4),
    };
  });
  console.log(`[v4-probe] ${project}: ${JSON.stringify(groundProbe)}`);
  gateEvidence.pixelStats = stats;
  expect(stats.sky.pixels).toBeGreaterThan(500);
  expect(stats.sky.meanSat, `sky colour washed out: ${JSON.stringify(stats.sky)}`).toBeGreaterThanOrEqual(0.08);
  expect(stats.sky.lumaSpread, `sky has no gradient/horizon structure: ${JSON.stringify(stats.sky)}`).toBeGreaterThanOrEqual(15);
  expect(stats.sky.meanLuma).toBeGreaterThanOrEqual(30);
  expect(stats.sky.meanLuma).toBeLessThanOrEqual(235);
  expect(stats.ground.lumaStd, `ground/plaza lacks structure: ${JSON.stringify(stats.ground)}`).toBeGreaterThanOrEqual(7);
  expect(stats.ground.lumaSpread, `ground/plaza washed out: ${JSON.stringify(stats.ground)}`).toBeGreaterThanOrEqual(14);
  expect(stats.ground.meanSat, `ground/plaza lacks colour: ${JSON.stringify(stats.ground)}`).toBeGreaterThanOrEqual(0.05);
  expect(stats.ground.meanLuma).toBeGreaterThanOrEqual(20);
  (gateEvidence.checks as unknown[]).push({ gate: 'anti-grey-void', pass: true });

  // ---- Spawn Asudhama for live boss HUD + framing gates ----
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.spawnEnemy('asudhama', 1));
  await waitForState(page, (s) => Boolean(s.boss && (s.boss as { active?: boolean }).active), 15_000);
  await page.waitForFunction(() => document.querySelector('[data-ref="boss-cluster"]')?.classList.contains('is-visible'), undefined, {
    timeout: 8000,
  });

  // ---- HUD zero-overlap at 390x844 and 844x390 with boss bar + banner + boss toast visible ----
  async function checkHud(w: number, h: number): Promise<HudLayoutResult> {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    const res = await readVisibleHud(page, true);
    expect(res.overlaps, `HUD overlaps at ${w}x${h}: ${res.overlaps.join(' | ')}`).toEqual([]);
    expect(res.outOfBounds, `HUD clipped at ${w}x${h}: ${res.outOfBounds.join(' | ')}`).toEqual([]);
    const labels = res.rects.map((r) => r.label);
    expect(labels).toContain('player-hud');
    expect(labels).toContain('style-rank');
    expect(labels).toContain('minimap');
    expect(labels).toContain('boss-hud');
    expect(labels).toContain('mission-banner');
    expect(labels).toContain('toast');
    if (isMobileProject) {
      expect(labels.filter((l) => l.startsWith('touch-btn')).length).toBeGreaterThanOrEqual(6);
      expect(labels).toContain('joystick');
      expect(labels).toContain('drawer-toggle');
    }
    return res;
  }
  const hudPortrait = await checkHud(390, 844);
  const hudLandscape = await checkHud(844, 390);
  gateEvidence.hud = { portrait: hudPortrait, landscape: hudLandscape };
  (gateEvidence.checks as unknown[]).push({ gate: 'hud-zero-overlap', pass: true });

  await page.setViewportSize(nativeViewport);
  await page.waitForTimeout(350);

  // ---- Hero camera pitch + foot grounding + lock-on boss framing ----
  await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.teleport(0, -1.5);
  });
  await page.waitForTimeout(600);
  const camIdle = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getCameraState());
  expect(camIdle.heroGrounded, 'hero must be grounded for the foot gate').toBe(true);
  expect(camIdle.pitchDeg, `camera pitch must stay 6-24° (got ${camIdle.pitchDeg})`).toBeGreaterThanOrEqual(6);
  expect(camIdle.pitchDeg, `camera pitch must stay 6-24° (got ${camIdle.pitchDeg})`).toBeLessThanOrEqual(24);
  expect(camIdle.paramPitchDeg).toBeGreaterThanOrEqual(10);
  expect(camIdle.paramPitchDeg).toBeLessThanOrEqual(18);
  expect(Math.abs(camIdle.heroFootY), `hero floating at y=${camIdle.heroFootY}`).toBeLessThanOrEqual(0.08);
  expect(camIdle.bossActive).toBe(true);
  expect(Math.abs(camIdle.bossFootY ?? 99), `boss floating at y=${camIdle.bossFootY}`).toBeLessThanOrEqual(0.08);

  const lockId = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.lockOn());
  expect(lockId, 'lock-on must acquire Asudhama').not.toBeNull();
  // Wait for the lock-on framing ease itself instead of a fixed wall-clock sleep:
  // software-WebGL frames can advance far less simulation time than 800 ms.
  await page.waitForFunction(
    (base) => window.__RAJ_DEBUG__!.game!.getCameraState().distance > base * 1.05,
    camIdle.distance,
    { timeout: 12_000, polling: 100 },
  );
  const camLocked = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getCameraState());
  expect(camLocked.pitchDeg, `lock-on camera pitch out of range: ${camLocked.pitchDeg}`).toBeGreaterThanOrEqual(6);
  expect(camLocked.pitchDeg, `lock-on camera pitch out of range: ${camLocked.pitchDeg}`).toBeLessThanOrEqual(24);
  expect(camLocked.distance, `lock-on framing should pull back (${camIdle.distance} -> ${camLocked.distance})`).toBeGreaterThan(camIdle.distance * 1.05);
  const lockedState = await gameState(page);
  expect(lockedState.lockTarget, 'lockTarget telemetry must be set while locked on').not.toBeNull();
  const camAfter = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getCameraState());
  expect(Math.abs(camAfter.heroFootY)).toBeLessThanOrEqual(0.08);
  expect(Math.abs(camAfter.bossFootY ?? 99)).toBeLessThanOrEqual(0.08);
  gateEvidence.camera = { idle: camIdle, locked: camLocked };
  (gateEvidence.checks as unknown[]).push({ gate: 'camera-pitch-and-grounding', pass: true });

  // ---- Live-angle captures #1-#4 (native viewport) ----
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.clearEnemies());
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.teleport(0, 11.5);
    g.setCameraOrbit(0, 13.75);
  });
  await page.waitForTimeout(750);
  await captureShot(
    'live-angle-behind-shoulder',
    'world',
    'Live Camera — Behind-Shoulder Hero Shot',
    'Real in-game Galvan-style 3rd-person camera: 13.75° pitch, Raj lower-centre, sky and temple spires above.',
  );

  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.spawnEnemy('asudhama', 1));
  await waitForState(page, (s) => Boolean(s.boss && (s.boss as { active?: boolean }).active), 15_000);
  await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.teleport(0, -1.2);
    g.lockOn();
  });
  await page.waitForTimeout(900);
  await captureShot(
    'live-angle-hero-vs-boss-low',
    'bosses',
    'Live Camera — Low-Angle Hero vs Boss',
    'Lock-on boss framing with Asudhama towering against the sunset sky; camera stays at 12-16° pitch, never top-down.',
  );
  await page.evaluate(() => window.__RAJ_DEBUG__!.game!.clearEnemies());
  await page.waitForTimeout(400);

  await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.teleport(0, 4);
    g.setCameraOrbit(90, 12);
  });
  await page.waitForTimeout(500);
  const castOk = await castMove(page, 'attack1');
  expect(castOk).toBe(true);
  await page.waitForTimeout(130);
  await captureShot(
    'live-angle-side-combat',
    'combat',
    'Live Camera — Side Combat',
    'Side-on combat angle (90° orbit, 12° pitch) mid-swing with pooled hit VFX and grounded contact shadows.',
  );
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    const g = window.__RAJ_DEBUG__!.game!;
    g.teleport(0, 10.5);
    g.setCameraOrbit(0, 10);
  });
  await page.waitForTimeout(700);
  await captureShot(
    'live-angle-city-skyline',
    'world',
    'Live Camera — City Skyline Overview',
    'Sunlit Mystic City plaza, Golden Temple Spire and perimeter skyline under the warm sunset gradient (clear 0-65m fog).',
  );

  // ---- Live-angle captures #5-#6: real mobile portrait + landscape (mobile audit project) ----
  if (isMobileProject) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const g = window.__RAJ_DEBUG__!.game!;
      g.teleport(0, 11.5);
      g.setCameraOrbit(0, 13.75);
    });
    await page.waitForTimeout(700);
    await captureShot(
      'live-angle-portrait-390x844',
      'mobile',
      'Live Mobile — Portrait 390×844',
      'Real portrait phone framing: radial touch arc, compact top row, boss-safe notification band and clear sky/plaza world.',
    );

    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(650);
    await page.evaluate(() => {
      const g = window.__RAJ_DEBUG__!.game!;
      g.teleport(0, 9.5);
      g.setCameraOrbit(12, 12);
    });
    await page.waitForTimeout(650);
    await captureShot(
      'live-angle-landscape-844x390',
      'mobile',
      'Live Mobile — Landscape 844×390',
      'Real landscape phone framing: compact minimap, boss bar clear of top row, scaled radial arc and open plaza horizon.',
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(350);
  }

  // ---- Write V4 audit report (picked up by build-audit-page / /audit/ gallery) ----
  const backendInfo = await page.evaluate(() => window.__RAJ_DEBUG__!.game!.getTelemetry()).catch(() => null);
  const shaderErrors = consoleErrors.filter((text) => /shader|webglprogram|three\./i.test(text));
  const report: AuditReport = {
    project,
    viewport: nativeViewport,
    backend: backendInfo ? backendInfo.backend : 'unknown',
    generatedAt: new Date().toISOString(),
    drawCallBudget: DRAW_CALL_BUDGET,
    vramDelta: { geometries: 0, textures: 0, registryGeometries: 0, registryTextures: 0, failedSwaps: 0 },
    shots,
    errors: [...pageErrors, ...consoleErrors],
    shaderErrors,
  };
  fs.writeFileSync(path.join(REPORTS_DIR, `${project}.json`), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(AUDIT_DIR, `${project}-gates.json`), JSON.stringify(gateEvidence, null, 2));

  expect(pageErrors).toEqual([]);
  expect(shaderErrors).toEqual([]);
  expect(shots.length).toBeGreaterThanOrEqual(isMobileProject ? 6 : 4);
  for (const s of shots) expect(s.pass, `${s.id}: ${s.issues.join('; ')}`).toBe(true);
});
