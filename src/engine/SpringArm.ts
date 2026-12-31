import * as THREE from 'three/webgpu';
import type { InputController } from './InputController';
import { clamp, damp, FIXED_STEP, smoothstep } from './MathUtil';

export interface CameraTweenSpec {
  distance: number;
  height: number;
  fov: number;
}

const _target = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _look = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _offset = new THREE.Vector3();

/**
 * Collision-aware third-person SpringArm camera. Camera obstacles come from
 * the city builder's box list, swept with THREE.Ray — no physics queries in the
 * render loop and zero per-frame allocations.
 */
export class SpringArm {
  yaw = 0;
  pitch = 0.24;
  baseDistance = 5.8;
  baseHeight = 2.1;
  distance = 5.8;
  targetDistance = 5.8;
  targetHeight = 2.1;
  currentHeight = 2.1;
  baseFov = 58;
  targetFov = 58;
  currentFov = 58;
  sensitivity = 0.0042;
  minPitch = -0.32;
  maxPitch = 1.12;
  readonly camera: THREE.PerspectiveCamera;
  readonly lookTarget = new THREE.Vector3();
  readonly currentPosition = new THREE.Vector3();
  private obstacles: THREE.Box3[] = [];
  private ready = false;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.baseFov = camera.fov;
    this.targetFov = camera.fov;
    this.currentFov = camera.fov;
  }

  setObstacles(boxes: THREE.Box3[]): void {
    this.obstacles = boxes;
  }

  /** Snaps the camera to the next target instead of easing from the last one. */
  reset(): void {
    this.ready = false;
  }

  setSpec(spec: CameraTweenSpec, immediate = false): void {
    this.baseDistance = spec.distance;
    this.baseHeight = spec.height;
    this.baseFov = spec.fov;
    this.targetDistance = spec.distance;
    this.targetHeight = spec.height;
    this.targetFov = spec.fov;
    if (immediate) {
      this.distance = spec.distance;
      this.currentHeight = spec.height;
      this.currentFov = spec.fov;
      this.camera.fov = spec.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  tweenDistance(multiplier: number): void {
    this.targetDistance = this.baseDistance * multiplier;
  }

  addLook(dx: number, dy: number): void {
    this.yaw -= dx * this.sensitivity;
    this.pitch = clamp(this.pitch + dy * this.sensitivity, this.minPitch, this.maxPitch);
  }

  /** Camera-relative basis on XZ for player movement. */
  getBasis(forwardOut: THREE.Vector3, rightOut: THREE.Vector3): void {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    forwardOut.set(-s, 0, -c);
    rightOut.set(c, 0, -s);
  }

  update(dt: number, feetTarget: THREE.Vector3, input: InputController | null, allowLook = true): void {
    if (allowLook && input) {
      const look = input.consumeLook();
      if (look.x !== 0 || look.y !== 0) this.addLook(look.x, look.y);
    } else if (input) {
      input.consumeLook();
    }

    this.distance = damp(this.distance, this.targetDistance, 7.5, dt);
    this.currentHeight = damp(this.currentHeight, this.targetHeight, 7.5, dt);
    this.currentFov = damp(this.currentFov, this.targetFov, 6.5, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    _target.set(feetTarget.x, feetTarget.y + this.currentHeight, feetTarget.z);
    this.lookTarget.lerp(_target, this.ready ? 1 - Math.exp(-16 * dt) : 1);
    if (!this.ready) {
      this.lookTarget.copy(_target);
      this.ready = true;
    }

    const cosPitch = Math.cos(this.pitch);
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    _offset.set(sinYaw * cosPitch, Math.sin(this.pitch) + 0.22, cosYaw * cosPitch);
    _offset.normalize();
    _desired.copy(this.lookTarget).addScaledVector(_offset, this.distance);

    // Sweep from the look target toward the desired camera position.
    _dir.copy(_offset);
    let allowed = this.distance;
    for (const box of this.obstacles) {
      const hit = _rayBox(this.lookTarget, _dir, box, this.distance, _hit);
      if (hit) {
        const d = _hit.distanceTo(this.lookTarget);
        if (d < allowed) allowed = d;
      }
    }
    if (allowed < this.distance) {
      _desired.copy(this.lookTarget).addScaledVector(_dir, Math.max(1.0, allowed * 0.9));
    }
    if (_desired.y < 0.65) _desired.y = 0.65;

    this.currentPosition.copy(_desired);
  }

  /** Applies the computed pose to the camera. Directional shake is layered after this. */
  applyToCamera(shakeX = 0, shakeY = 0, shakeZ = 0): void {
    this.camera.position.set(
      this.currentPosition.x + shakeX,
      this.currentPosition.y + shakeY,
      this.currentPosition.z + shakeZ,
    );
    _look.copy(this.lookTarget);
    _look.y += 0.35;
    this.camera.lookAt(_look);
    this.camera.updateMatrixWorld();
  }

  cameraForward(out: THREE.Vector3): THREE.Vector3 {
    this.getBasis(_forward, _right);
    return out.copy(_forward);
  }

  /** Used by tests: deterministic step from a fixed target. */
  stepFixed(targetFeet: THREE.Vector3): void {
    this.update(FIXED_STEP, targetFeet, null, false);
  }
}

function _rayBox(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  box: THREE.Box3,
  maxDist: number,
  out: THREE.Vector3,
): THREE.Vector3 | null {
  // Slab intersection keeps this allocation-free and independent of THREE.Ray.
  let tmin = 0;
  let tmax = maxDist;
  for (let axis = 0; axis < 3; axis++) {
    const o = axis === 0 ? origin.x : axis === 1 ? origin.y : origin.z;
    const d = axis === 0 ? dir.x : axis === 1 ? dir.y : dir.z;
    const min = axis === 0 ? box.min.x : axis === 1 ? box.min.y : box.min.z;
    const max = axis === 0 ? box.max.x : axis === 1 ? box.max.y : box.max.z;
    if (Math.abs(d) < 1e-6) {
      if (o < min || o > max) return null;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmin <= 0 || tmin > maxDist) return null;
  out.copy(origin).addScaledVector(dir, tmin);
  return out;
}

export { smoothstep };
