import * as THREE from 'three/webgpu';
import type { CharacterInstance } from './AssetLoader';
import { damp } from './MathUtil';
import { SecondaryMotionLayer, decayImpulse, secondaryEnergyForClip } from './AnimationPolish';
import { FaceRig } from './FaceRig';
import { steppedSnapStep } from '../combat/CombatFeel';

/**
 * One AnimationMixer + cached actions per character root with cross-fades.
 * Shared by the player controller, pooled demon scouts and bosses.
 *
 * A SecondaryMotionLayer runs after every mixer update so capes, tails, fans,
 * hoods, wings, serpents and extra limbs keep following through on every clip.
 */
export class AnimationRig {
  readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly polish: SecondaryMotionLayer;
  readonly face: FaceRig;
  private lookTarget: THREE.Vector3 | null = null;
  private current: THREE.AnimationAction | null = null;
  private currentName = '';
  private currentOneShot = false;
  private oneShotRemaining = 0;
  private polishTime = 0;
  private polishEnergy = 0;
  private polishKick = 0;
  private motionSpeed = 0;
  private motionVertical = 0;
  private snapRemaining = 0;
  private snapFps = 12;
  private snapAccum = 0;

  constructor(instance: CharacterInstance, initialTimeScale = 1) {
    this.mixer = instance.mixer;
    this.mixer.timeScale = initialTimeScale;
    this.polish = new SecondaryMotionLayer(instance.model);
    this.face = new FaceRig(instance.model);
    for (const clip of instance.animations) {
      this.clips.set(clip.name, clip);
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      action.clampWhenFinished = false;
      this.actions.set(clip.name, action);
    }
  }

  /** Number of secondary bones driven procedurally (capes, tails, fans, ...). */
  get secondaryBoneCount(): number {
    return this.polish.boneCount;
  }

  /** Feeds gameplay motion into the secondary layer (1 = run speed). */
  setMotion(horizontal: number, vertical: number): void {
    this.motionSpeed = Number.isFinite(horizontal) ? Math.min(1.8, Math.max(0, horizontal)) : 0;
    this.motionVertical = Number.isFinite(vertical) ? Math.min(1.5, Math.max(-1.5, vertical)) : 0;
  }

  /** R14-2-T2: world-space look target for independent eye-bone tracking. */
  setLookTarget(target: THREE.Vector3 | null): void {
    this.lookTarget = target ? target.clone() : null;
  }

  /** R14-2-T2: lip-sync a transformation catchphrase or boss taunt to the jaw bone. */
  speak(text: string, duration = 0.95): void {
    this.face.speak(text, duration);
  }

  /** R14-3-T3: stepped combat keyframe snap window (12-15 fps held impact poses). */
  triggerKeyframeSnap(fps = 12, duration = 0.12): void {
    this.snapFps = fps;
    this.snapRemaining = Math.max(this.snapRemaining, duration);
    this.snapAccum = 0;
  }

  has(name: string): boolean {
    return this.actions.has(name);
  }

  get clipName(): string {
    return this.currentName;
  }

  get playingOneShot(): boolean {
    return this.currentOneShot && this.oneShotRemaining > 0;
  }

  getAction(name: string): THREE.AnimationAction | null {
    return this.actions.get(name) ?? null;
  }

  play(name: string, fade = 0.18, loopOnce = false, timeScale = 1, durationOverride = 0): void {
    const next = this.actions.get(name) ?? this.actions.get('Idle');
    if (!next) return;
    const resolvedName = this.actions.has(name) ? name : 'Idle';
    if (this.current === next && !loopOnce && next.loop === THREE.LoopRepeat) {
      next.setEffectiveTimeScale(timeScale);
      return;
    }
    // Give the mixer the clean base pose so any new binding saves it as its
    // original state instead of a pose that already carries secondary motion.
    this.polish.restore();
    // The combat window owns the playback rate, including consecutive strikes.
    const rate = durationOverride > 0 ? next.getClip().duration / durationOverride : timeScale;
    const prev = this.current;
    next.reset();
    next.setLoop(loopOnce ? THREE.LoopOnce : THREE.LoopRepeat, loopOnce ? 1 : Infinity);
    next.clampWhenFinished = loopOnce;
    next.setEffectiveTimeScale(rate);
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next) {
      if (fade > 0) prev.crossFadeTo(next, fade, false);
      else prev.stop();
    }
    this.current = next;
    this.currentName = resolvedName;
    this.currentOneShot = loopOnce;
    this.oneShotRemaining = loopOnce ? next.getClip().duration / Math.max(0.001, Math.abs(rate)) : 0;
    if (loopOnce) this.polishKick = 1;
  }

  /** Advances the mixer and returns true on the frame a one-shot clip ends. */
  update(dt: number): boolean {
    let step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (this.snapRemaining > 0 && step > 0) {
      this.snapRemaining = Math.max(0, this.snapRemaining - step);
      const snapped = steppedSnapStep(step, this.snapAccum, this.snapFps, 1);
      this.snapAccum = snapped.remainder;
      step = snapped.advance;
    } else {
      this.snapAccum = 0;
    }
    this.polish.restore();
    this.mixer.update(step);
    this.polish.capture();
    const scaled = step * this.mixer.timeScale;
    if (scaled > 0) {
      this.polishTime += scaled;
      this.polishEnergy = damp(this.polishEnergy, secondaryEnergyForClip(this.currentName), 6, Math.min(0.1, scaled));
      this.polishKick = decayImpulse(this.polishKick, scaled);
    }
    this.polish.apply(this.polishTime, this.polishEnergy, this.motionSpeed, this.motionVertical, this.polishKick);
    this.face.update(step, this.lookTarget, this.lookTarget ? 1 : 0);
    if (this.currentOneShot) {
      this.oneShotRemaining -= step * this.mixer.timeScale;
      if (this.oneShotRemaining <= 1e-6) {
        this.currentOneShot = false;
        return true;
      }
    }
    return false;
  }

  recoverFromOneShot(locomotionClip: string, fade = 0.16): void {
    if (!this.currentOneShot) return;
    this.currentOneShot = false;
    this.oneShotRemaining = 0;
    this.play(locomotionClip, fade);
  }

  stopAll(): void {
    this.mixer.stopAllAction();
    this.polish.capture();
    this.current = null;
    this.currentName = '';
    this.currentOneShot = false;
    this.oneShotRemaining = 0;
    this.polishEnergy = 0;
    this.polishKick = 0;
  }

  dispose(): void {
    this.stopAll();
  }
}
