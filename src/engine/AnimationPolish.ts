import * as THREE from 'three/webgpu';
import { clamp } from './MathUtil';

/**
 * Runtime animation polish layer.
 *
 * Every baked clip in the roster is a short procedural pose set shared across
 * forms, and the combat clips only key the limbs they need. This layer keeps
 * appendages alive through every clip (cloth, tails, feather fans, cobra hoods,
 * wings, shoulder serpents, secondary beast arms, spider legs and the lower
 * serpent spine) and pushes them around with speed, jumps and one-shot strikes
 * so follow-through reads in real time instead of freezing at the rest pose.
 *
 * It also exports the small motion helpers (damped spring, squash & stretch)
 * the player controller uses for weight on jumps and landings.
 */

export type SecondaryKind =
  | 'cape'
  | 'tail'
  | 'fan'
  | 'hood'
  | 'wing'
  | 'serpent'
  | 'arm2'
  | 'spiderLeg'
  | 'spiderBody'
  | 'nagaSpine';

export interface SecondaryBoneSpec {
  kind: SecondaryKind;
  chain: string;
  index: number;
  side: number;
}

export interface SecondaryAngles {
  x: number;
  y: number;
  z: number;
}

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SquashScale {
  y: number;
  xz: number;
}

const DEG = Math.PI / 180;
/** Every additive secondary rotation is clamped to this many degrees. */
export const SECONDARY_MAX_DEGREES = 7;

function sideOf(suffix: string): number {
  return suffix === 'L' ? 1 : suffix === 'R' ? -1 : 0;
}

/**
 * GLTFLoader sanitizes node names (dots are stripped), so patterns accept both
 * the authored "Cape1.L" spelling and the runtime "Cape1L" form.
 */
export function classifySecondaryBone(rawName: string): SecondaryBoneSpec | null {
  const name = (rawName ?? '').trim();
  if (!name) return null;
  let m = /^Cape(\d)\.?([LCR])$/.exec(name);
  if (m) return { kind: 'cape', chain: 'cape:' + m[2], index: Number(m[1]), side: sideOf(m[2]) };
  m = /^Tail(\d)$/.exec(name);
  if (m) return { kind: 'tail', chain: 'tail', index: Number(m[1]), side: 0 };
  m = /^Fan_?(\d\d)$/.exec(name);
  if (m) return { kind: 'fan', chain: 'fan', index: Number(m[1]), side: 0 };
  m = /^Hood\.?([LR])$/.exec(name);
  if (m) return { kind: 'hood', chain: 'hood', index: 0, side: sideOf(m[1]) };
  m = /^Wing(\d)\.?([LR])$/.exec(name);
  if (m) return { kind: 'wing', chain: 'wing:' + m[2], index: Number(m[1]), side: sideOf(m[2]) };
  m = /^Serpent([AB])(\d)$/.exec(name);
  if (m) return { kind: 'serpent', chain: 'serpent:' + m[1], index: Number(m[2]), side: m[1] === 'A' ? -1 : 1 };
  m = /^Arm2_(Upper|Fore|Hand)\.?([LR])$/.exec(name);
  if (m) {
    const part = m[1] === 'Upper' ? 0 : m[1] === 'Fore' ? 1 : 2;
    return { kind: 'arm2', chain: 'arm2:' + m[2], index: part, side: sideOf(m[2]) };
  }
  m = /^Leg([1-4])_(Upper|Mid|Lower)\.?([LR])$/.exec(name);
  if (m) {
    const part = m[2] === 'Upper' ? 0 : m[2] === 'Mid' ? 1 : 2;
    return { kind: 'spiderLeg', chain: 'leg:' + m[1] + m[3], index: part, side: sideOf(m[3]) };
  }
  m = /^Abdomen([123])$/.exec(name);
  if (m) return { kind: 'spiderBody', chain: 'abdomen', index: Number(m[1]), side: 0 };
  if (name === 'Spinneret' || /^Mandible\.?[LR]$/.test(name)) {
    return { kind: 'spiderBody', chain: 'spider', index: 1, side: 0 };
  }
  m = /^NagaSpine(\d\d)$/.exec(name);
  if (m && Number(m[1]) <= 11) {
    return { kind: 'nagaSpine', chain: 'naga', index: Number(m[1]), side: 0 };
  }
  return null;
}

const CLIP_ENERGY: Readonly<Record<string, number>> = {
  Idle: 0.16,
  Run: 0.9,
  Jump: 0.55,
  Attack1: 0.9,
  Attack2: 0.9,
  Special: 0.85,
  Ultimate: 1,
  Transform: 1,
  HitReact: 0.75,
  Defeat: 0.3,
  Guard: 0.3,
  Parry: 1,
  Counter: 1,
  Land: 0.85,
  Dash: 1,
  Fly: 0.7,
  DiveBomb: 1,
  Crawl: 0.45,
  WebShot: 0.85,
  Slither: 0.75,
  CoilCrush: 0.9,
  HypnoDance: 0.65,
};

/** How strongly a clip should drive secondary motion (0 calm .. 1 full snap). */
export function secondaryEnergyForClip(name: string): number {
  if (!name) return 0;
  const known = CLIP_ENERGY[name];
  if (known !== undefined) return clamp(known, 0, 1);
  if (/Attack|Special|Ultimate|Transform|Dash|Parry|Counter|Dive/i.test(name)) return 0.9;
  if (/Run|Jump|Fly/i.test(name)) return 0.75;
  return 0.4;
}

/** Semi-implicit damped spring in place; returns the same state object. */
export function stepSpring(state: SpringState, target: number, dt: number, stiffness = 220, damping = 22): SpringState {
  const h = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  if (h <= 0) return state;
  const force = (target - state.value) * stiffness - state.velocity * damping;
  state.velocity += force * h;
  state.value += state.velocity * h;
  if (!Number.isFinite(state.value) || !Number.isFinite(state.velocity)) {
    state.value = target;
    state.velocity = 0;
  } else if (Math.abs(state.value - target) < 1e-4 && Math.abs(state.velocity) < 1e-4) {
    state.value = target;
    state.velocity = 0;
  }
  return state;
}

/** Exponential decay for one-shot impulses (stretch, secondary snap). */
export function decayImpulse(value: number, dt: number, rate = 7): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const next = value * Math.exp(-rate * Math.max(0, Number.isFinite(dt) ? dt : 0));
  return next < 1e-3 ? 0 : next;
}

/** Volume-preserving squash & stretch from a vertical scale factor. */
export function squashFromHeightScale(y: number): SquashScale {
  const clampedY = clamp(Number.isFinite(y) ? y : 1, 0.5, 1.5);
  return { y: clampedY, xz: 1 / Math.sqrt(clampedY) };
}

/** Vertical stretch while moving fast through the air (takeoff and fall). */
export function airStretch(verticalSpeed: number): number {
  const t = clamp(Math.abs(verticalSpeed) / 22, 0, 1);
  return 1 + 0.055 * t * t;
}

/**
 * Bind-space Euler degrees for one secondary bone. `energy` is the clip drive,
 * `speed` the normalised horizontal run ratio, `vertical` the normalised fall /
 * rise speed and `kick` a decaying one-shot impulse set on attack starts.
 */
export function secondaryRotation(
  spec: SecondaryBoneSpec,
  time: number,
  energy: number,
  speed: number,
  vertical: number,
  kick: number,
  out: SecondaryAngles,
): SecondaryAngles {
  const t = Number.isFinite(time) ? time : 0;
  const drive = clamp((Number.isFinite(energy) ? energy : 0) + (Number.isFinite(kick) ? kick : 0) * 0.65, 0, 1.6);
  const sp = clamp(Number.isFinite(speed) ? speed : 0, 0, 1.8);
  const vt = clamp(Number.isFinite(vertical) ? vertical : 0, -1.5, 1.5);
  let x = 0;
  let y = 0;
  let z = 0;
  switch (spec.kind) {
    case 'cape': {
      const lag = 0.55 * spec.index + spec.side * 0.35;
      const flutter = Math.sin(t * 2.1 + lag) * (0.8 + 1.6 * clamp(kick, 0, 1));
      x = -(1.2 + 4.2 * sp + 2.4 * drive) - flutter;
      z = Math.sin(t * 1.55 + lag) * (1.0 + 2.0 * drive) + spec.side * sp * 1.2;
      y = Math.sin(t * 1.05 + lag + spec.side) * (0.8 + 1.2 * drive);
      break;
    }
    case 'tail': {
      const lag = spec.index * 0.48;
      z = Math.sin(t * 2.4 - lag) * (2.0 + 3.4 * drive + 2.2 * sp);
      x = Math.sin(t * 1.7 - lag + 0.6) * (1.0 + 1.8 * drive) - sp * 1.8 - vt * 1.2;
      break;
    }
    case 'fan': {
      const a = (spec.index - 5) / 4;
      x = Math.sin(t * 2.6 + spec.index * 0.42) * (0.9 + 1.8 * drive);
      y = a * Math.sin(t * 1.9 + spec.index * 0.3) * (0.6 + 1.4 * drive);
      break;
    }
    case 'hood': {
      const pulse = Math.sin(t * 2.2) * (0.6 + 1.2 * drive);
      x = -pulse * 0.8;
      y = spec.side * pulse;
      z = -spec.side * pulse * 0.4;
      break;
    }
    case 'wing': {
      const lag = (spec.index - 1) * 0.55;
      const flutter = Math.sin(t * (4.5 + sp * 5.5) + lag) * (0.5 + 1.9 * drive + 2.0 * sp);
      x = spec.index === 1 ? -sp * 2.0 : 0;
      y = spec.side * flutter;
      break;
    }
    case 'serpent': {
      const lag = spec.index * 0.42 + (spec.side < 0 ? 0 : 1.1);
      x = Math.sin(t * 1.7 - lag) * (0.8 + 1.5 * drive);
      y = Math.sin(t * 1.4 - lag * 0.8) * (1.0 + 1.8 * drive);
      z = Math.sin(t * 2.2 - lag * 1.2) * (1.6 + 2.8 * drive);
      break;
    }
    case 'arm2': {
      const lag = spec.index * 0.6 + spec.side;
      x = Math.sin(t * 1.6 - lag) * (0.8 + 1.5 * drive);
      y = spec.side * Math.sin(t * 1.3 - lag) * (0.6 + 1.1 * drive);
      z = spec.side * Math.sin(t * 1.9 - lag * 0.7) * (0.9 + 1.6 * drive);
      break;
    }
    case 'spiderLeg': {
      // Alternating tripod gait: lift on the upper joint, drag on the lower ones.
      const pair = (spec.index + (spec.side > 0 ? 0 : 1)) % 2;
      const phase = t * (3.2 + sp * 7.5) + pair * Math.PI + spec.index * 0.4;
      const lift = Math.max(0, Math.sin(phase)) * (0.4 + 1.2 * drive + 1.4 * sp);
      const factor = spec.index === 0 ? 1 : spec.index === 1 ? 0.4 : -0.5;
      y = -spec.side * lift * factor;
      z = Math.cos(phase) * (0.4 + 0.8 * drive) * spec.side;
      break;
    }
    case 'spiderBody': {
      x = Math.sin(t * 2.0 + spec.index * 0.5) * (0.6 + 1.2 * drive);
      z = Math.sin(t * 1.6 + spec.index * 0.7) * (0.7 + 1.4 * drive);
      break;
    }
    case 'nagaSpine': {
      const lag = spec.index * 0.58;
      z = Math.sin(t * 1.9 - lag) * (0.8 + 1.6 * drive + 1.2 * sp);
      x = Math.sin(t * 1.3 - lag * 0.7) * (0.5 + 1.0 * drive);
      break;
    }
  }
  out.x = clamp(x, -SECONDARY_MAX_DEGREES, SECONDARY_MAX_DEGREES);
  out.y = clamp(y, -SECONDARY_MAX_DEGREES, SECONDARY_MAX_DEGREES);
  out.z = clamp(z, -SECONDARY_MAX_DEGREES, SECONDARY_MAX_DEGREES);
  return out;
}

interface SecondaryEntry {
  spec: SecondaryBoneSpec;
  bone: THREE.Object3D;
  basis: THREE.Quaternion;
  basisInverse: THREE.Quaternion;
  base: THREE.Quaternion;
}

const _basis = new THREE.Quaternion();
const _worldEuler = new THREE.Euler();
const _deltaWorld = new THREE.Quaternion();
const _deltaLocal = new THREE.Quaternion();
const _angles: SecondaryAngles = { x: 0, y: 0, z: 0 };

/**
 * Applies additive secondary motion on top of whatever pose the AnimationMixer
 * wrote. `restore()` must run before `mixer.update`, `capture()` right after it
 * and `apply()` last: that way bones the current clip does not key are driven
 * from their clean base instead of compounding last frame's delta.
 */
export class SecondaryMotionLayer {
  private readonly entries: SecondaryEntry[] = [];

  constructor(root: THREE.Object3D | null | undefined) {
    if (!root) return;
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      const spec = classifySecondaryBone(obj.name);
      if (!spec) return;
      obj.getWorldQuaternion(_basis);
      this.entries.push({
        spec,
        bone: obj,
        basis: _basis.clone(),
        basisInverse: _basis.clone().invert(),
        base: obj.quaternion.clone(),
      });
    });
  }

  get boneCount(): number {
    return this.entries.length;
  }

  get kinds(): SecondaryKind[] {
    const seen = new Set<SecondaryKind>();
    for (const entry of this.entries) seen.add(entry.spec.kind);
    return [...seen];
  }

  /** Undo the last additive pass so the mixer reads a clean pose. */
  restore(): void {
    for (const entry of this.entries) entry.bone.quaternion.copy(entry.base);
  }

  /** Remember the mixer output as this frame's base pose. */
  capture(): void {
    for (const entry of this.entries) entry.base.copy(entry.bone.quaternion);
  }

  /** Write the additive secondary pose for this frame. */
  apply(time: number, energy: number, speed = 0, vertical = 0, kick = 0): void {
    if (!this.entries.length) return;
    for (const entry of this.entries) {
      secondaryRotation(entry.spec, time, energy, speed, vertical, kick, _angles);
      if (_angles.x === 0 && _angles.y === 0 && _angles.z === 0) {
        entry.bone.quaternion.copy(entry.base);
        continue;
      }
      _worldEuler.set(_angles.x * DEG, _angles.y * DEG, _angles.z * DEG, 'YXZ');
      _deltaWorld.setFromEuler(_worldEuler);
      _deltaLocal.copy(entry.basisInverse).multiply(_deltaWorld).multiply(entry.basis);
      entry.bone.quaternion.copy(entry.base).multiply(_deltaLocal);
    }
  }
}
