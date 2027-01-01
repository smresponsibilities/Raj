import * as THREE from 'three/webgpu';
import type { CharacterInstance } from './AssetLoader';

/**
 * One AnimationMixer + cached actions per character root with cross-fades.
 * Shared by the player controller, pooled demon scouts and bosses.
 */
export class AnimationRig {
  readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private current: THREE.AnimationAction | null = null;
  private currentName = '';
  private currentOneShot = false;
  private oneShotRemaining = 0;

  constructor(instance: CharacterInstance, initialTimeScale = 1) {
    this.mixer = instance.mixer;
    this.mixer.timeScale = initialTimeScale;
    for (const clip of instance.animations) {
      this.clips.set(clip.name, clip);
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      action.clampWhenFinished = false;
      this.actions.set(clip.name, action);
    }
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
  }

  /** Advances the mixer and returns true on the frame a one-shot clip ends. */
  update(dt: number): boolean {
    this.mixer.update(dt);
    if (this.currentOneShot) {
      this.oneShotRemaining -= dt * this.mixer.timeScale;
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
    this.current = null;
    this.currentName = '';
    this.currentOneShot = false;
    this.oneShotRemaining = 0;
  }

  dispose(): void {
    this.stopAll();
  }
}
