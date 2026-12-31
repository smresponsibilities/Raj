import * as THREE from 'three/webgpu';
import { ASSETS, BOSS_IDS, type BossId, type ElementId } from '../assets/manifest';
import type { AssetLoader, CharacterInstance } from '../engine/AssetLoader';
import { AnimationRig } from '../engine/AnimationRig';
import { clamp, dampAngle } from '../engine/MathUtil';
import type { CombatSystem, Damageable } from '../combat/CombatSystem';
import type { VfxManager } from '../vfx/VfxManager';
import type { ProjectileKind } from '../combat/CombatTypes';

export type BossPatternType = 'aoe' | 'ring' | 'dash' | 'volley' | 'summon';

export interface BossPattern {
  type: BossPatternType;
  delay: number;
  damage: number;
  radius: number;
  count: number;
  knockback: number;
  clip: string;
  cooldown: number;
}

export interface BossConfig {
  id: BossId;
  title: string;
  subtitle: string;
  maxHp: number;
  element: ElementId;
  color: number;
  projectile: ProjectileKind;
  runSpeed: number;
  meleeRange: number;
  phases: BossPattern[][];
}

const P = (partial: Partial<BossPattern> & { type: BossPatternType }): BossPattern => ({
  delay: 1.0,
  damage: 14,
  radius: 3.6,
  count: 4,
  knockback: 6,
  clip: 'Attack1',
  cooldown: 1.9,
  ...partial,
});

export const BOSS_CONFIGS: Record<BossId, BossConfig> = {
  asudhama: {
    id: 'asudhama',
    title: 'The Crimson Ravager',
    subtitle: 'First Seal of the Mystic City',
    maxHp: 520,
    element: 'red',
    color: 0xff3f5c,
    projectile: 'shadow',
    runSpeed: 3.1,
    meleeRange: 8.5,
    phases: [
      [
        P({ type: 'aoe', delay: 1.05, damage: 15, radius: 3.8, clip: 'Attack1', cooldown: 1.7 }),
        P({ type: 'dash', delay: 0.85, damage: 16, radius: 2.9, clip: 'Attack2', cooldown: 1.8 }),
      ],
      [
        P({ type: 'aoe', delay: 0.95, damage: 17, radius: 4.0, clip: 'Attack1', cooldown: 1.4 }),
        P({ type: 'ring', delay: 1.0, damage: 14, radius: 2.4, count: 5, clip: 'Special', cooldown: 1.7 }),
        P({ type: 'dash', delay: 0.8, damage: 18, radius: 3.0, clip: 'Attack2', cooldown: 1.6 }),
      ],
      [
        P({ type: 'summon', delay: 0.9, damage: 0, count: 2, clip: 'Special', cooldown: 2.6 }),
        P({ type: 'aoe', delay: 0.85, damage: 19, radius: 4.3, clip: 'Attack1', cooldown: 1.2 }),
        P({ type: 'ring', delay: 0.95, damage: 16, radius: 2.5, count: 6, clip: 'Ultimate', cooldown: 1.5 }),
      ],
    ],
  },
  kaalicharan: {
    id: 'kaalicharan',
    title: 'The Lich of Kali Yuga',
    subtitle: 'Keeper of the Deathless Crown',
    maxHp: 660,
    element: 'shadow',
    color: 0x9b6bff,
    projectile: 'shadow',
    runSpeed: 2.9,
    meleeRange: 9.0,
    phases: [
      [
        P({ type: 'volley', delay: 0.95, damage: 11, count: 4, clip: 'Attack1', cooldown: 1.7 }),
        P({ type: 'ring', delay: 1.05, damage: 13, radius: 2.3, count: 5, clip: 'Special', cooldown: 1.8 }),
      ],
      [
        P({ type: 'volley', delay: 0.85, damage: 12, count: 6, clip: 'Attack2', cooldown: 1.4 }),
        P({ type: 'aoe', delay: 1.0, damage: 18, radius: 4.1, clip: 'Attack1', cooldown: 1.6 }),
        P({ type: 'ring', delay: 1.0, damage: 14, radius: 2.5, count: 7, clip: 'Ultimate', cooldown: 1.7 }),
      ],
      [
        P({ type: 'summon', delay: 0.85, damage: 0, count: 2, clip: 'Special', cooldown: 2.8 }),
        P({ type: 'volley', delay: 0.8, damage: 14, count: 7, clip: 'Ultimate', cooldown: 1.3 }),
        P({ type: 'ring', delay: 0.95, damage: 16, radius: 2.5, count: 8, clip: 'Special', cooldown: 1.4 }),
      ],
    ],
  },
  vizukama: {
    id: 'vizukama',
    title: 'The Twin-Arm Serpent',
    subtitle: 'Drowned Terror of the Deep Pool',
    maxHp: 800,
    element: 'water',
    color: 0x35b7ff,
    projectile: 'water',
    runSpeed: 3.3,
    meleeRange: 9.0,
    phases: [
      [
        P({ type: 'volley', delay: 0.9, damage: 13, count: 5, clip: 'Attack1', cooldown: 1.6 }),
        P({ type: 'dash', delay: 0.8, damage: 18, radius: 3.1, clip: 'Attack2', cooldown: 1.7 }),
      ],
      [
        P({ type: 'ring', delay: 0.95, damage: 15, radius: 2.5, count: 6, clip: 'Special', cooldown: 1.5 }),
        P({ type: 'aoe', delay: 0.9, damage: 19, radius: 4.2, clip: 'Attack1', cooldown: 1.3 }),
        P({ type: 'volley', delay: 0.8, damage: 14, count: 7, clip: 'Ultimate', cooldown: 1.4 }),
      ],
      [
        P({ type: 'summon', delay: 0.8, damage: 0, count: 2, clip: 'Special', cooldown: 2.7 }),
        P({ type: 'dash', delay: 0.7, damage: 21, radius: 3.2, clip: 'Attack2', cooldown: 1.1 }),
        P({ type: 'ring', delay: 0.9, damage: 17, radius: 2.6, count: 8, clip: 'Ultimate', cooldown: 1.2 }),
      ],
    ],
  },
  zohak: {
    id: 'zohak',
    title: 'The Serpent King',
    subtitle: 'Devourer of the Golden Age',
    maxHp: 960,
    element: 'fire',
    color: 0xff7a2a,
    projectile: 'fireball',
    runSpeed: 3.5,
    meleeRange: 9.5,
    phases: [
      [
        P({ type: 'aoe', delay: 0.9, damage: 18, radius: 4.2, clip: 'Attack1', cooldown: 1.3 }),
        P({ type: 'volley', delay: 0.85, damage: 13, count: 5, clip: 'Attack2', cooldown: 1.4 }),
      ],
      [
        P({ type: 'ring', delay: 0.9, damage: 16, radius: 2.5, count: 7, clip: 'Special', cooldown: 1.25 }),
        P({ type: 'dash', delay: 0.75, damage: 22, radius: 3.2, clip: 'Attack2', cooldown: 1.2 }),
        P({ type: 'volley', delay: 0.75, damage: 15, count: 8, clip: 'Ultimate', cooldown: 1.2 }),
      ],
      [
        P({ type: 'summon', delay: 0.75, damage: 0, count: 2, clip: 'Special', cooldown: 2.4 }),
        P({ type: 'aoe', delay: 0.8, damage: 23, radius: 4.6, clip: 'Ultimate', cooldown: 1.0 }),
        P({ type: 'ring', delay: 0.85, damage: 19, radius: 2.6, count: 9, clip: 'Ultimate', cooldown: 1.05 }),
        P({ type: 'dash', delay: 0.7, damage: 24, radius: 3.3, clip: 'Attack2', cooldown: 0.9 }),
      ],
    ],
  },
};

export const BOSS_ORDER: readonly BossId[] = BOSS_IDS;

interface PendingStrike {
  active: boolean;
  timer: number;
  x: number;
  z: number;
  radius: number;
  damage: number;
  element: ElementId;
  color: number;
  knockback: number;
}

export interface BossHooks {
  onSound(name: string, intensity?: number): void;
  onToast(message: string, warn?: boolean): void;
  onBossDefeated(id: BossId): void;
  onPhaseChange(id: BossId, phase: number): void;
  summonScouts(count: number): void;
}

class BossRuntime implements Damageable {
  readonly targetId = 900;
  readonly targetKind: 'boss' = 'boss';
  readonly id: BossId;
  readonly config: BossConfig;
  maxHp: number;
  hp: number;
  alive = false;
  dead = false;
  introActive = false;
  phase = 1;
  state: 'inactive' | 'intro' | 'idle' | 'windup' | 'dash' | 'stagger' | 'dead' = 'inactive';
  instance: CharacterInstance | null = null;
  rig: AnimationRig | null = null;
  readonly pos = new THREE.Vector3(0, 0, -8);
  readonly prevPos = new THREE.Vector3(0, 0, -8);
  yaw = 0;
  prevYaw = 0;
  timer = 0;
  dashTimer = 0;
  dashDamage = 0;
  dashRadius = 3;
  dashKnockback = 6;
  dashHit = false;
  readonly dashDir = new THREE.Vector3(0, 0, 1);
  staggerTimer = 0;
  deadTimer = 0;
  patternCursor = 0;
  phaseFlash = 0;
  pendingPhaseAnnounce = 0;
  defeatNotified = false;
  readonly pending: PendingStrike[] = [];

  constructor(id: BossId) {
    this.id = id;
    this.config = BOSS_CONFIGS[id];
    this.maxHp = this.config.maxHp;
    this.hp = this.maxHp;
    for (let i = 0; i < 8; i++) {
      this.pending.push({ active: false, timer: 0, x: 0, z: 0, radius: 3, damage: 0, element: 'none', color: 0xff4f6d, knockback: 4 });
    }
  }

  rootVisible(visible: boolean): void {
    if (this.instance) this.instance.root.visible = visible;
  }

  get position(): THREE.Vector3 {
    return this.pos;
  }

  get radius(): number {
    return ASSETS[this.id].capsule.radius * 1.15;
  }

  get height(): number {
    return ASSETS[this.id].height;
  }

  get weakness(): ElementId {
    return ASSETS[this.id].weakness;
  }

  takeDamage(
    amount: number,
    _element: ElementId,
    opts: { knockbackX: number; knockbackZ: number; stun: number; crit: boolean; heavy: boolean },
  ): { applied: number; killed: boolean } {
    if (!this.alive || this.dead || this.introActive) return { applied: 0, killed: false };
    this.hp = Math.max(0, this.hp - amount);
    if (opts.heavy && this.state === 'idle') {
      this.staggerTimer = Math.max(this.staggerTimer, 0.18);
    }
    if (this.hp <= 0) {
      this.alive = false;
      this.dead = true;
      this.state = 'dead';
      this.deadTimer = 0;
      this.defeatNotified = false;
      if (this.rig) this.rig.play('Defeat', 0.15, true, 1, 1.5);
      this.clearPending();
      return { applied: amount, killed: true };
    }
    const ratio = this.hp / this.maxHp;
    const nextPhase = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
    if (nextPhase > this.phase) {
      this.phase = nextPhase;
      this.phaseFlash = 0.9;
      this.pendingPhaseAnnounce = nextPhase;
      this.patternCursor = 0;
      this.staggerTimer = 0.55;
    }
    return { applied: amount, killed: false };
  }

  clearPending(): void {
    for (const p of this.pending) p.active = false;
  }
}

/**
 * Four canon bosses with 3-phase pattern tables, telegraphed AoE rings, dash
 * and volley attacks, summon support and a HUD-readable state snapshot.
 */
export class BossManager {
  readonly bosses = new Map<BossId, BossRuntime>();
  active: BossRuntime | null = null;
  private readonly assets: AssetLoader;
  private readonly scene: THREE.Object3D;
  private readonly combat: CombatSystem;
  private readonly vfx: VfxManager;
  private readonly hooks: BossHooks;
  private readonly loadTokens = new Map<BossId, Promise<void>>();
  private difficultyScale = 1;

  constructor(options: {
    assets: AssetLoader;
    scene: THREE.Object3D;
    combat: CombatSystem;
    vfx: VfxManager;
    hooks: BossHooks;
  }) {
    this.assets = options.assets;
    this.scene = options.scene;
    this.combat = options.combat;
    this.vfx = options.vfx;
    this.hooks = options.hooks;
    for (const id of BOSS_ORDER) this.bosses.set(id, new BossRuntime(id));
  }

  setDifficultyScale(scale: number): void {
    this.difficultyScale = scale;
  }

  private async ensureLoaded(boss: BossRuntime): Promise<void> {
    if (boss.instance) return;
    const existing = this.loadTokens.get(boss.id);
    if (existing) {
      await existing;
      return;
    }
    const promise = (async () => {
      const instance = await this.assets.instantiateCharacter(boss.id);
      const rig = new AnimationRig(instance);
      instance.root.visible = false;
      this.scene.add(instance.root);
      boss.instance = instance;
      boss.rig = rig;
    })();
    this.loadTokens.set(boss.id, promise);
    await promise;
  }

  async startBoss(id: BossId, options: { intro?: boolean; x?: number; z?: number } = {}): Promise<void> {
    if (this.active) this.despawn();
    const boss = this.bosses.get(id);
    if (!boss) return;
    await this.ensureLoaded(boss);
    if (!boss.instance || !boss.rig) return;
    boss.alive = true;
    boss.dead = false;
    boss.phase = 1;
    boss.maxHp = Math.round(boss.config.maxHp * this.difficultyScale);
    boss.hp = boss.maxHp;
    boss.timer = 0.9;
    boss.dashTimer = 0;
    boss.staggerTimer = 0;
    boss.deadTimer = 0;
    boss.patternCursor = 0;
    boss.phaseFlash = 0;
    boss.pendingPhaseAnnounce = 0;
    boss.defeatNotified = false;
    boss.clearPending();
    const x = options.x ?? 0;
    const z = options.z ?? -8;
    boss.pos.set(x, 0, z);
    boss.prevPos.set(x, 0, z);
    boss.yaw = 0;
    boss.prevYaw = 0;
    boss.rootVisible(true);
    boss.instance.root.position.set(x, 0, z);
    boss.instance.root.scale.setScalar(1);
    boss.rig.stopAll();
    boss.rig.mixer.timeScale = 1;
    boss.introActive = options.intro ?? false;
    boss.state = boss.introActive ? 'intro' : 'idle';
    if (boss.introActive) boss.rig.play(boss.rig.has('Transform') ? 'Transform' : 'Idle', 0.2, true, 1, 2.4);
    else boss.rig.play('Idle', 0.2);
    this.active = boss;
    this.vfx.spawnTransformFlash(new THREE.Vector3(x, 0, z), boss.config.color);
    this.hooks.onSound('roar', 1);
  }

  beginFight(): void {
    if (!this.active || this.active.dead) return;
    this.active.introActive = false;
    this.active.state = 'idle';
    this.active.timer = 0.6;
  }

  despawn(): void {
    if (!this.active) return;
    const boss = this.active;
    boss.alive = false;
    boss.state = 'inactive';
    boss.clearPending();
    boss.rootVisible(false);
    this.active = null;
  }

  killActive(): void {
    const boss = this.active;
    if (!boss || !boss.alive) return;
    boss.hp = 0;
    boss.alive = false;
    boss.dead = true;
    boss.state = 'dead';
    boss.deadTimer = 0;
    boss.clearPending();
    if (boss.rig) boss.rig.play('Defeat', 0.15, true, 1, 1.5);
  }

  appendTargets(out: Damageable[]): void {
    if (this.active && this.active.alive && !this.active.dead && !this.active.introActive) out.push(this.active);
  }

  getBossState(): {
    active: boolean;
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    phase: number;
    dead: boolean;
    introActive: boolean;
  } | null {
    const boss = this.active;
    if (!boss) return null;
    return {
      active: boss.alive,
      id: boss.id,
      name: ASSETS[boss.id].name,
      hp: Math.round(boss.hp),
      maxHp: boss.maxHp,
      phase: boss.phase,
      dead: boss.dead,
      introActive: boss.introActive,
    };
  }

  fixedUpdate(dt: number, playerPos: THREE.Vector3, playerAlive: boolean): void {
    const boss = this.active;
    if (!boss || !boss.instance || !boss.rig) return;
    boss.prevPos.copy(boss.pos);
    boss.prevYaw = boss.yaw;
    if (boss.phaseFlash > 0) boss.phaseFlash -= dt;
    if (boss.pendingPhaseAnnounce > 0 && boss.instance) {
      const announcePhase = boss.pendingPhaseAnnounce;
      boss.pendingPhaseAnnounce = 0;
      this.vfx.spawnTransformFlash(new THREE.Vector3(boss.pos.x, 0, boss.pos.z), boss.config.color);
      this.hooks.onPhaseChange(boss.id, announcePhase);
      this.hooks.onSound('roar', 0.8);
    }

    if (boss.state === 'dead') {
      boss.deadTimer += dt;
      boss.rig.update(dt);
      if (boss.deadTimer > 2.2) {
        const root = boss.instance.root;
        const t = clamp((boss.deadTimer - 1.6) / 0.6, 0, 1);
        root.scale.setScalar(Math.max(0.001, 1 - t));
        if (t >= 1) {
          boss.state = 'inactive';
          root.visible = false;
        }
      }
      return;
    }
    if (!boss.alive) return;

    const dx = playerPos.x - boss.pos.x;
    const dz = playerPos.z - boss.pos.z;
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.01 ? dx / dist : 0;
    const dirZ = dist > 0.01 ? dz / dist : 1;
    boss.yaw = dampAngle(boss.yaw, Math.atan2(dirX, dirZ), 5.5, dt);

    this.updatePendingStrikes(boss, dt);

    if (boss.introActive || boss.state === 'intro') {
      boss.rig.update(dt);
      boss.instance.root.position.set(boss.pos.x, 0, boss.pos.z);
      boss.instance.root.rotation.set(0, boss.yaw, 0);
      return;
    }

    if (boss.staggerTimer > 0) {
      boss.staggerTimer -= dt;
      boss.rig.update(dt);
      boss.instance.root.position.set(boss.pos.x, 0, boss.pos.z);
      boss.instance.root.rotation.set(0, boss.yaw, 0);
      return;
    }

    if (boss.state === 'dash' && boss.dashTimer > 0) {
      boss.dashTimer -= dt;
      const speed = 17;
      boss.pos.x += boss.dashDir.x * speed * dt;
      boss.pos.z += boss.dashDir.z * speed * dt;
      const maxR = 19;
      const r = Math.hypot(boss.pos.x, boss.pos.z);
      if (r > maxR) {
        boss.pos.x *= maxR / r;
        boss.pos.z *= maxR / r;
      }
      if (!boss.dashHit && playerAlive) {
        const pdx = playerPos.x - boss.pos.x;
        const pdz = playerPos.z - boss.pos.z;
        if (Math.hypot(pdx, pdz) <= boss.dashRadius + 0.9) {
          this.combat.damagePlayerInRadius(boss.pos, boss.dashRadius, boss.dashDamage, boss.config.element, boss.dashKnockback, boss.config.color);
          boss.dashHit = true;
        }
      }
      boss.rig.update(dt);
      boss.instance.root.position.set(boss.pos.x, 0, boss.pos.z);
      boss.instance.root.rotation.set(0, boss.yaw, 0);
      if (boss.dashTimer <= 0) {
        boss.state = 'idle';
        boss.timer = 0.7;
      }
      return;
    }

    if (boss.state === 'windup') {
      boss.timer -= dt;
      boss.rig.update(dt);
      boss.instance.root.position.set(boss.pos.x, 0, boss.pos.z);
      boss.instance.root.rotation.set(0, boss.yaw, 0);
      if (boss.timer <= 0) {
        this.resolvePattern(boss, playerPos);
      }
      return;
    }

    // idle: approach and pick next pattern.
    const targetDist = boss.config.meleeRange;
    if (playerAlive && dist > targetDist) {
      const speed = boss.config.runSpeed * (1 + (boss.phase - 1) * 0.12);
      boss.pos.x += dirX * speed * dt;
      boss.pos.z += dirZ * speed * dt;
      boss.rig.play('Run', 0.25, false, 0.95 + (boss.phase - 1) * 0.08);
    } else {
      boss.rig.play('Idle', 0.25);
    }
    boss.timer -= dt;
    if (boss.timer <= 0 && playerAlive) {
      const table = boss.config.phases[boss.phase - 1];
      const pattern = table[boss.patternCursor % table.length];
      boss.patternCursor += 1;
      boss.state = 'windup';
      boss.timer = pattern.delay;
      boss.rig.play(pattern.clip, 0.14, true, 1, Math.max(0.35, pattern.delay));
      if (pattern.type === 'ring') {
        const count = Math.max(3, pattern.count);
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + boss.patternCursor * 0.4;
          const rr = 4.4;
          this.scheduleStrike(
            boss,
            boss.pos.x + Math.cos(a) * rr,
            boss.pos.z + Math.sin(a) * rr,
            pattern.delay,
            pattern.radius,
            pattern.damage,
            boss.config.element,
            boss.config.color,
            pattern.knockback,
          );
        }
      } else if (pattern.type === 'dash') {
        this.vfx.spawnTelegraph(new THREE.Vector3(playerPos.x, 0, playerPos.z), pattern.radius, pattern.delay, boss.config.color);
        boss.dashDir.set(dirX, 0, dirZ);
        boss.dashDamage = pattern.damage;
        boss.dashRadius = pattern.radius;
        boss.dashKnockback = pattern.knockback;
        boss.dashHit = false;
      } else if (pattern.type === 'aoe') {
        this.scheduleStrike(
          boss,
          playerPos.x,
          playerPos.z,
          pattern.delay,
          pattern.radius,
          pattern.damage,
          boss.config.element,
          boss.config.color,
          pattern.knockback,
        );
      }
    }

    boss.rig.update(dt);
    boss.instance.root.position.set(boss.pos.x, 0, boss.pos.z);
    boss.instance.root.rotation.set(0, boss.yaw, 0);
  }

  private resolvePattern(boss: BossRuntime, playerPos: THREE.Vector3): void {
    const table = boss.config.phases[boss.phase - 1];
    const pattern = table[(boss.patternCursor - 1) % table.length];
    if (!pattern) {
      boss.state = 'idle';
      boss.timer = 1.5;
      return;
    }
    if (pattern.type === 'volley') {
      const chest = new THREE.Vector3(boss.pos.x, 1.6, boss.pos.z);
      const count = Math.max(1, pattern.count);
      const baseAngle = Math.atan2(playerPos.x - boss.pos.x, playerPos.z - boss.pos.z);
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 0.2;
        const angle = baseAngle + spread;
        const dir = new THREE.Vector3(Math.sin(angle), -0.04, Math.cos(angle)).normalize();
        this.combat.spawnEnemyProjectile(
          boss.config.projectile,
          boss.config.color,
          boss.config.element,
          chest,
          dir,
          14.5,
          pattern.damage,
          3.4,
          0.42,
        );
      }
      this.vfx.spawnFlash(new THREE.Vector3(boss.pos.x, 0, boss.pos.z), boss.config.color, 0.5, 2.2, 0.26);
      this.hooks.onSound('shoot', 0.6);
      boss.state = 'idle';
      boss.timer = pattern.cooldown;
    } else if (pattern.type === 'summon') {
      this.hooks.summonScouts(pattern.count);
      this.vfx.spawnShockwave(new THREE.Vector3(boss.pos.x, 0, boss.pos.z), boss.config.color, 5.5, 0.55, 0, 0.4);
      boss.state = 'idle';
      boss.timer = pattern.cooldown;
    } else if (pattern.type === 'dash') {
      boss.state = 'dash';
      boss.dashTimer = 0.34;
      boss.dashHit = false;
      boss.dashDamage = pattern.damage;
      boss.dashRadius = pattern.radius;
      boss.dashKnockback = pattern.knockback;
      boss.dashDir.set(
        playerPos.x - boss.pos.x,
        0,
        playerPos.z - boss.pos.z,
      );
      const dl = Math.hypot(boss.dashDir.x, boss.dashDir.z);
      if (dl > 0.01) boss.dashDir.multiplyScalar(1 / dl);
      else boss.dashDir.set(0, 0, 1);
      this.vfx.spawnShockwave(new THREE.Vector3(boss.pos.x, 0, boss.pos.z), boss.config.color, 3.2, 0.35, 0, 0.3);
      this.hooks.onSound('heavy', 0.7);
    } else {
      boss.state = 'idle';
      boss.timer = pattern.cooldown;
    }
    if (pattern.type === 'aoe') {
      // Cooldown begins once the telegraphed strike has resolved; use a fixed cadence
      // so the next pattern starts after the telegraph without dead air.
      boss.timer = pattern.cooldown * 0.55;
    }
    if (pattern.type === 'ring') {
      boss.timer = pattern.cooldown * 0.6;
    }
  }

  private scheduleStrike(
    boss: BossRuntime,
    x: number,
    z: number,
    delay: number,
    radius: number,
    damage: number,
    element: ElementId,
    color: number,
    knockback: number,
  ): void {
    for (const strike of boss.pending) {
      if (strike.active) continue;
      strike.active = true;
      strike.timer = delay;
      strike.x = x;
      strike.z = z;
      strike.radius = radius;
      strike.damage = damage;
      strike.element = element;
      strike.color = color;
      strike.knockback = knockback;
      this.vfx.spawnTelegraph(new THREE.Vector3(x, 0, z), radius, delay, color);
      return;
    }
    void boss;
  }

  private updatePendingStrikes(_boss: BossRuntime, dt: number): void {
    for (const strike of _boss.pending) {
      if (!strike.active) continue;
      strike.timer -= dt;
      if (strike.timer > 0) continue;
      strike.active = false;
      const center = new THREE.Vector3(strike.x, 0, strike.z);
      this.vfx.spawnShockwave(center, strike.color, strike.radius, 0.42, 0, 0.35);
      this.vfx.spawnFlash(center, strike.color, 0.5, strike.radius * 0.6, 0.28);
      this.vfx.spawnParticles(center, strike.color, 14, 7, 0.45, strike.radius * 0.3);
      this.vfx.addShake(0.45, 0, 0);
      this.hooks.onSound('explosion', 0.6);
      if (strike.damage > 0) {
        this.combat.damagePlayerInRadius(center, strike.radius, strike.damage, strike.element, strike.knockback, strike.color);
      }
    }
  }

  notifyDefeatedOnce(): void {
    const boss = this.active;
    if (!boss || !boss.dead || boss.defeatNotified) return;
    boss.defeatNotified = true;
    this.hooks.onBossDefeated(boss.id);
  }

  syncRender(alpha: number): void {
    const boss = this.active;
    if (!boss || !boss.instance) return;
    const a = clamp(alpha, 0, 1);
    boss.instance.root.position.set(
      boss.prevPos.x + (boss.pos.x - boss.prevPos.x) * a,
      0,
      boss.prevPos.z + (boss.pos.z - boss.prevPos.z) * a,
    );
    let dyaw = boss.yaw - boss.prevYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    boss.instance.root.rotation.set(0, boss.prevYaw + dyaw * a, 0);
  }
}
