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
  /** Elevation angle above horizontal in radians (0.24 rad = 13.75°, Galvan-style hero cam). */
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
  minPitch = -0.12;
  maxPitch = 0.5;
  readonly camera: THREE.PerspectiveCamera;
  readonly lookTarget = new THREE.Vector3();
  readonly currentPosition = new THREE.Vector3();
  private obstacles: THREE.Box3[] = [];
  private ready = false;
  private readonly framingPoint = new THREE.Vector3();
  private framingEnabled = false;
  private framingWeight = 0;
  private readonly framingScratch = new THREE.Vector3();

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

  /**
   * Smooth lock-on framing: biases the look point 30% toward the target's
   * chest and eases the camera back (+22% distance, +3° FOV) while keeping
   * the low 12–16° pitch. Pass null to release.
   */
  setLockFraming(target: { x: number; y: number; z: number } | null): void {
    if (target) {
      this.framingPoint.set(target.x, target.y, target.z);
      this.framingEnabled = true;
    } else {
      this.framingEnabled = false;
    }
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

    this.framingWeight = damp(this.framingWeight, this.framingEnabled ? 1 : 0, 5.5, dt);
    const frameDist = this.targetDistance * (1 + 0.22 * this.framingWeight);
    this.distance = damp(this.distance, frameDist, 7.5, dt);
    this.currentHeight = damp(this.currentHeight, this.targetHeight, 7.5, dt);
    this.currentFov = damp(this.currentFov, this.targetFov + 3 * this.framingWeight, 6.5, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Look slightly above the hero's head (85% of spec height) so Raj sits
    // lower-centre with the sky/spires filling the upper third of the frame.
    _target.set(feetTarget.x, feetTarget.y + this.currentHeight * 0.85, feetTarget.z);
    if (this.framingWeight > 0.001) {
      this.framingScratch.copy(this.framingPoint);
      _target.lerp(this.framingScratch, 0.3 * this.framingWeight);
    }
    this.lookTarget.lerp(_target, this.ready ? 1 - Math.exp(-16 * dt) : 1);
    if (!this.ready) {
      this.lookTarget.copy(_target);
      this.ready = true;
    }

    // True elevation angle: pitch is the camera's height above horizontal.
    const cosPitch = Math.cos(this.pitch);
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    _offset.set(sinYaw * cosPitch, Math.sin(this.pitch), cosYaw * cosPitch);
    _offset.normalize();
    _desired.copy(this.lookTarget).addScaledVector(_offset, this.distance);

    // Sweep from the look target toward the desired camera position.
    _dir.copy(_offset);
    let allowed = this.distance;
    for (const box of this.obstacles) {
      if (box.isEmpty()) continue;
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
    _look.y += 0.15;
    this.camera.lookAt(_look);
    this.camera.updateMatrixWorld();
  }

  /** Move on an arc. A chord between opposite views cuts through the hero. */
  frameTransformation(feet: THREE.Vector3, yaw: number, height: number, progress: number): void {
    const t = Math.sin(Math.PI * clamp(progress, 0, 1)) ** 2;
    if (t < 1e-6) return;
    const cam = this.camera;
    const dx = cam.position.x - feet.x, dz = cam.position.z - feet.z;
    const start = Math.atan2(dx, dz);
    const delta = yaw + 0.24 - start;
    const turn = clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -0.92, 0.92);
    const angle = start + turn * t;
    const radius = Math.hypot(dx, dz);
    const close = Math.min(radius, Math.max(2.65, height * 1.32));
    const distance = radius + (close - radius) * t;
    _desired.set(feet.x + Math.sin(angle) * distance,
      cam.position.y + (feet.y + height * 0.76 - cam.position.y) * t,
      feet.z + Math.cos(angle) * distance);
    _target.copy(feet);
    _target.y += height * 0.57;
    _look.copy(this.lookTarget);
    _look.y += 0.15;
    _look.lerp(_target, t);
    _dir.subVectors(_desired, _look);
    const length = _dir.length();
    _dir.normalize();
    // Keep the collision-tested gameplay view if the arc runs behind a wall.
    for (const box of this.obstacles) {
      if (!box.isEmpty() && _rayBox(_look, _dir, box, length, _hit)) return;
    }
    cam.position.copy(_desired);
    cam.lookAt(_look);
    cam.fov = this.currentFov - 5 * t;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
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

// A capsule beside a round column can overlap the corners of its camera box.
// Cut away the column only when its center lies along the camera boom.
export function blocksView(center: THREE.Vector3, radius: number, height: number,
  camera: THREE.Vector3, target: THREE.Vector3): boolean {
  const dx = camera.x - target.x;
  const dz = camera.z - target.z;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-6) return false;
  const t = Math.min(1, ((center.x - target.x) * dx + (center.z - target.z) * dz) / lengthSq);
  if (t <= 0 || target.y + (camera.y - target.y) * t > height) return false;
  const x = center.x - target.x - t * dx;
  const z = center.z - target.z - t * dz;
  return x * x + z * z < radius * radius;
}
