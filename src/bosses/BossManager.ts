import { effectiveHit } from '../combat/Health';
import * as THREE from 'three/webgpu';
import { ASSETS, type BossId, type ElementId } from '../assets/manifest';
import type { AssetLoader, CharacterInstance } from '../engine/AssetLoader';
import { AnimationRig } from '../engine/AnimationRig';
import { clamp, dampAngle } from '../engine/MathUtil';
import type { CombatSystem, Damageable } from '../combat/CombatSystem';
import type { VfxManager } from '../vfx/VfxManager';
import { BOSS_CONFIGS, BOSS_ORDER, type BossConfig, type BossPattern } from './BossData';
import { lodLevelForDistance, type CharacterLodLevel } from '../engine/SceneBudget';

export { BOSS_CONFIGS, BOSS_ORDER };
export type { BossConfig, BossPattern };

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
  lodLevel: CharacterLodLevel = 0;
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
    opts: {
      knockbackX: number;
      knockbackZ: number;
      stun: number;
      crit: boolean;
      heavy: boolean;
      launchY?: number;
      burnDps?: number;
      burnDuration?: number;
    },
  ): { applied: number; killed: boolean } {
    if (!this.alive || this.dead || this.introActive) return { applied: 0, killed: false };
    const applied = effectiveHit(this.hp, amount);
    if (!applied) return { applied: 0, killed: false };
    this.hp -= applied;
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
      return { applied, killed: true };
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
    return { applied, killed: false };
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
  private readonly lodGeometries = new Map<BossId, THREE.BufferGeometry[][]>();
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

  /** Staggers the active boss (perfect parry shockwave / counter-strike). */
  staggerActive(seconds: number): void {
    const boss = this.active;
    if (!boss || !boss.alive || boss.dead || boss.introActive) return;
    boss.staggerTimer = Math.max(boss.staggerTimer, seconds);
    if (boss.state === 'windup') {
      boss.state = 'idle';
      boss.timer = Math.max(boss.timer, 0.8);
    }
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
      await this.loadBossLods(boss.id);
    })();
    this.loadTokens.set(boss.id, promise);
    await promise;
  }

  private async loadBossLods(id: BossId): Promise<void> {
    const entry = ASSETS[id];
    if (!entry.lods.length) return;
    const base = await this.assets.load(id);
    const levels: THREE.BufferGeometry[][] = [];
    const collect = (root: THREE.Object3D): THREE.BufferGeometry[] => {
      const out: THREE.BufferGeometry[] = [];
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) out.push(mesh.geometry);
      });
      return out;
    };
    levels.push(collect(base.scene));
    for (const lod of [...entry.lods].sort((a, b) => a.level - b.level)) {
      const gltf = await this.assets.loadByPath(lod.path);
      const geoms = collect(gltf.scene);
      if (geoms.length) levels.push(geoms);
    }
    if (levels.length > 1) this.lodGeometries.set(id, levels);
  }

  private applyBossLod(boss: BossRuntime, playerPos: THREE.Vector3): void {
    const levels = this.lodGeometries.get(boss.id);
    if (!levels || !boss.instance || levels.length < 2) return;
    const dist = Math.hypot(boss.pos.x - playerPos.x, boss.pos.z - playerPos.z);
    const level = lodLevelForDistance(dist, levels.length > 1, levels.length > 2);
    if (level === boss.lodLevel) return;
    boss.lodLevel = level;
    const source = levels[Math.min(level, levels.length - 1)];
    for (let i = 0; i < boss.instance.meshes.length; i++) {
      const mesh = boss.instance.meshes[i];
      const geom = source[i] ?? source[0];
      if (geom && mesh.geometry !== geom) mesh.geometry = geom;
    }
  }

  async startBoss(id: BossId, options: { intro?: boolean; x?: number; z?: number } = {}): Promise<void> {
    if (this.active) this.despawn();
    // Encounter spawn transition: drop stale player/boss projectiles so a freshly
    // spawned boss never takes off-screen hits from the previous fight.
    this.combat.clearActiveProjectiles();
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
    state: string;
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
      state: boss.state,
    };
  }

  fixedUpdate(dt: number, playerPos: THREE.Vector3, playerAlive: boolean): void {
    const boss = this.active;
    if (!boss || !boss.instance || !boss.rig) return;
    this.applyBossLod(boss, playerPos);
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
