import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { weatherModifiers, type WeatherMode } from '../world/WeatherRules';
import {
  CAMERA_FAR,
  SKY_DOME_MATERIAL,
  SKY_DOME_RADIUS,
  SKY_MESH_MATERIAL,
  SKY_MESH_SCALE,
  SUN_GLOW_DISTANCE,
} from './skyGeometry';

export type LightingMode = 'sunset' | 'day' | 'night';
export type QualityPreset = 'high' | 'medium' | 'mobile';
export type ResolutionScale = '0.75' | '1.0' | 'native';
export type RendererMode = 'auto' | 'webgl2';

interface SkyPreset {
  elevation: number;
  azimuth: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  cloudCoverage: number;
  cloudDensity: number;
  sunDisc: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  envIntensity: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
}

const PRESETS: Record<LightingMode, SkyPreset> = {
  sunset: {
    elevation: 18, azimuth: 212, rayleigh: 2.4, mieCoefficient: 0.016, mieDirectionalG: 0.84,
    cloudCoverage: 0.42, cloudDensity: 0.36, sunDisc: 1,
    sunColor: 0xffb066, sunIntensity: 3.6, hemiSky: 0x93b4ff, hemiGround: 0x5a3320, hemiIntensity: 0.6,
    exposure: 1.05, fogColor: 0xff9a5a, fogNear: 65, fogFar: 270, envIntensity: 0.85,
    bloomStrength: 0.42, bloomRadius: 0.56, bloomThreshold: 0.82,
  },
  day: {
    elevation: 54, azimuth: 130, rayleigh: 1.25, mieCoefficient: 0.004, mieDirectionalG: 0.8,
    cloudCoverage: 0.28, cloudDensity: 0.3, sunDisc: 1,
    sunColor: 0xfff1d6, sunIntensity: 3.8, hemiSky: 0xa8caff, hemiGround: 0x54422e, hemiIntensity: 0.55,
    exposure: 1.0, fogColor: 0xb7d2ee, fogNear: 80, fogFar: 320, envIntensity: 0.78,
    bloomStrength: 0.26, bloomRadius: 0.42, bloomThreshold: 0.9,
  },
  night: {
    elevation: -6, azimuth: 310, rayleigh: 0.55, mieCoefficient: 0.002, mieDirectionalG: 0.72,
    cloudCoverage: 0.16, cloudDensity: 0.22, sunDisc: 0,
    sunColor: 0x9db7ff, sunIntensity: 1.2, hemiSky: 0x253560, hemiGround: 0x0a0d18, hemiIntensity: 0.62,
    exposure: 1.12, fogColor: 0x0b1630, fogNear: 55, fogFar: 230, envIntensity: 0.55,
    bloomStrength: 0.55, bloomRadius: 0.6, bloomThreshold: 0.78,
  },
};

/** Vivid sky-dome gradient stops (canvas top = zenith, 0.5 = horizon). */
const SKY_GRADIENTS: Record<LightingMode, [number, string][]> = {
  sunset: [
    [0.0, '#241b58'],
    [0.26, '#4b2a72'],
    [0.42, '#9c4a6f'],
    [0.5, '#ff8a3a'],
    [0.545, '#ffc56a'],
    [0.68, '#b85a32'],
    [1.0, '#24130e'],
  ],
  day: [
    [0.0, '#1c57b8'],
    [0.32, '#3f8ce0'],
    [0.5, '#bfe1ff'],
    [0.58, '#e8f4ff'],
    [0.72, '#7fa6c9'],
    [1.0, '#243447'],
  ],
  night: [
    [0.0, '#050818'],
    [0.34, '#101c3e'],
    [0.5, '#233a66'],
    [0.58, '#1b2742'],
    [0.78, '#0c1222'],
    [1.0, '#04050b'],
  ],
};

function createSkyGradientTexture(stops: [number, string][]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    for (const [at, color] of stops) grad.addColorStop(at, color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function createSunGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255, 247, 224, 1)');
    g.addColorStop(0.12, 'rgba(255, 226, 160, 0.95)');
    g.addColorStop(0.32, 'rgba(255, 168, 84, 0.55)');
    g.addColorStop(0.62, 'rgba(255, 120, 54, 0.2)');
    g.addColorStop(1.0, 'rgba(255, 96, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface RenderContext {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  pipeline: THREE.RenderPipeline;
  lighting: LightingMode;
  weather: WeatherMode;
  backendLabel: string;
  isTouch: boolean;
  readonly gpuMs: number | null;
  readonly gpuTimingSupported: boolean;
  /** Draw calls recorded by the most recent pipeline.render() (per-frame, stable). */
  readonly lastFrameCalls: number;
  setLighting(mode: LightingMode): void;
  setWeather(mode: WeatherMode): void;
  setBloomBoost(multiplier: number): void;
  setQuality(preset: QualityPreset): void;
  setResolutionScale(scale: ResolutionScale): void;
  setShadowFocus(x: number, z: number): void;
  setShadowExtent(halfSize: number, far: number): void;
  setExposure(value: number): void;
  resize(width: number, height: number): void;
  render(): void;
  compileAsync(
    object: THREE.Object3D,
    camera: THREE.Camera,
    targetScene: THREE.Scene | null,
    onProgress?: (event: ProgressEvent) => void,
  ): Promise<void>;
  loadHdrEnvironment(url: string): Promise<void>;
  dispose(): void;
}

export function detectTouch(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse || (navigator.maxTouchPoints ?? 0) > 0;
}

export function detectAutomation(): boolean {
  return typeof navigator !== 'undefined' && navigator.webdriver === true;
}

export function pixelRatioCap(isTouch: boolean): number {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  // Software-WebGL automation renders every frame on the CPU; 0.5x with MSAA
  // off keeps the 1280×720 audit captures legible while cutting fragment work
  // by ~12x versus full-res MSAA.
  if (detectAutomation()) return 0.5;
  return Math.min(raw, isTouch ? 1.5 : 2);
}

/**
 * Software-WebGL automation tier: unlit textured materials for the large static
 * city meshes (characters, bosses and VFX keep full PBR). Standard/Physical
 * shading over full-screen city surfaces made SwiftShader frames take seconds;
 * MeshBasicMaterial keeps the painted albedo, fog and tone-mapped pipeline at
 * a fraction of the fragment cost. Never runs on real GPUs.
 */
export function applyAutomationMaterialFallback(root: THREE.Object3D): void {
  const cache = new Map<THREE.Material, THREE.Material>();
  const convert = (mat: THREE.Material): THREE.Material => {
    if (!mat || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return mat;
    const cached = cache.get(mat);
    if (cached) return cached;
    const src = mat as THREE.MeshStandardMaterial;
    const out = new THREE.MeshBasicMaterial({
      color: src.color ?? new THREE.Color(0xffffff),
      map: src.map ?? null,
      transparent: src.transparent,
      opacity: src.opacity,
      alphaTest: src.alphaTest,
      side: src.side,
      fog: src.fog,
      depthWrite: src.depthWrite,
    });
    cache.set(mat, out);
    return out;
  };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map(convert);
    else mesh.material = convert(mesh.material);
  });
}

function applySkyPreset(sky: SkyMesh, preset: SkyPreset, disableClouds: boolean): void {
  const phi = THREE.MathUtils.degToRad(90 - preset.elevation);
  const theta = THREE.MathUtils.degToRad(preset.azimuth);
  const dir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  sky.sunPosition.value.copy(dir);
  // r188 deprecated SkyMesh.turbidity; never assign it. Aerosol haze is driven
  // through mieCoefficient alone (see PRESETS and weather derived presets).
  sky.rayleigh.value = preset.rayleigh;
  sky.mieCoefficient.value = preset.mieCoefficient;
  sky.mieDirectionalG.value = preset.mieDirectionalG;
  sky.showSunDisc.value = preset.sunDisc;
  sky.sunSize.value = 1.0;
  if (disableClouds) {
    sky.cloudCoverage.value = 0;
    sky.cloudDensity.value = 0;
  } else {
    sky.cloudCoverage.value = preset.cloudCoverage;
    sky.cloudDensity.value = preset.cloudDensity;
    sky.cloudElevation.value = 0.5;
    sky.cloudSpeed.value = 0.00002;
  }
}

function resolveBackendLabel(renderer: THREE.WebGPURenderer): string {
  const backend = renderer.backend as { isWebGPUBackend?: boolean; isWebGLBackend?: boolean } | undefined;
  if (backend?.isWebGPUBackend) return 'WebGPU';
  if (backend?.isWebGLBackend) return 'WebGL2';
  const name = renderer.backend?.constructor?.name ?? '';
  if (/webgpu/i.test(name)) return 'WebGPU';
  if (/webgl/i.test(name)) return 'WebGL2';
  return typeof navigator !== 'undefined' && 'gpu' in navigator ? 'WebGPU (WebGL2 fallback capable)' : 'WebGL2';
}

/** Optional HDR panorama path — uses r188 HDRLoader (never legacy RGBELoader). */
export async function loadHdrTexture(url: string): Promise<THREE.Texture> {
  const loader = new HDRLoader();
  const texture = await loader.loadAsync(url);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}

export async function createRenderContext(
  canvas: HTMLCanvasElement,
  options: {
    lighting?: LightingMode;
    fov?: number;
    bloom?: boolean;
    shadowExtent?: number;
    rendererMode?: RendererMode;
    resolutionScale?: ResolutionScale;
  } = {},
): Promise<RenderContext> {
  const isTouch = detectTouch();
  const isAutomation = detectAutomation();
  const perfLite = isTouch || isAutomation;
  const renderer = new THREE.WebGPURenderer({
    canvas,
    // Software-WebGL automation pays 4× MSAA on every PBR pixel; disable MSAA
    // there (the scene still renders at 0.75 DPR) and keep it on real browsers.
    antialias: !isAutomation,
    powerPreference: 'high-performance',
    // r188 WebGPURenderer option: force the WebGL2 backend for Compatibility mode.
    forceWebGL: options.rendererMode === 'webgl2',
  });
  await renderer.init();
  let qualityCap = isTouch ? 1.5 : 2;
  let resolutionScale: ResolutionScale = options.resolutionScale ?? 'native';
  const applyPixelRatio = (): void => {
    const nativeCap = pixelRatioCap(isTouch);
    let ratio: number;
    if (resolutionScale === '0.75') ratio = Math.max(0.5, nativeCap * 0.75);
    else if (resolutionScale === '1.0') ratio = 1;
    else ratio = nativeCap;
    renderer.setPixelRatio(Math.max(0.5, Math.min(ratio, qualityCap)));
  };
  applyPixelRatio();
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  // Automated E2E/audit suites render on SwiftShader (software WebGL2), where
  // full-scene PCF shadow sampling and its huge shader programs made city
  // frames take seconds and pushed shader prewarm over a minute. Skip shadow
  // maps for automation only (grounded contact shadows stay on); real
  // browsers keep full PCF shadows.
  renderer.shadowMap.enabled = !isAutomation;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // r188 GPUTimer replaces the removed `trackTimestamp` option. Timeliness are
  // read back asynchronously; unsupported backends (software/Safari) yield null.
  let gpuTimer: THREE.GPUTimer | null = null;
  try {
    gpuTimer = new THREE.GPUTimer(renderer);
  } catch (err) {
    console.warn('[RendererSetup] GPUTimer unavailable', err);
    gpuTimer = null;
  }
  let gpuMs: number | null = null;
  let gpuPending = false;
  let lastFrameCalls = 0;
  const gpuTimingSupported = (renderer.backend as { hasTimestamp?: boolean }).hasTimestamp === true;

  const width = Math.max(1, canvas.clientWidth || window.innerWidth);
  const height = Math.max(1, canvas.clientHeight || window.innerHeight);
  renderer.setSize(width, height, false);

  const scene = new THREE.Scene();
  // Deep-indigo clear fallback so a missing sky can never present as grey.
  renderer.setClearColor(0x1a1340, 1);
  scene.background = new THREE.Color(0x1a1340);
  const camera = new THREE.PerspectiveCamera(options.fov ?? 58, width / height, 0.1, CAMERA_FAR);
  camera.position.set(0, 3, 7);

  // Fallback gradient dome (always visible if SkyMesh is clipped/unsupported),
  // sized inside the camera far plane and kept centred on the camera every frame.
  const skyGradientTextures: Record<LightingMode, THREE.CanvasTexture> = {
    sunset: createSkyGradientTexture(SKY_GRADIENTS.sunset),
    day: createSkyGradientTexture(SKY_GRADIENTS.day),
    night: createSkyGradientTexture(SKY_GRADIENTS.night),
  };
  const skyDomeMat = new THREE.MeshBasicMaterial({
    map: skyGradientTextures.sunset,
    side: THREE.BackSide,
    fog: SKY_DOME_MATERIAL.fog,
    depthWrite: SKY_DOME_MATERIAL.depthWrite,
    toneMapped: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(SKY_DOME_RADIUS, 32, 16), skyDomeMat);
  skyDome.name = 'sky_gradient_dome';
  skyDome.renderOrder = -20;
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  const sunGlowTex = createSunGlowTexture();
  const sunGlowMat = new THREE.SpriteMaterial({
    map: sunGlowTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    opacity: 0.95,
  });
  const sunGlow = new THREE.Sprite(sunGlowMat);
  sunGlow.name = 'sun_glow';
  sunGlow.scale.setScalar(60);
  sunGlow.renderOrder = -10;
  scene.add(sunGlow);

  const sky = new SkyMesh();
  // r188 SkyMesh is a unit box: scale into the camera far plane. The old scale
  // 10000 was clipped by a short far plane and vanished.
  sky.scale.setScalar(SKY_MESH_SCALE);
  sky.frustumCulled = false;
  const skyMat = sky.material as THREE.Material & { fog?: boolean };
  if (skyMat) {
    skyMat.fog = SKY_MESH_MATERIAL.fog;
    skyMat.needsUpdate = true;
  }
  // r188 SkyMesh outputs physical HDR sky radiance (tens of linear units); with
  // AgX at gameplay exposure plus bloom it washes the whole frame to near-white
  // (CI measured sky meanSat 0.011 / meanLuma 246). Keep SkyMesh for the PMREM
  // environment (envSky) and draw the visible sky with the display-referred
  // gradient dome + sun glow, which is tuned to the sunset palette.
  sky.visible = false;
  scene.add(sky);

  const envSky = new SkyMesh();
  envSky.scale.setScalar(1000);
  envSky.frustumCulled = false;

  const sun = new THREE.DirectionalLight(0xffb066, 3.4);
  // ShadowNode renders shadow maps whenever the light casts shadows even with
  // renderer.shadowMap.enabled=false, so automation must clear castShadow too.
  sun.castShadow = !isAutomation;
  const shadowSize = perfLite ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0x93b4ff, 0x4b2a1a, 0.55);
  scene.add(hemi);

  let pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget: { dispose(): void; texture: THREE.Texture } | null = null;
  let hdrTarget: { dispose(): void; texture: THREE.Texture } | null = null;

  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');
  const bloomPass = bloom(sceneColor, 0.42, 0.56, 0.82);
  if (options.bloom === false) {
    pipeline.outputNode = sceneColor;
  } else {
    pipeline.outputNode = sceneColor.add(bloomPass);
  }
  pipeline.needsUpdate = true;

  let lighting: LightingMode = options.lighting ?? 'sunset';
  let weather: WeatherMode = 'clear';
  let bloomBoost = 1;
  let shadowHalf = options.shadowExtent ?? 26;
  let shadowFar = 110;
  const sunDirection = new THREE.Vector3(0.4, 0.3, 0.6).normalize();
  let focusX = 0;
  let focusZ = 0;
  const lastGlowDir = new THREE.Vector3(0.4, 0.4, -0.8).normalize();

  const effectivePreset = (mode: LightingMode, weatherMode: WeatherMode): SkyPreset => {
    const base = PRESETS[mode];
    if (weatherMode === 'clear') return base;
    const mods = weatherModifiers(weatherMode);
    if (weatherMode === 'monsoon') {
      return {
        ...base,
        elevation: Math.max(8, base.elevation),
        rayleigh: Math.max(2.6, base.rayleigh),
        cloudCoverage: 0.86,
        cloudDensity: 0.72,
        sunColor: base.sunColor,
        sunIntensity: base.sunIntensity * 0.74,
        hemiSky: 0x7f95b8,
        hemiGround: 0x2c3440,
        hemiIntensity: base.hemiIntensity * 0.85,
        exposure: base.exposure * mods.exposureMul,
        fogColor: mods.fogColor,
        fogNear: Math.max(35, base.fogNear * 0.65),
        fogFar: Math.max(150, base.fogFar * 0.7),
        envIntensity: base.envIntensity * 0.72,
        bloomStrength: base.bloomStrength * mods.bloomBoost,
      };
    }
    return {
      ...base,
      elevation: Math.max(6, Math.min(14, base.elevation)),
      rayleigh: 3.6,
      mieCoefficient: 0.032,
      cloudCoverage: 0.64,
      cloudDensity: 0.6,
      sunDisc: 1,
      sunColor: 0xff3b2e,
      sunIntensity: base.sunIntensity * 0.72,
      hemiSky: 0x6b1a28,
      hemiGround: 0x1a0608,
      hemiIntensity: Math.max(0.68, base.hemiIntensity),
      exposure: base.exposure * mods.exposureMul,
      fogColor: mods.fogColor,
      fogNear: Math.max(30, base.fogNear * 0.6),
      fogFar: Math.max(140, base.fogFar * 0.65),
      envIntensity: base.envIntensity * 0.62,
      bloomStrength: base.bloomStrength * mods.bloomBoost,
      bloomRadius: 0.68,
      bloomThreshold: 0.72,
    };
  };

  const applyBloom = (preset: SkyPreset): void => {
    bloomPass.strength.value = preset.bloomStrength * bloomBoost;
    bloomPass.radius.value = preset.bloomRadius;
    bloomPass.threshold.value = preset.bloomThreshold;
  };

  const applyLighting = (mode: LightingMode, force = false): void => {
    if (mode === lighting && !force && envTarget !== null) return;
    lighting = mode;
    const preset = effectivePreset(mode, weather);
    applySkyPreset(sky, preset, perfLite);
    applySkyPreset(envSky, preset, true);
    envSky.showSunDisc.value = 0;

    const envScene = new THREE.Scene();
    envScene.add(envSky);
    if (envTarget) envTarget.dispose();
    envTarget = pmrem.fromScene(envScene, 0.04, 0.1, 1000);
    scene.environment = mode === 'sunset' && hdrTarget ? hdrTarget.texture : envTarget.texture;
    scene.environmentIntensity = preset.envIntensity;

    const phi = THREE.MathUtils.degToRad(90 - preset.elevation);
    const theta = THREE.MathUtils.degToRad(preset.azimuth);
    sunDirection.setFromSphericalCoords(1, phi, theta);
    let glowDir = sunDirection.clone();
    if (mode === 'night' && weather !== 'eclipse') {
      // Moon key light and glow from above so silhouettes read at night.
      sunDirection.set(0.35, 0.78, 0.52).normalize();
      glowDir = sunDirection.clone();
    }
    sun.color.setHex(preset.sunColor);
    sun.intensity = preset.sunIntensity;
    sun.position.copy(sunDirection).multiplyScalar(70).add(new THREE.Vector3(focusX, 0, focusZ));
    sun.target.position.set(focusX, 0, focusZ);
    sun.target.updateMatrixWorld();
    hemi.color.setHex(preset.hemiSky);
    hemi.groundColor.setHex(preset.hemiGround);
    hemi.intensity = preset.hemiIntensity;
    renderer.toneMappingExposure = preset.exposure;
    // Linear fog: crystal clear 0-65m in clear weather; only the distant skyline hazes.
    scene.fog = new THREE.Fog(preset.fogColor, preset.fogNear, preset.fogFar);
    skyDomeMat.map = skyGradientTextures[mode];
    skyDomeMat.color.setHex(weather === 'monsoon' ? 0xb9c4d6 : weather === 'eclipse' ? 0xff8c7a : 0xffffff);
    skyDomeMat.needsUpdate = true;
    const glowColor = weather === 'eclipse' ? 0xff6a48 : mode === 'night' ? 0xbfd4ff : mode === 'day' ? 0xfff0d0 : 0xfff2d6;
    sunGlowMat.color.setHex(glowColor);
    sunGlowMat.opacity = weather === 'monsoon' ? 0.28 : weather === 'eclipse' ? 0.55 : mode === 'night' ? 0.5 : 0.95;
    const glowScale = weather === 'eclipse' ? 40 : mode === 'night' ? 16 : mode === 'day' ? 38 : 46;
    sunGlow.scale.setScalar(glowScale);
    lastGlowDir.copy(glowDir).normalize();
    applyBloom(preset);
    const cam = sun.shadow.camera;
    cam.near = 1;
    cam.far = shadowFar;
    cam.left = -shadowHalf;
    cam.right = shadowHalf;
    cam.top = shadowHalf;
    cam.bottom = -shadowHalf;
    cam.updateProjectionMatrix();
  };
  applyLighting(lighting, true);
  if (import.meta.env.R6_SCANS) {
    const hdr = await loadHdrTexture('assets/polyhaven/hdri/venice_sunset_2k.hdr');
    hdrTarget = pmrem.fromEquirectangular(hdr);
    hdr.dispose();
    if (lighting === 'sunset') scene.environment = hdrTarget.texture;
  }

  const backendLabel = resolveBackendLabel(renderer);

  const context: RenderContext = {
    renderer,
    scene,
    camera,
    pipeline,
    get lighting() {
      return lighting;
    },
    get weather() {
      return weather;
    },
    backendLabel,
    isTouch,
    get gpuMs() {
      return gpuMs;
    },
    get gpuTimingSupported() {
      return gpuTimingSupported;
    },
    get lastFrameCalls() {
      return lastFrameCalls;
    },
    setLighting(mode: LightingMode) {
      applyLighting(mode);
    },
    setWeather(mode: WeatherMode) {
      if (mode === weather) return;
      weather = mode;
      applyLighting(lighting, true);
    },
    setBloomBoost(multiplier: number) {
      bloomBoost = Math.max(0.25, Math.min(4, multiplier));
      const preset = effectivePreset(lighting, weather);
      applyBloom(preset);
    },
    setQuality(preset: QualityPreset) {
      qualityCap = preset === 'high' ? (isTouch ? 1.5 : 2) : preset === 'medium' ? 1.25 : 1;
      applyPixelRatio();
    },
    setResolutionScale(scale: ResolutionScale) {
      resolutionScale = scale;
      applyPixelRatio();
    },
    setShadowFocus(x: number, z: number) {
      focusX = x;
      focusZ = z;
      sun.position.copy(sunDirection).multiplyScalar(70).add(new THREE.Vector3(focusX, 0, focusZ));
      sun.target.position.set(focusX, 0, focusZ);
      sun.target.updateMatrixWorld();
    },
    setShadowExtent(halfSize: number, far: number) {
      shadowHalf = halfSize;
      shadowFar = far;
      const cam = sun.shadow.camera;
      cam.near = 1;
      cam.far = shadowFar;
      cam.left = -shadowHalf;
      cam.right = shadowHalf;
      cam.top = shadowHalf;
      cam.bottom = -shadowHalf;
      cam.updateProjectionMatrix();
    },
    setExposure(value: number) {
      renderer.toneMappingExposure = value;
    },
    resize(w: number, h: number) {
      const rw = Math.max(1, Math.floor(w));
      const rh = Math.max(1, Math.floor(h));
      renderer.setSize(rw, rh, false);
      camera.aspect = rw / rh;
      camera.updateProjectionMatrix();
    },
    render() {
      // Sky dome, SkyMesh and sun glow stay centred on the camera so their
      // finite geometry stays inside the far plane and shows no parallax.
      sky.position.copy(camera.position);
      skyDome.position.copy(camera.position);
      // SUN_GLOW_DISTANCE keeps the glow sprite in front of both sky shells
      // while still letting nearer buildings occlude it.
      sunGlow.position.copy(camera.position).addScaledVector(lastGlowDir, SUN_GLOW_DISTANCE);
      let measured = false;
      if (gpuTimer && !gpuPending) {
        try {
          gpuTimer.begin();
          measured = true;
        } catch {
          measured = false;
        }
      }
      pipeline.render();
      const infoRender = renderer.info.render as { drawCalls?: number; calls?: number };
      lastFrameCalls = typeof infoRender.drawCalls === 'number' ? infoRender.drawCalls : (infoRender.calls ?? 0);
      if (gpuTimer && measured) {
        try {
          const pending = gpuTimer.end();
          gpuPending = true;
          Promise.resolve(pending)
            .then((result) => {
              if (result && typeof result.delta === 'number' && Number.isFinite(result.delta)) {
                gpuMs = result.delta;
              }
              gpuPending = false;
            })
            .catch(() => {
              gpuPending = false;
            });
        } catch {
          gpuPending = false;
        }
      }
    },
    async compileAsync(
      object: THREE.Object3D,
      camera: THREE.Camera,
      targetScene: THREE.Scene | null,
      onProgress?: (event: ProgressEvent) => void,
    ) {
      try {
        await renderer.compileAsync(object, camera, targetScene, onProgress ?? null);
      } catch (err) {
        console.warn('[RendererSetup] compileAsync prewarm step failed', err);
      }
    },
    async loadHdrEnvironment(url: string) {
      if (hdrTarget) hdrTarget.dispose();
      const texture = await loadHdrTexture(url);
      hdrTarget = pmrem.fromEquirectangular(texture);
      scene.environment = hdrTarget.texture;
      texture.dispose();
    },
    dispose() {
      if (envTarget) envTarget.dispose();
      if (hdrTarget) hdrTarget.dispose();
      pmrem.dispose();
      pmrem = new THREE.PMREMGenerator(renderer);
      pipeline.dispose();
      sky.dispose();
      envSky.dispose();
      skyDome.geometry.dispose();
      skyDomeMat.dispose();
      for (const tex of Object.values(skyGradientTextures)) tex.dispose();
      sunGlowTex.dispose();
      sunGlowMat.dispose();
      void renderer.dispose();
    },
  };
  return context;
}
