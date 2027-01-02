import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * R14-5-T1: capture 13 characters × 4 3D audit views (neutral A-pose, action
 * pose, face close-up, wireframe) into audit-dist/character-audit/shots/.
 * tools/assets/build-character-audit.py combines these with the real film
 * frame from docs/references/film_best_refs into the 5-column side-by-side
 * sheets and the /Raj/audit/characters.html gallery.
 */

const CHARACTERS = [
  'raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta',
  'demon_scout', 'asudhama', 'kaalicharan', 'vizukama', 'zohak',
];
const OUT_DIR = path.join(process.cwd(), 'audit-dist', 'character-audit');
const SHOTS_DIR = path.join(OUT_DIR, 'shots');

test('R14-5 character audit: 13 characters film-vs-3D capture set', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes('mobile'), 'character side-by-side audit runs once on desktop');
  test.setTimeout(900_000);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?mode=viewer&asset=raj');
  await page.waitForFunction(
    () => window.__RAJ_DEBUG__?.mode === 'viewer' && window.__RAJ_DEBUG__?.viewer?.ready === true,
    undefined,
    { timeout: 120_000 },
  );
  // Hide the inspector chrome so the 3D model fills the audit captures.
  await page.evaluate(() => {
    document
      .querySelectorAll('.viewer-left, .viewer-right, .viewer-topbar, .viewer-hint, #viewer-loading')
      .forEach((el) => ((el as HTMLElement).style.display = 'none'));
  });

  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
  const captures: { id: string; shots: Record<string, string>; telemetry: unknown }[] = [];

  for (const id of CHARACTERS) {
    await page.evaluate(async (assetId) => {
      const viewer = window.__RAJ_DEBUG__!.viewer!;
      await viewer.setAsset(assetId);
      viewer.setLighting('sunset');
      viewer.setClipSpeed(1);
      viewer.toggleWireframe(false);
      viewer.playClip('Idle');
    }, id);
    await page.waitForFunction(
      (assetId) => window.__RAJ_DEBUG__!.viewer!.getAssetState().id === assetId,
      id,
      { timeout: 30_000, polling: 80 },
    );
    await page.waitForTimeout(420);
    const telemetry = await page.evaluate(() => {
      const s = window.__RAJ_DEBUG__!.viewer!.getAssetState();
      return { triangles: s.triangles, joints: s.joints, clips: s.clips.length, renderer: window.__RAJ_DEBUG__!.renderer };
    });
    const shots: Record<string, string> = {};

    // 1) Neutral A-pose / idle.
    const neutral = path.join(SHOTS_DIR, `${id}-neutral.png`);
    await page.screenshot({ path: neutral });
    shots.neutral = neutral;

    // 2) Action pose (mid-swing of Attack1 or Special).
    let clip = 'Attack1';
    const clips = await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.getClips());
    if (!clips.includes('Attack1')) clip = clips.includes('Special') ? 'Special' : clips[0];
    await page.evaluate((c) => {
      const v = window.__RAJ_DEBUG__!.viewer!;
      v.setClipSpeed(0.4);
      v.playClip(c);
    }, clip);
    await page.waitForTimeout(280);
    const action = path.join(SHOTS_DIR, `${id}-action.png`);
    await page.screenshot({ path: action });
    shots.action = action;
    await page.evaluate(() => {
      const v = window.__RAJ_DEBUG__!.viewer!;
      v.setClipSpeed(1);
      v.playClip('Idle');
    });
    await page.waitForTimeout(320);

    // 3) Face expression close-up (centre-upper framed crop of the idle pose).
    const faceClip = {
      x: Math.max(0, Math.round(viewport.width / 2 - 190)),
      y: Math.max(0, Math.round(viewport.height * 0.12)),
      width: 380,
      height: 380,
    };
    const face = path.join(SHOTS_DIR, `${id}-face.png`);
    try {
      await page.screenshot({ path: face, clip: faceClip });
    } catch {
      await page.screenshot({ path: face });
    }
    shots.face = face;

    // 4) Wireframe + provenance badge panel.
    await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.toggleWireframe(true));
    await page.waitForTimeout(260);
    const wireframe = path.join(SHOTS_DIR, `${id}-wireframe.png`);
    await page.screenshot({ path: wireframe });
    shots.wireframe = wireframe;
    await page.evaluate(() => window.__RAJ_DEBUG__!.viewer!.toggleWireframe(false));

    captures.push({ id, shots, telemetry });
    console.log(`[character-audit] captured ${id} ${JSON.stringify(telemetry)}`);
  }

  fs.writeFileSync(
    path.join(OUT_DIR, 'captures.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), viewport, captures, errors }, null, 2),
  );
  expect(captures.length).toBe(13);
  expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
});
