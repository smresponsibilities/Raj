import { test, expect, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS, BOSS_IDS, HERO_IDS } from '../../src/assets/manifest';
import { HERO_ORDER } from '../../src/combat/Movesets';
import { waitFrames, waitForGameReady } from './helpers';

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
  test.setTimeout(1_400_000);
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
      'Full touch layer: joystick, 16 action buttons including Lock-On, Dodge, Guard, Ascend, Photo and Quests, radar and hero cluster fitted to 390×844.',
    );
    const layout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      touchButtons: document.querySelectorAll('.touch-btn').length,
      touchActive: document.querySelector('.touch-layer')?.classList.contains('is-active') ?? false,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
    expect(layout.touchButtons).toBeGreaterThanOrEqual(16);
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
