import * as THREE from 'three/webgpu';
import { clamp } from './MathUtil';

/**
 * R14-2-T2: independent eye-bone look-at tracking and lightweight callout
 * viseme lip-sync.
 *
 * The Blender rig adds Eye.L / Eye.R and Jaw bones (tools/blender/lib/rig_lib.py).
 * At runtime the eye bones track a locked enemy or the photo-mode camera with a
 * clamped yaw/pitch (never rolling the head), while the jaw follows a syllable
 * envelope synced to transformation catchphrases and boss taunts.
 */

const _targetLocal = new THREE.Vector3();
const _euler = new THREE.Euler();
const _q = new THREE.Quaternion();

export interface FaceBoneSet {
  eyeL: THREE.Object3D | null;
  eyeR: THREE.Object3D | null;
  jaw: THREE.Object3D | null;
  head: THREE.Object3D | null;
}

/** Pure viseme envelope: 0 (closed) .. 1 (open) at `elapsed` in a line. */
export function visemeEnvelope(elapsed: number, duration: number, syllables: number): number {
  if (!Number.isFinite(elapsed) || !Number.isFinite(duration) || duration <= 0) return 0;
  if (elapsed < 0 || elapsed >= duration) return 0;
  const count = Math.max(1, Math.floor(syllables));
  const t = elapsed / duration;
  // Attack quickly at the start of each syllable, relax between syllables.
  const phase = (t * count) % 1;
  const syllable = Math.sin(Math.PI * clamp(phase / 0.62, 0, 1));
  const lineEnvelope = Math.sin(Math.PI * clamp(t, 0, 1));
  return clamp(syllable * (0.55 + 0.45 * lineEnvelope), 0, 1);
}

/** Rough syllable estimate from a callout / taunt string. */
export function estimateSyllables(text: string): number {
  const cleaned = (text ?? '').trim();
  if (!cleaned) return 1;
  const words = cleaned.split(/\s+/).length;
  const vowels = cleaned.toLowerCase().match(/[aeiouy]+/g)?.length ?? 0;
  return clamp(Math.round(Math.max(words * 1.5, vowels)), 2, 18);
}

export function findFaceBones(root: THREE.Object3D): FaceBoneSet {
  const byName = (names: string[]): THREE.Object3D | null => {
    for (const name of names) {
      const found = root.getObjectByName(name);
      if (found) return found;
    }
    return null;
  };
  const eyeL = byName(['Eye.L', 'EyeL', 'eye_l']);
  const eyeR = byName(['Eye.R', 'EyeR', 'eye_r']);
  const jaw = byName(['Jaw', 'jaw', 'JawBone']);
  const head = byName(['Head', 'head']);
  return { eyeL, eyeR, jaw, head };
}

export class FaceRig {
  private readonly eyes: THREE.Object3D[] = [];
  private readonly baseEyeQuats: THREE.Quaternion[] = [];
  private readonly baseJawQuat = new THREE.Quaternion();
  private readonly head: THREE.Object3D | null;
  private readonly jaw: THREE.Object3D | null;
  private lookWeight = 0;
  private speaking = false;
  private speakTime = 0;
  private speakDuration = 0;
  private speakSyllables = 1;
  private jawWeight = 0;

  constructor(root: THREE.Object3D) {
    const bones = findFaceBones(root);
    this.head = bones.head;
    this.jaw = bones.jaw;
    for (const eye of [bones.eyeL, bones.eyeR]) {
      if (eye) {
        this.eyes.push(eye);
        this.baseEyeQuats.push(eye.quaternion.clone());
      }
    }
    if (this.jaw) this.baseJawQuat.copy(this.jaw.quaternion);
  }

  get hasEyeRig(): boolean {
    return this.eyes.length > 0;
  }

  get hasJaw(): boolean {
    return this.jaw !== null;
  }

  get eyeBoneCount(): number {
    return this.eyes.length;
  }

  speak(text: string, duration = 0.95): void {
    if (!this.jaw) return;
    this.speaking = true;
    this.speakTime = 0;
    this.speakDuration = Math.max(0.25, duration);
    this.speakSyllables = estimateSyllables(text);
  }

  reset(): void {
    for (let i = 0; i < this.eyes.length; i++) this.eyes[i].quaternion.copy(this.baseEyeQuats[i]);
    if (this.jaw) this.jaw.quaternion.copy(this.baseJawQuat);
    this.lookWeight = 0;
    this.jawWeight = 0;
    this.speaking = false;
  }

  /**
   * @param dt simulation delta
   * @param target world-space look target (locked enemy or photo camera), or null
   * @param strength 0..1 blend (0 when no target)
   */
  update(dt: number, target: THREE.Vector3 | null, strength = 1): void {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const blend = 1 - Math.pow(0.0008, Math.min(0.1, step));
    const wantLook = target && this.eyes.length > 0 && strength > 0 ? 1 : 0;
    this.lookWeight += (wantLook - this.lookWeight) * blend;
    if (this.lookWeight < 0.002) this.lookWeight = 0;

    if (this.eyes.length > 0) {
      if (this.lookWeight > 0 && target) {
        const reference = this.head ?? this.eyes[0].parent ?? this.eyes[0];
        reference.updateWorldMatrix(true, false);
        _targetLocal.copy(target);
        reference.worldToLocal(_targetLocal);
        const horizontal = Math.hypot(_targetLocal.x, _targetLocal.z);
        const yaw = clamp(Math.atan2(_targetLocal.x, Math.max(0.001, Math.abs(_targetLocal.z))), -0.26, 0.26);
        const pitch = clamp(Math.atan2(-_targetLocal.y, Math.max(0.001, horizontal)), -0.16, 0.16) * 0.8;
        _euler.set(pitch, yaw, 0, 'YXZ');
        _q.setFromEuler(_euler);
        for (let i = 0; i < this.eyes.length; i++) {
          this.eyes[i].quaternion.copy(this.baseEyeQuats[i]).multiply(_q);
        }
      } else {
        for (let i = 0; i < this.eyes.length; i++) {
          this.eyes[i].quaternion.copy(this.baseEyeQuats[i]);
        }
      }
    }

    if (this.jaw) {
      let openness = 0;
      if (this.speaking) {
        this.speakTime += step;
        if (this.speakTime >= this.speakDuration) {
          this.speaking = false;
          openness = 0;
        } else {
          openness = visemeEnvelope(this.speakTime, this.speakDuration, this.speakSyllables);
        }
      }
      this.jawWeight += (openness - this.jawWeight) * blend;
      if (!this.speaking && this.jawWeight < 0.004) this.jawWeight = 0;
      _euler.set(-this.jawWeight * 0.34, 0, 0, 'YXZ');
      _q.setFromEuler(_euler);
      this.jaw.quaternion.copy(this.baseJawQuat).multiply(_q);
    }
  }
}
