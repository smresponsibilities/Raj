import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { weatherModifiers, type WeatherMode } from '../world/WeatherRules';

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
  fogDensity: number;
  envIntensity: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
}

const PRESETS: Record<LightingMode, SkyPreset> = {
  sunset: {
    elevation: 11, azimuth: 38, rayleigh: 2.4, mieCoefficient: 0.018, mieDirectionalG: 0.86,
    cloudCoverage: 0.42, cloudDensity: 0.36, sunDisc: 1,
    sunColor: 0xffb066, sunIntensity: 3.4, hemiSky: 0x93b4ff, hemiGround: 0x4b2a1a, hemiIntensity: 0.55,
    exposure: 1.04, fogColor: 0xd88752, fogDensity: 0.0068, envIntensity: 0.85,
    bloomStrength: 0.42, bloomRadius: 0.56, bloomThreshold: 0.82,
  },
  day: {
    elevation: 54, azimuth: 42, rayleigh: 1.25, mieCoefficient: 0.004, mieDirectionalG: 0.8,
    cloudCoverage: 0.28, cloudDensity: 0.3, sunDisc: 1,
    sunColor: 0xfff1d6, sunIntensity: 3.7, hemiSky: 0xa8caff, hemiGround: 0x54422e, hemiIntensity: 0.5,
    exposure: 1.0, fogColor: 0xb7d2ee, fogDensity: 0.0042, envIntensity: 0.78,
    bloomStrength: 0.26, bloomRadius: 0.42, bloomThreshold: 0.9,
  },
  night: {
    elevation: -6, azimuth: 310, rayleigh: 0.55, mieCoefficient: 0.002, mieDirectionalG: 0.72,
    cloudCoverage: 0.16, cloudDensity: 0.22, sunDisc: 0,
    sunColor: 0x9db7ff, sunIntensity: 1.15, hemiSky: 0x253560, hemiGround: 0x0a0d18, hemiIntensity: 0.62,
    exposure: 1.12, fogColor: 0x0b1326, fogDensity: 0.0085, envIntensity: 0.55,
    bloomStrength: 0.55, bloomRadius: 0.6, bloomThreshold: 0.78,
  },
};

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
  if (detectAutomation()) return 1;
  return Math.min(raw, isTouch ? 1.5 : 2);
}

function applySkyPreset(sky: SkyMesh, preset: SkyPreset, disableClouds: boolean): void {
  const phi = THREE.MathUtils.degToRad(90 - preset.elevation);
  const theta = THREE.MathUtils.degToRad(preset.azimuth);
  const dir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
  sky.sunPosition.value.copy(dir);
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
    antialias: true,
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
  renderer.shadowMap.enabled = true;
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
  const gpuTimingSupported = (renderer.backend as { hasTimestamp?: boolean }).hasTimestamp === true;

  const width = Math.max(1, canvas.clientWidth || window.innerWidth);
  const height = Math.max(1, canvas.clientHeight || window.innerHeight);
  renderer.setSize(width, height, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(options.fov ?? 58, width / height, 0.1, 260);
  camera.position.set(0, 3, 7);

  const sky = new SkyMesh();
  sky.scale.setScalar(10000);
  sky.frustumCulled = false;
  scene.add(sky);

  const envSky = new SkyMesh();
  envSky.scale.setScalar(1000);
  envSky.frustumCulled = false;

  const sun = new THREE.DirectionalLight(0xffb066, 3.4);
  sun.castShadow = true;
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
        fogDensity: Math.max(0.004, base.fogDensity * mods.fogDensityMul),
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
      fogDensity: Math.max(0.005, base.fogDensity * mods.fogDensityMul),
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
    scene.environment = envTarget.texture;
    scene.environmentIntensity = preset.envIntensity;

    const phi = THREE.MathUtils.degToRad(90 - preset.elevation);
    const theta = THREE.MathUtils.degToRad(preset.azimuth);
    sunDirection.setFromSphericalCoords(1, phi, theta);
    if (mode === 'night' && weather !== 'eclipse') {
      // Moon key light from above so silhouettes read at night.
      sunDirection.set(0.35, 0.78, 0.52).normalize();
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
    scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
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
      void renderer.dispose();
    },
  };
  return context;
}
