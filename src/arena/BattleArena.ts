import * as THREE from 'three/webgpu';
import type { AssetLoader, CharacterInstance } from '../engine/AssetLoader';
import { AnimationRig } from '../engine/AnimationRig';
import type { VfxManager } from '../vfx/VfxManager';
import { clamp } from '../engine/MathUtil';
import {
  BattleSim,
  buildArenaLineup,
  type ArenaTeamSetup,
  type BattleEvent,
  type BattleSimState,
  type SimFighter,
} from './BattleSim';

export interface ArenaHooks {
  onSound(name: string, intensity?: number): void;
  onToast(message: string, warn?: boolean): void;
  onDamage(worldPos: THREE.Vector3, amount: number, crit: boolean): void;
  onEnd?(winner: 0 | 1 | null, teamNames: [string, string]): void;
}

interface FighterVisual {
  key: string;
  instance: CharacterInstance;
  rig: AnimationRig;
  root: THREE.Group;
}

/**
 * AI-vs-AI Battle Arena renderer: wraps the deterministic BattleSim state
 * machine with cloned hero/boss/squad visuals, combat VFX and animations.
 */
export class BattleArena {
  active = false;
  finished = false;
  winner: 0 | 1 | null = null;
  readonly center = new THREE.Vector3(0, 0, 0);
  sim: BattleSim | null = null;
  private visuals = new Map<string, FighterVisual>();
  private readonly assets: AssetLoader;
  private readonly scene: THREE.Object3D;
  private readonly vfx: VfxManager;
  private readonly hooks: ArenaHooks;
  private endNotified = false;

  constructor(options: { assets: AssetLoader; scene: THREE.Object3D; vfx: VfxManager; hooks: ArenaHooks }) {
    this.assets = options.assets;
    this.scene = options.scene;
    this.vfx = options.vfx;
    this.hooks = options.hooks;
  }

  async start(teamA: ArenaTeamSetup, teamB: ArenaTeamSetup): Promise<boolean> {
    this.stop();
    const lineup = buildArenaLineup(teamA, teamB);
    if (lineup.length < 2) return false;
    this.sim = new BattleSim(lineup);
    this.center.set(0, 0, 0);
    try {
      for (const fighter of lineup) {
        const instance = await this.assets.instantiateCharacterClone(fighter.id as Parameters<AssetLoader['instantiateCharacterClone']>[0]);
        const rig = new AnimationRig(instance);
        instance.root.visible = true;
        instance.root.position.set(0, 0, 0);
        const ascScale = fighter.ascended ? 1.18 : 1;
        instance.root.scale.setScalar(ascScale);
        this.scene.add(instance.root);
        rig.play('Idle', 0.01);
        this.visuals.set(fighter.key, { key: fighter.key, instance, rig, root: instance.root });
      }
    } catch (err) {
      console.warn('[BattleArena] fighter load failed', err);
      this.stop();
      return false;
    }
    this.active = true;
    this.finished = false;
    this.winner = null;
    this.endNotified = false;
    this.syncFromSim(0);
    return true;
  }

  stop(): void {
    for (const visual of this.visuals.values()) {
      visual.root.removeFromParent();
      visual.root.visible = false;
      visual.rig.stopAll();
      for (const child of [...visual.root.children]) visual.root.remove(child);
    }
    this.visuals.clear();
    this.active = false;
    this.finished = false;
    this.winner = null;
    this.sim = null;
  }

  private processEvent(ev: BattleEvent): void {
    if (ev.type === 'battle-start') {
      this.hooks.onSound('belt', 0.8);
      return;
    }
    if (ev.type === 'battle-end') {
      if (!this.endNotified) {
        this.endNotified = true;
        this.finished = true;
        this.winner = ev.winner ?? null;
        this.hooks.onSound('victory', 1);
        this.vfx.spawnTransformFlash(new THREE.Vector3(0, 0, 0), 0xffdf70);
        this.hooks.onEnd?.(this.winner, this.sim ? this.sim.teamNames : ['Team A', 'Team B']);
      }
      return;
    }
    const fighter = ev.targetKey ? this.findSim(ev.targetKey) : this.findSim(ev.fighterKey);
    if (!fighter) return;
    const pos = new THREE.Vector3(fighter.x, fighter.y, fighter.z);
    if (ev.type === 'attack' || ev.type === 'special' || ev.type === 'ultimate') {
      const visual = this.visuals.get(ev.fighterKey);
      if (visual) {
        const clip = ev.type === 'ultimate' ? 'Ultimate' : ev.type === 'special' ? 'Special' : 'Attack1';
        visual.rig.play(visual.rig.has(clip) ? clip : 'Attack1', 0.08, true, 1, 0.4);
      }
      const color = ev.color ?? 0xffb347;
      if (ev.type === 'ultimate') {
        this.vfx.spawnShockwave(pos, color, 4.4, 0.5, 0, 0.4);
        this.vfx.spawnFlash(pos, color, 0.6, 3.0, 0.3);
        this.hooks.onSound('ultimate', 0.7);
      } else if (ev.type === 'special') {
        this.vfx.spawnShockwave(pos, color, 2.8, 0.4, 0, 0.3);
        this.hooks.onSound('special', 0.6);
      } else {
        this.vfx.spawnSlash(pos, fighter.yaw, color, 2.4, 110, 0.2);
        this.hooks.onSound('swing', 0.4);
      }
      return;
    }
    if (ev.type === 'hit' || ev.type === 'death') {
      const amount = ev.amount ?? 0;
      this.vfx.spawnImpact(pos, ev.color ?? 0xffdf70, amount >= 30);
      if (ev.type === 'death') {
        this.vfx.spawnTransformFlash(pos, 0xff5a6e);
        this.hooks.onSound('defeat', 0.7);
        const visual = this.visuals.get(ev.fighterKey);
        if (visual) visual.rig.play('Defeat', 0.12, true, 1, 1.2);
      } else {
        this.hooks.onSound(amount >= 30 ? 'heavy' : 'hit', 0.55);
        this.vfx.addShake(amount >= 30 ? 0.35 : 0.16, 0, 0);
        this.hooks.onDamage(new THREE.Vector3(pos.x, pos.y + 1.4, pos.z), amount, amount >= 30);
      }
    }
  }

  private findSim(key: string): SimFighter | null {
    if (!this.sim) return null;
    return this.sim.fighters.find((f) => f.key === key) ?? null;
  }

  private syncFromSim(alpha: number): void {
    if (!this.sim) return;
    for (const fighter of this.sim.fighters) {
      const visual = this.visuals.get(fighter.key);
      if (!visual) continue;
      visual.root.visible = fighter.hp > 0 || fighter.state === 'dead' ? true : false;
      visual.root.position.set(fighter.x, fighter.y, fighter.z);
      visual.root.rotation.set(0, fighter.yaw, 0);
      if (fighter.state !== 'dead') {
        if (fighter.state === 'windup' || fighter.state === 'attack') {
          visual.rig.play('Run', 0.2, false, 0.5);
        } else if (fighter.state === 'approach' || fighter.state === 'idle') {
          const moving = fighter.state === 'approach';
          visual.rig.play(moving ? 'Run' : 'Idle', 0.2, false, moving ? 1.05 : 1);
        }
      }
      void alpha;
    }
  }

  fixedUpdate(dt: number): void {
    if (!this.active || !this.sim) return;
    const events = this.sim.step(dt);
    for (const ev of events) this.processEvent(ev);
    if (this.sim.finished) {
      this.active = false;
      this.finished = true;
      this.winner = this.sim.winner;
      return;
    }
    // Recompute arena focus from living fighters.
    let cx = 0;
    let cz = 0;
    let count = 0;
    for (const f of this.sim.fighters) {
      if (f.hp <= 0) continue;
      cx += f.x;
      cz += f.z;
      count += 1;
    }
    if (count > 0) this.center.set(cx / count, 0.6, cz / count);
  }

  syncRender(alpha: number): void {
    if (!this.sim) return;
    for (const fighter of this.sim.fighters) {
      const visual = this.visuals.get(fighter.key);
      if (!visual) continue;
      visual.root.visible = true;
      visual.root.position.set(fighter.x, fighter.y, fighter.z);
      visual.root.rotation.set(0, fighter.yaw, 0);
      const dead = fighter.hp <= 0;
      if (dead) {
        const deathAge = clamp((this.sim.elapsed - 0.01) % 1.6, 0, 1);
        visual.root.scale.setScalar((fighter.ascended ? 1.18 : 1) * (1 - deathAge * 0.8));
      } else {
        visual.root.scale.setScalar(fighter.ascended ? 1.18 : 1);
      }
      void alpha;
    }
  }

  updateAnimations(dt: number): void {
    for (const visual of this.visuals.values()) visual.rig.update(dt);
  }

  getState(): (BattleSimState & { teamNames: [string, string] }) | null {
    if (!this.sim) return null;
    return { ...this.sim.getState(), active: this.active && !this.sim.finished, finished: this.finished || this.sim.finished, winner: this.sim.winner, teamNames: this.sim.teamNames };
  }
}
