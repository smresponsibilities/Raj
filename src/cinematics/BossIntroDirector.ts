import * as THREE from 'three/webgpu';
import { clamp, easeInOutCubic } from '../engine/MathUtil';
import type { BossId } from '../assets/manifest';

export interface BossIntroHooks {
  onIntroStart(id: BossId, name: string, title: string, subtitle: string): void;
  onIntroEnd(): void;
  onIntroComplete(): void;
}

const INTRO_DURATION = 2.5;
const BLEND_DURATION = 0.6;

interface IntroCurveSet {
  cameraCurve: THREE.CatmullRomCurve3;
  lookCurve: THREE.CatmullRomCurve3;
  lookAt: THREE.Vector3;
}

const _gameplayPos = new THREE.Vector3();
const _gameplayQuat = new THREE.Quaternion();
const _camPos = new THREE.Vector3();
const _lookPoint = new THREE.Vector3();

/**
 * Skippable 2.5s boss intro director: spline fly-by camera, letterbox bars and
 * stylized title card (HUD), VFX flare + Web Audio roar, then a 0.6s blend back
 * to the gameplay SpringArm pose.
 */
export class BossIntroDirector {
  active = false;
  blending = false;
  elapsed = 0;
  duration = INTRO_DURATION;
  blendDuration = BLEND_DURATION;
  bossId: BossId | null = null;
  private blendElapsed = 0;
  private curve: IntroCurveSet | null = null;
  private readonly hooks: BossIntroHooks;
  private readonly blendStartPos = new THREE.Vector3();
  private readonly blendStartQuat = new THREE.Quaternion();
  private readonly lastPos = new THREE.Vector3();
  private readonly lastQuat = new THREE.Quaternion();
  private hasLastPose = false;
  private readonly endPos = new THREE.Vector3();
  private readonly endLook = new THREE.Vector3();

  constructor(hooks: BossIntroHooks) {
    this.hooks = hooks;
  }

  start(id: BossId, name: string, title: string, subtitle: string, bossPosition: THREE.Vector3, bossHeight: number): void {
    this.active = true;
    this.blending = false;
    this.elapsed = 0;
    this.blendElapsed = 0;
    this.bossId = id;
    this.hasLastPose = false;
    const focusY = bossPosition.y + bossHeight * 0.55;
    this.endLook.set(bossPosition.x, focusY, bossPosition.z);
    const points: THREE.Vector3[] = [
      new THREE.Vector3(bossPosition.x + 7.5, 1.2, bossPosition.z + 8.5),
      new THREE.Vector3(bossPosition.x + 6.2, 2.4, bossPosition.z + 2.6),
      new THREE.Vector3(bossPosition.x + 2.4, 1.7, bossPosition.z + 4.6),
      new THREE.Vector3(bossPosition.x - 2.2, 2.0, bossPosition.z + 5.0),
      new THREE.Vector3(bossPosition.x - 4.8, 2.7, bossPosition.z + 2.2),
    ];
    const lookPoints: THREE.Vector3[] = [
      new THREE.Vector3(bossPosition.x, focusY * 0.55, bossPosition.z),
      new THREE.Vector3(bossPosition.x, focusY * 0.75, bossPosition.z),
      new THREE.Vector3(bossPosition.x, focusY, bossPosition.z),
      new THREE.Vector3(bossPosition.x, focusY * 1.05, bossPosition.z),
      new THREE.Vector3(bossPosition.x, focusY, bossPosition.z),
    ];
    const cameraCurve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const lookCurve = new THREE.CatmullRomCurve3(lookPoints, false, 'centripetal');
    this.curve = { cameraCurve, lookCurve, lookAt: this.endLook };
    this.hooks.onIntroStart(id, name, title, subtitle);
  }

  skip(): void {
    if (!this.active || this.blending) return;
    this.elapsed = this.duration;
  }

  /**
   * Call after the SpringArm has written the gameplay pose to the camera: the
   * director captures that pose, then overrides the camera with the intro pose
   * (or blends from the last intro pose back to gameplay).
   */
  update(dtReal: number, camera: THREE.PerspectiveCamera): boolean {
    if (!this.active) return false;
    _gameplayPos.copy(camera.position);
    _gameplayQuat.copy(camera.quaternion);

    if (this.blending) {
      this.blendElapsed += dtReal;
      const t = clamp(this.blendElapsed / this.blendDuration, 0, 1);
      const e = easeInOutCubic(t);
      camera.position.lerpVectors(this.blendStartPos, _gameplayPos, e);
      camera.quaternion.slerpQuaternions(this.blendStartQuat, _gameplayQuat, e);
      if (t >= 1) {
        this.active = false;
        this.blending = false;
        this.bossId = null;
        this.hooks.onIntroComplete();
      }
      return true;
    }

    this.elapsed += dtReal;
    if (this.elapsed >= this.duration && !this.blending) {
      if (this.hasLastPose) {
        this.blendStartPos.copy(this.lastPos);
        this.blendStartQuat.copy(this.lastQuat);
      } else if (this.curve) {
        this.curve.cameraCurve.getPoint(1, _camPos);
        this.curve.lookCurve.getPoint(1, _lookPoint);
        _gameplayPos.copy(_camPos);
        const tmp = _gameplayQuat;
        camera.position.copy(_camPos);
        camera.lookAt(_lookPoint);
        tmp.copy(camera.quaternion);
        this.blendStartPos.copy(_camPos);
        this.blendStartQuat.copy(tmp);
      }
      this.blending = true;
      this.blendElapsed = 0;
      this.hooks.onIntroEnd();
      return true;
    }

    if (!this.curve) return false;
    const t = clamp(this.elapsed / this.duration, 0, 1);
    const eased = easeInOutCubic(t);
    this.curve.cameraCurve.getPoint(eased, _camPos);
    this.curve.lookCurve.getPoint(eased, _lookPoint);
    // Subtle orbit sway keeps the shot alive while staying deterministic.
    _lookPoint.y += Math.sin(this.elapsed * 2.4) * 0.08;
    camera.position.copy(_camPos);
    camera.lookAt(_lookPoint);
    this.lastPos.copy(camera.position);
    this.lastQuat.copy(camera.quaternion);
    this.hasLastPose = true;
    return true;
  }

  dispose(): void {
    this.active = false;
    this.blending = false;
    this.curve = null;
    this.bossId = null;
  }
}
