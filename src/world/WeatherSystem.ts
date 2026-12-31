import * as THREE from 'three/webgpu';
import type { RenderContext } from '../engine/RendererSetup';
import {
  isWeatherMode,
  lightningFlashCurve,
  weatherModifiers,
  wetSurfaceResponse,
  type WeatherMode,
} from './WeatherRules';

export interface WeatherCallbacks {
  onLightning?: (intensity: number) => void;
  onWeatherChange?: (mode: WeatherMode) => void;
}

export interface WetMaterialBinding {
  material: THREE.MeshStandardMaterial;
  baseRoughness: number;
  baseMetalness: number;
}

const MAX_RAIN = 260;
const RAIN_AREA = 46;
const RAIN_HEIGHT = 22;

const _dummy = new THREE.Object3D();

/**
 * Dynamic weather system: Clear, Monsoon Rain (instanced rain streaks + wet
 * specular boost) and Demon Eclipse (crimson sky + lightning flashes).
 */
export class WeatherSystem {
  mode: WeatherMode = 'clear';
  private readonly ctx: RenderContext;
  private readonly callbacks: WeatherCallbacks;
  private readonly group = new THREE.Group();
  private readonly rain: THREE.InstancedMesh;
  private readonly rainPos: Float32Array;
  private readonly rainSpeed: Float32Array;
  private readonly lightning: THREE.DirectionalLight;
  private readonly wetBindings: WetMaterialBinding[] = [];
  private flashTime = -1;
  private flashDuration = 0.28;
  private flashStrength = 0;
  private lightningTimer = 4;
  private rainVisible = 0;
  private owned: { dispose(): void }[] = [];
  private elapsed = 0;

  constructor(scene: THREE.Object3D, ctx: RenderContext, callbacks: WeatherCallbacks = {}) {
    this.ctx = ctx;
    this.callbacks = callbacks;
    this.group.name = 'weather_system';
    scene.add(this.group);

    const geo = new THREE.BoxGeometry(0.028, 0.92, 0.028);
    this.owned.push(geo);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xa9dcff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.owned.push(mat);
    this.rain = new THREE.InstancedMesh(geo, mat, MAX_RAIN);
    this.rain.name = 'monsoon_rain';
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rainPos = new Float32Array(MAX_RAIN * 3);
    this.rainSpeed = new Float32Array(MAX_RAIN);
    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainPos[i * 3] = (Math.random() - 0.5) * RAIN_AREA;
      this.rainPos[i * 3 + 1] = Math.random() * RAIN_HEIGHT;
      this.rainPos[i * 3 + 2] = (Math.random() - 0.5) * RAIN_AREA;
      this.rainSpeed[i] = 26 + Math.random() * 14;
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.rain.setMatrixAt(i, _dummy.matrix);
    }
    this.rain.instanceMatrix.needsUpdate = true;
    this.rain.count = 0;
    this.group.add(this.rain);

    this.lightning = new THREE.DirectionalLight(0xd9e6ff, 0);
    this.lightning.position.set(-18, 36, -14);
    this.group.add(this.lightning);
    this.group.add(this.lightning.target);
    this.lightning.target.position.set(0, 0, 0);
  }

  bindWetMaterial(material: THREE.MeshStandardMaterial): void {
    this.wetBindings.push({
      material,
      baseRoughness: material.roughness,
      baseMetalness: material.metalness,
    });
  }

  setWeather(mode: WeatherMode | string, silent = false): WeatherMode {
    const next = isWeatherMode(mode) ? mode : 'clear';
    if (next === this.mode) return this.mode;
    this.mode = next;
    this.ctx.setWeather(next);
    this.applyWetness();
    this.rainVisible = 0;
    this.rain.visible = next === 'monsoon';
    if (next !== 'clear') this.lightningTimer = next === 'eclipse' ? 1.1 : 3.5;
    if (next === 'clear') {
      this.flashTime = -1;
      this.lightning.intensity = 0;
    }
    if (!silent) this.callbacks.onWeatherChange?.(next);
    return this.mode;
  }

  private applyWetness(): void {
    const mods = weatherModifiers(this.mode);
    for (const binding of this.wetBindings) {
      const response = wetSurfaceResponse(binding.baseRoughness, binding.baseMetalness, mods.wetness);
      binding.material.roughness = response.roughness;
      binding.material.metalness = response.metalness;
      binding.material.needsUpdate = true;
    }
  }

  /** Fires one lightning flash immediately (used by Zohak's eclipse phase). */
  pulseLightning(strength = 1): void {
    this.flashTime = 0;
    this.flashStrength = Math.max(0.4, Math.min(1.6, strength));
    this.flashDuration = 0.3;
    this.lightning.intensity = 12 * this.flashStrength;
    this.callbacks.onLightning?.(this.flashStrength);
  }

  update(dtReal: number, cameraFocus: THREE.Vector3): void {
    this.elapsed += dtReal;
    const mods = weatherModifiers(this.mode);
    if (this.mode === 'monsoon') {
      this.updateRain(dtReal, cameraFocus);
    }
    if (mods.lightningInterval > 0) {
      this.lightningTimer -= dtReal;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = mods.lightningInterval * (0.65 + Math.random() * 0.7);
        this.pulseLightning(this.mode === 'eclipse' ? 1.1 : 0.7);
      }
    }
    if (this.flashTime >= 0) {
      this.flashTime += dtReal;
      const curve = lightningFlashCurve(this.flashTime, this.flashDuration);
      const modsNow = weatherModifiers(this.mode);
      this.lightning.intensity = 12 * this.flashStrength * curve;
      this.lightning.position.set(cameraFocus.x - 18, 36, cameraFocus.z - 14);
      this.lightning.target.position.set(cameraFocus.x, 1, cameraFocus.z);
      this.lightning.target.updateMatrixWorld();
      this.ctx.setBloomBoost(1 + curve * 0.9 * modsNow.bloomBoost);
      if (curve <= 0.001) {
        this.flashTime = -1;
        this.lightning.intensity = 0;
        this.ctx.setBloomBoost(1);
      }
    }
  }

  private updateRain(dtReal: number, focus: THREE.Vector3): void {
    const count = Math.min(MAX_RAIN, weatherModifiers('monsoon').rainCount);
    this.rain.visible = true;
    this.rain.count = count;
    this.rainVisible = count;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      this.rainPos[o + 1] -= this.rainSpeed[i] * dtReal;
      this.rainPos[o] -= dtReal * 7.5;
      if (this.rainPos[o + 1] < 0) {
        this.rainPos[o + 1] = RAIN_HEIGHT;
        this.rainPos[o] = (Math.random() - 0.5) * RAIN_AREA;
        this.rainPos[o + 2] = (Math.random() - 0.5) * RAIN_AREA;
      }
      if (this.rainPos[o] < -RAIN_AREA * 0.5) this.rainPos[o] += RAIN_AREA;
      const wx = focus.x + this.rainPos[o];
      const wz = focus.z + this.rainPos[o + 2];
      _dummy.position.set(wx, this.rainPos[o + 1], wz);
      _dummy.rotation.set(0, 0.18, 0.14);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.rain.setMatrixAt(i, _dummy.matrix);
    }
    this.rain.instanceMatrix.needsUpdate = true;
  }

  getState(): {
    mode: WeatherMode;
    rainActive: number;
    flashing: boolean;
    wetness: number;
    lightningTimer: number;
  } {
    return {
      mode: this.mode,
      rainActive: this.rainVisible,
      flashing: this.flashTime >= 0,
      wetness: weatherModifiers(this.mode).wetness,
      lightningTimer: Number(this.lightningTimer.toFixed(2)),
    };
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const res of this.owned) res.dispose();
    this.owned.length = 0;
  }
}
