// Fixed camera and lights. Never refit individual poses (that would conceal root drift).
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const source = process.env.MODEL_DIR || 'public/assets/models/characters';
const detail = process.env.DETAIL_VIEW || '';
if (!['', 'head', 'torso', 'legs', 'strike', 'expression'].includes(detail))
  throw Error('Choose head, torso, legs, strike or expression');
const dest = path.join(process.env.REVIEW_DIR || 'artifacts/review', detail);
const ids = process.argv.slice(2);
if (!ids.length)
  ids.push(
    ...fs
      .readdirSync(source)
      .filter((f) => f.endsWith('.glb') && !f.includes('_lod'))
      .map((f) => f.slice(0, -4)),
  );
fs.mkdirSync(dest, { recursive: true });
const server = await createServer({
  configFile: false,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
});
server.middlewares.use('/review-page', (_, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end('<html><head><link rel="icon" href="data:,"></head></html>');
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      '--enable-unsafe-swiftshader',
      ...(process.env.RAJ_MESA === '1'
        ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist']
        : []),
    ],
  });
  const page = await browser.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 500));
  });
  await page.goto(server.resolvedUrls.local[0] + 'review-page');
  await page.evaluate(async (detail) => {
    const T = await import('/node_modules/three/build/three.webgpu.js');
    const { finishCharacter } = await import('/src/engine/CharacterFinish.ts');
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const { MeshoptDecoder } =
      await import('/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const renderer = new T.WebGPURenderer({
      forceWebGL: true,
      antialias: true,
    });
    await renderer.init();
    renderer.setSize(400, 480);
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1, 1, 1.2, -1.2, 0.01, 30);
    scene.background = new T.Color(0x202a40);
    scene.add(new T.HemisphereLight(0xfffaff, 0xa4b2cf, 1.65));
    for (const [x, y, z, color, intensity] of [
      [3, 5, 4, 0xffedd7, 2.05],
      [-3, 2, -3, 0xafceff, 2.4],
    ]) {
      const l = new T.DirectionalLight(color, intensity);
      l.position.set(x, y, z);
      scene.add(l);
    }
    window.renderSheet = async (bytes) => {
      const { scene: root, animations } = await loader.parseAsync(Uint8Array.fromBase64(bytes).buffer, '');
      scene.add(root);
      const bounds = new T.Box3().setFromObject(root, true);
      const center = bounds.getCenter(new T.Vector3());
      const size = bounds.getSize(new T.Vector3());
      await finishCharacter(root, async (path) => (await loader.loadAsync('/' + path)).scene);
      camera.zoom = 1.64 / Math.max(size.y, size.x * 1.2, size.z * 1.2);
      if (detail && detail !== 'strike') {
        center.y +=
          size.y * (['head', 'expression'].includes(detail) ? 0.378 : detail === 'legs' ? -0.27 : 0.1);
        camera.zoom *= ['head', 'expression'].includes(detail) ? 4.1 : 2.15;
      }
      camera.updateProjectionMatrix();
      let guardPalette;
      const frames = [],
        mixer = new T.AnimationMixer(root);
      const views =
        detail === 'expression'
          ? [0, 0.41, 0.44, 0.485, 0.54]
              .map((t) => [0, 'Idle', t])
              .concat([
                [0, 'Attack1', 0.09],
                [0, 'Attack1', 0.18],
                [0, 'HitReact', 0.12],
              ])
          : detail === 'strike'
            ? [0, 0.045, 0.09, 0.135, 0.18, 0.24, 0.34, 0.46].map((t) => [-0.64, 'Attack1', t])
            : [
                [0],
                [0.72],
                [Math.PI / 2],
                [Math.PI],
                [0.38, 'Guard', 0],
                [-0.48, 'Attack1', 0.18],
                [0.63, 'Special', 0.41],
                [-0.75, 'Counter', 0.13],
              ];
      for (const [angle, name, t] of views) {
        mixer.stopAllAction();
        if (name) {
          const clip = T.AnimationClip.findByName(animations, name);
          if (!clip) throw Error('Missing ' + name);
          mixer.clipAction(clip).play();
          mixer.update(name === 'Idle' ? t * clip.duration : t);
        }
        camera.position.copy(center).add(new T.Vector3(-Math.sin(angle) * 6, 0, Math.cos(angle) * 6));
        camera.lookAt(center);
        // Three updates the skeleton buffer only once per animation frame.
        await new Promise(requestAnimationFrame);
        renderer.render(scene, camera);
        // Guard and strike must produce different skin matrices on the GPU.
        const skin = root.getObjectByProperty('isSkinnedMesh', true);
        if (name === 'Guard' || (name === 'Attack1' && (t === 0 || (detail === 'expression' && t === 0.09))))
          guardPalette = skin.skeleton.boneMatrices.slice();
        if (
          name === 'Attack1' &&
          t === 0.18 &&
          !skin.skeleton.boneMatrices.some((v, i) => Math.abs(v - guardPalette[i]) > 0.01)
        )
          throw Error('Frozen skin at attack contact');
        frames.push(renderer.domElement.toDataURL().split(',')[1]);
      }
      scene.remove(root);
      root.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          for (const mat of [o.material].flat()) {
            for (const value of Object.values(mat)) if (value?.isTexture) value.dispose();
            mat.dispose();
          }
        }
      });
      return frames;
    };
  }, detail);
  for (const id of ids) {
    if (!/^[a-z0-9_]+$/.test(id)) throw Error('Invalid id');
    const frames = await page.evaluate(
      (bytes) => window.renderSheet(bytes),
      fs.readFileSync(path.join(source, id + '.glb')).toString('base64'),
    );
    for (const [offset, suffix] of [
      [0, ''],
      [4, '-poses'],
    ]) {
      const files = frames.slice(offset, offset + 4).map((frame, i) => ({
        input: Buffer.from(frame, 'base64'),
        left: i * 400,
        top: 0,
      }));
      await sharp({
        create: {
          width: 1600,
          height: 480,
          channels: 3,
          background: '#202a40',
        },
      })
        .composite(files)
        .png()
        .toFile(path.join(dest, id + suffix + '.png'));
    }
    const crypto = await import('node:crypto');
    const digest = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(source, id + '.glb')))
      .digest('hex');
    fs.writeFileSync(path.join(dest, id + '.sha256'), digest);
    console.log(id);
  }
} finally {
  await browser?.close();
  await server.close();
}
