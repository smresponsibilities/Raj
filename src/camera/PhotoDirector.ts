import * as THREE from 'three/webgpu';
import type { InputController } from '../engine/InputController';
import { clamp } from '../engine/MathUtil';

export type PhotoDirectorMode = 'off' | 'photo' | 'spectator';

const _offset = new THREE.Vector3();
const _look = new THREE.Vector3();

/**
 * Free-camera director shared by the Photo & 9:16 Shorts mode and the
 * AI-vs-AI Spectator cam. Orbit/dolly around a focus point with optional
 * 0.2x slow-motion / freeze-frame and vertical framing mask.
 */
export class PhotoDirector {
  mode: PhotoDirectorMode = 'off';
  frozen = false;
  slowmo = true;
  aspect916 = false;
  hudHidden = false;
  orbitYaw = 0.6;
  orbitPitch = 0.34;
  distance = 6.4;
  minDistance = 2.2;
  maxDistance = 16;
  lastSnapshotBytes = 0;
  snapshots = 0;
  private readonly focus = new THREE.Vector3();

  get active(): boolean {
    return this.mode !== 'off';
  }

  get isPhoto(): boolean {
    return this.mode === 'photo';
  }

  get isSpectator(): boolean {
    return this.mode === 'spectator';
  }

  enter(mode: 'photo' | 'spectator', focus: THREE.Vector3, initialYaw = 0.6): void {
    this.mode = mode;
    this.focus.copy(focus);
    this.orbitYaw = initialYaw;
    this.orbitPitch = 0.34;
    this.distance = mode === 'spectator' ? 11.5 : 6.4;
    this.frozen = false;
    this.slowmo = mode === 'photo';
    this.hudHidden = false;
    if (mode === 'spectator') this.aspect916 = false;
  }

  exit(): void {
    this.mode = 'off';
    this.frozen = false;
    this.slowmo = true;
  }

  setFocus(focus: THREE.Vector3): void {
    this.focus.copy(focus);
  }

  toggleFreeze(): boolean {
    this.frozen = !this.frozen;
    return this.frozen;
  }

  toggleSlowmo(): boolean {
    this.slowmo = !this.slowmo;
    return this.slowmo;
  }

  toggle916(): boolean {
    this.aspect916 = !this.aspect916;
    return this.aspect916;
  }

  toggleHud(): boolean {
    this.hudHidden = !this.hudHidden;
    return this.hudHidden;
  }

  addOrbit(dx: number, dy: number): void {
    this.orbitYaw -= dx * 0.0052;
    this.orbitPitch = clamp(this.orbitPitch + dy * 0.0042, -0.28, 1.25);
  }

  addDolly(delta: number): void {
    this.distance = clamp(this.distance + delta, this.minDistance, this.maxDistance);
  }

  resetCamera(): void {
    this.orbitYaw = 0.6;
    this.orbitPitch = 0.34;
    this.distance = this.mode === 'spectator' ? 11.5 : 6.4;
  }

  /** Time scale applied to the simulation while directing. */
  get timeScale(): number {
    if (this.mode === 'off') return 1;
    if (this.frozen) return 0;
    if (this.mode === 'photo' && this.slowmo) return 0.2;
    return 1;
  }

  update(dtReal: number, input: InputController | null, camera: THREE.PerspectiveCamera): void {
    if (this.mode === 'off') return;
    if (input) {
      const look = input.consumeLook();
      if (look.x !== 0 || look.y !== 0) this.addOrbit(look.x, look.y);
      const axis = input.getMoveAxis();
      if (Math.abs(axis.x) > 0.05) this.orbitYaw -= axis.x * dtReal * 1.6;
      if (Math.abs(axis.y) > 0.05) this.addDolly(-axis.y * dtReal * 6.5);
    }
    this.applyToCamera(camera);
  }

  applyToCamera(camera: THREE.PerspectiveCamera): void {
    const cp = Math.cos(this.orbitPitch);
    _offset.set(Math.sin(this.orbitYaw) * cp, Math.sin(this.orbitPitch) + 0.24, Math.cos(this.orbitYaw) * cp).normalize();
    camera.position.copy(this.focus).addScaledVector(_offset, this.distance);
    if (camera.position.y < 0.45) camera.position.y = 0.45;
    _look.copy(this.focus);
    _look.y += 1.05;
    camera.lookAt(_look);
  }

  noteSnapshot(bytes: number): void {
    this.lastSnapshotBytes = bytes;
    this.snapshots += 1;
  }

  getState(): {
    mode: PhotoDirectorMode;
    frozen: boolean;
    slowmo: boolean;
    aspect916: boolean;
    hudHidden: boolean;
    timeScale: number;
    distance: number;
    orbitYaw: number;
    orbitPitch: number;
    snapshots: number;
    lastSnapshotBytes: number;
  } {
    return {
      mode: this.mode,
      frozen: this.frozen,
      slowmo: this.slowmo,
      aspect916: this.aspect916,
      hudHidden: this.hudHidden,
      timeScale: this.timeScale,
      distance: Number(this.distance.toFixed(2)),
      orbitYaw: Number(this.orbitYaw.toFixed(2)),
      orbitPitch: Number(this.orbitPitch.toFixed(2)),
      snapshots: this.snapshots,
      lastSnapshotBytes: this.lastSnapshotBytes,
    };
  }
}
