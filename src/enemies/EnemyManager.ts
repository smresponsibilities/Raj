import { effectiveHit } from '../combat/Health';
import * as THREE from 'three/webgpu';
import { ASSETS } from '../assets/manifest';
import type { AssetLoader, CharacterInstance } from '../engine/AssetLoader';
import { AnimationRig } from '../engine/AnimationRig';
import { clamp, damp, dampAngle, Rng } from '../engine/MathUtil';
import type { CombatSystem, Damageable } from '../combat/CombatSystem';
import type { VfxManager } from '../vfx/VfxManager';
import type { CityWorldHandle } from '../world/MysticCityBuilder';
import { WEAKNESS_MULTIPLIER } from '../combat/CombatRules';
import type { ElementId } from '../assets/manifest';
import { lodLevelForDistance } from '../engine/SceneBudget';

const MAX_ENEMIES = 6;
const ENEMY_HP = 78;
const ENEMY_RADIUS = 0.42;
const ENEMY_HEIGHT = ASSETS.demon_scout.height;
const DUMMY_HP = 620;
const STRIKE_RADIUS = 2.7;
const STRIKE_DAMAGE = 12;

type EnemyState = 'inactive' | 'idle' | 'patrol' | 'chase' | 'telegraph' | 'strike' | 'recover' | 'stagger' | 'dead' | 'dummy';

export interface EnemyHooks {
  onSound(name: string, intensity?: number): void;
  onEnemyKilled(target: Damageable): void;
}

class EnemyRuntime implements Damageable {
  readonly targetId: number;
  targetKind: 'enemy' | 'dummy' = 'enemy';
  readonly asset = ASSETS.demon_scout;
  readonly weakness: ElementId = ASSETS.demon_scout.weakness;
  instance: CharacterInstance | null = null;
  rig: AnimationRig | null = null;
  root: THREE.Group | null = null;
  active = false;
  alive = false;
  dummy = false;
  state: EnemyState = 'inactive';
  hp = ENEMY_HP;
  maxHp = ENEMY_HP;
  readonly pos = new THREE.Vector3();
  readonly prevPos = new THREE.Vector3();
  yaw = 0;
  prevYaw = 0;
  readonly anchor = new THREE.Vector3();
  orbitAngle = 0;
  timer = 0;
  staggerTimer = 0;
  stunTimer = 0;
  dotTimer = 0;
  dotDps = 0;
  deadTimer = 0;
  readonly knockVel = new THREE.Vector3();
  lodLevel = 0;
  controlled = false;
  controlledTimer = 0;
  airborneVelY = 0;
  mindAura: THREE.Mesh | null = null;

  constructor(id: number) {
    this.targetId = id;
  }

  get airborne(): boolean {
    return this.pos.y > 0.3;
  }

  get position(): THREE.Vector3 {
    return this.pos;
  }

  get radius(): number {
    return ENEMY_RADIUS;
  }

  get height(): number {
    return ENEMY_HEIGHT;
  }

  applyMindControl(seconds: number): boolean {
    if (!this.active || !this.alive || this.dummy) return false;
    if (this.controlled) return false;
    if (seconds <= 0) return false;
    this.controlled = true;
    this.controlledTimer = seconds;
    this.stunTimer = 0;
    this.staggerTimer = 0;
    this.state = 'patrol';
    this.timer = 0;
    if (this.mindAura) this.mindAura.visible = true;
    return true;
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
    if (!this.active || !this.alive) return { applied: 0, killed: false };
    const applied = effectiveHit(this.hp, amount);
    if (!applied) return { applied: 0, killed: false };
    this.hp -= applied;
    if (opts.stun > 0) this.stunTimer = Math.max(this.stunTimer, opts.stun);
    this.staggerTimer = Math.max(this.staggerTimer, opts.heavy ? 0.42 : 0.26);
    this.knockVel.x += opts.knockbackX * 0.9;
    this.knockVel.z += opts.knockbackZ * 0.9;
    if (opts.launchY && opts.launchY > 0) {
      this.airborneVelY = Math.max(this.airborneVelY, opts.launchY);
      this.pos.y = Math.max(this.pos.y, 0.06);
    }
    if (opts.burnDps && opts.burnDps > 0 && opts.burnDuration && opts.burnDuration > 0) {
      this.dotDps = Math.max(this.dotDps, opts.burnDps);
      this.dotTimer = Math.max(this.dotTimer, opts.burnDuration);
    }
    if (this.state === 'telegraph') {
      // Interrupt the wind-up. Never resume a strike after its warning expires.
      this.state = 'recover';
      this.timer = 0.32;
    }
    if (this.dummy) {
      const killedDummy = this.hp <= 0;
      this.rig?.play(killedDummy ? 'Defeat' : 'HitReact', 0.055, true, 1, killedDummy ? 1.1 : 0.3);
      if (killedDummy) {
        this.alive = false;
        this.state = 'dead';
        this.deadTimer = 0;
        return { applied, killed: false };
      }
      return { applied, killed: false };
    }
    if (this.hp <= 0) {
      this.alive = false;
      this.state = 'dead';
      this.deadTimer = 0;
      this.controlled = false;
      this.controlledTimer = 0;
      if (this.mindAura) this.mindAura.visible = false;
      if (this.rig) this.rig.play('Defeat', 0.12, true, 1, 1.1);
      return { applied, killed: true };
    }
    this.rig?.play('HitReact', 0.055, true, 1, 0.3);
    return { applied, killed: false };
  }
}

/**
 * Pooled demon_scout squad. Every enemy is a SkeletonUtils.clone with its own
 * AnimationMixer, driven by a deterministic FSM: patrol → chase → telegraphed
 * strike → stagger/knockback → dissolve. Supports distance-based LOD geometry
 * swaps when manifest LODs exist.
 */
export class EnemyManager {
  readonly enemies: EnemyRuntime[] = [];
  readonly all: readonly EnemyRuntime[];
  private readonly dummy: EnemyRuntime;
  private readonly rng = new Rng(9907);
  private readonly assets: AssetLoader;
  private readonly scene: THREE.Object3D;
  private readonly city: CityWorldHandle;
  private readonly vfx: VfxManager;
  private readonly combat: CombatSystem;
  private readonly hooks: EnemyHooks;
  private lodGeometries: THREE.BufferGeometry[][] = [];
  private lodBounds: Float32Array[] = [];
  private initialized = false;

  constructor(options: {
    assets: AssetLoader;
    scene: THREE.Object3D;
    city: CityWorldHandle;
    vfx: VfxManager;
    combat: CombatSystem;
    hooks: EnemyHooks;
  }) {
    this.assets = options.assets;
    this.scene = options.scene;
    this.city = options.city;
    this.vfx = options.vfx;
    this.combat = options.combat;
    this.hooks = options.hooks;
    for (let i = 0; i < MAX_ENEMIES; i++) this.enemies.push(new EnemyRuntime(100 + i));
    this.dummy = new EnemyRuntime(200);
    this.dummy.dummy = true;
    this.dummy.targetKind = 'dummy';
    this.all = [...this.enemies, this.dummy];
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const auraGeo = this.assets.trackGenerated(new THREE.SphereGeometry(0.85, 10, 8));
    const auraMat = this.assets.trackGenerated(
      new THREE.MeshBasicMaterial({
        color: 0x36f0d0,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    for (const enemy of this.all) {
      const instance = await this.assets.instantiateCharacterClone('demon_scout');
      const rig = new AnimationRig(instance);
      instance.root.visible = false;
      this.scene.add(instance.root);
      enemy.instance = instance;
      enemy.rig = rig;
      enemy.root = instance.root;
      const aura = new THREE.Mesh(auraGeo, auraMat);
      aura.name = 'mind_control_aura';
      aura.position.y = 0.96;
      aura.scale.set(0.82, 1.12, 0.82);
      aura.visible = false;
      aura.frustumCulled = false;
      instance.root.add(aura);
      enemy.mindAura = aura;
    }
    await this.loadLodGeometries();
  }

  private nearestHostileScout(self: EnemyRuntime): EnemyRuntime | null {
    let best: EnemyRuntime | null = null;
    let bestDist = Infinity;
    for (const other of this.enemies) {
      if (other === self || !other.active || !other.alive || other.controlled) continue;
      const d = Math.hypot(other.pos.x - self.pos.x, other.pos.z - self.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return best;
  }

  /** Applies a lingering DoT (Makad Singh radiation aura, poison, etc.). */
  applyDotNear(x: number, z: number, radius: number, dps: number, duration: number): number {
    let affected = 0;
    for (const enemy of this.enemies) {
      if (!enemy.active || !enemy.alive) continue;
      if (Math.hypot(enemy.pos.x - x, enemy.pos.z - z) > radius + ENEMY_RADIUS) continue;
      enemy.dotDps = Math.max(enemy.dotDps, dps);
      enemy.dotTimer = Math.max(enemy.dotTimer, duration);
      affected += 1;
    }
    return affected;
  }

  /** Staggers nearby scouts (perfect parry shockwave, boss slams, etc.). */
  staggerNear(x: number, z: number, radius: number, stun: number): number {
    let affected = 0;
    for (const enemy of this.enemies) {
      if (!enemy.active || !enemy.alive) continue;
      if (Math.hypot(enemy.pos.x - x, enemy.pos.z - z) > radius + ENEMY_RADIUS) continue;
      enemy.state = 'recover';
      enemy.timer = 0.32;
      enemy.rig?.play('HitReact', 0.055, true, 1, 0.34);
      enemy.stunTimer = Math.max(enemy.stunTimer, stun);
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.5);
      affected += 1;
    }
    return affected;
  }

  get controlledCount(): number {
    let n = 0;
    for (const enemy of this.enemies) if (enemy.active && enemy.alive && enemy.controlled) n += 1;
    return n;
  }

  private async loadLodGeometries(): Promise<void> {
    const entry = ASSETS.demon_scout;
    if (!entry.lods.length) return;
    const base = await this.assets.load('demon_scout');
    const baseMesh = findSkinnedMesh(base.scene);
    if (!baseMesh) return;
    const levels: THREE.BufferGeometry[] = [baseMesh.geometry];
    const bounds: Float32Array[] = [];
    for (const lod of entry.lods) {
      const gltf = await this.assets.loadByPath(lod.path);
      const mesh = findSkinnedMesh(gltf.scene);
      if (mesh) {
        this.assets.trackGenerated(mesh.geometry);
        levels.push(mesh.geometry);
        bounds.push(new Float32Array(2));
      }
    }
    this.lodGeometries = [levels];
    void bounds;
    this.lodBounds = [];
  }

  private applyLod(enemy: EnemyRuntime, cameraPos: THREE.Vector3): void {
    if (!this.lodGeometries.length || !enemy.instance) return;
    const dist = Math.hypot(
      enemy.pos.x - cameraPos.x,
      enemy.pos.y - cameraPos.y,
      enemy.pos.z - cameraPos.z,
    );
    const targetLevel = lodLevelForDistance(
      dist,
      this.lodGeometries[0].length > 1,
      this.lodGeometries[0].length > 2,
    );
    if (targetLevel === enemy.lodLevel) return;
    enemy.lodLevel = targetLevel;
    const geometry = this.lodGeometries[0][targetLevel];
    if (!geometry) return;
    for (const mesh of enemy.instance.meshes) {
      const skinned = mesh as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh && skinned.geometry.attributes.skinIndex) {
        skinned.geometry = geometry;
      }
    }
  }

  private acquireSlot(): EnemyRuntime | null {
    for (const enemy of this.enemies) {
      if (!enemy.active) return enemy;
    }
    return null;
  }

  spawn(x: number, z: number): EnemyRuntime | null {
    const enemy = this.acquireSlot();
    if (!enemy || !enemy.instance || !enemy.rig) return null;
    enemy.active = true;
    enemy.alive = true;
    enemy.dummy = false;
    enemy.hp = ENEMY_HP;
    enemy.maxHp = ENEMY_HP;
    enemy.state = 'patrol';
    enemy.timer = 0;
    enemy.staggerTimer = 0;
    enemy.stunTimer = 0;
    enemy.dotTimer = 0;
    enemy.dotDps = 0;
    enemy.deadTimer = 0;
    enemy.controlled = false;
    enemy.controlledTimer = 0;
    enemy.airborneVelY = 0;
    if (enemy.mindAura) enemy.mindAura.visible = false;
    enemy.knockVel.set(0, 0, 0);
    enemy.pos.set(x, 0, z);
    enemy.prevPos.set(x, 0, z);
    enemy.anchor.set(x, 0, z);
    enemy.orbitAngle = this.rng.range(0, Math.PI * 2);
    enemy.yaw = Math.PI;
    enemy.prevYaw = Math.PI;
    enemy.lodLevel = -1;
    enemy.instance.root.visible = true;
    enemy.instance.root.scale.setScalar(1);
    enemy.instance.root.position.set(x, 0, z);
    enemy.rig.stopAll();
    enemy.rig.play('Idle', 0.01);
    return enemy;
  }

  spawnMany(count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.city.spawnPoints[i % this.city.spawnPoints.length];
      this.spawn(p.x + (i % 2 === 0 ? 0.8 : -0.8) * Math.floor(i / 2), p.z + (i % 3) * 0.6);
      if (i >= MAX_ENEMIES - 1) break;
    }
  }

  spawnDummy(x: number, z: number): void {
    const d = this.dummy;
    if (!d.instance || !d.rig) return;
    d.active = true;
    d.alive = true;
    d.dummy = true;
    d.hp = DUMMY_HP;
    d.maxHp = DUMMY_HP;
    d.state = 'dummy';
    d.deadTimer = 0;
    d.staggerTimer = 0;
    d.stunTimer = 0;
    d.dotTimer = d.dotDps = 0;
    d.timer = 0;
    d.knockVel.set(0, 0, 0);
    d.airborneVelY = 0;
    d.pos.set(x, 0, z);
    d.prevPos.set(x, 0, z);
    d.yaw = Math.PI;
    d.prevYaw = Math.PI;
    d.instance.root.visible = true;
    d.instance.root.scale.setScalar(1);
    d.instance.root.position.set(x, 0, z);
    d.rig.stopAll();
    d.rig.play('Idle', 0.01);
  }

  clear(includeDummy = false): void {
    for (const enemy of this.enemies) {
      enemy.active = false;
      enemy.alive = false;
      enemy.state = 'inactive';
      enemy.controlled = false;
      enemy.controlledTimer = 0;
      enemy.airborneVelY = 0;
      if (enemy.mindAura) enemy.mindAura.visible = false;
      if (enemy.root) enemy.root.visible = false;
      if (enemy.rig) enemy.rig.stopAll();
    }
    if (includeDummy) {
      this.dummy.active = false;
      this.dummy.alive = false;
      this.dummy.state = 'inactive';
      this.dummy.controlled = false;
      this.dummy.controlledTimer = 0;
      this.dummy.airborneVelY = 0;
      if (this.dummy.root) this.dummy.root.visible = false;
      if (this.dummy.rig) this.dummy.rig.stopAll();
    }
  }

  appendTargets(out: Damageable[]): void {
    for (const enemy of this.enemies) {
      if (enemy.active && enemy.alive) out.push(enemy);
    }
    if (this.dummy.active && this.dummy.alive) out.push(this.dummy);
  }

  get aliveCount(): number {
    let n = 0;
    for (const enemy of this.enemies) if (enemy.active && enemy.alive) n += 1;
    return n;
  }

  getDummyRadar(): { x: number; z: number; alive: boolean } | null {
    if (!this.dummy.active) return null;
    return { x: this.dummy.pos.x, z: this.dummy.pos.z, alive: this.dummy.alive };
  }

  fixedUpdate(dt: number, playerPos: THREE.Vector3, playerAlive: boolean): void {
    for (const enemy of this.enemies) this.updateOne(enemy, dt, playerPos, playerAlive);
    this.updateOne(this.dummy, dt, playerPos, playerAlive);
  }

  private updateOne(enemy: EnemyRuntime, dt: number, playerPos: THREE.Vector3, playerAlive: boolean): void {
    if (!enemy.active || !enemy.root || !enemy.rig) return;
    enemy.prevPos.copy(enemy.pos);
    enemy.prevYaw = enemy.yaw;

    if (enemy.state === 'dead') {
      enemy.deadTimer += dt;
      const t = clamp(enemy.deadTimer / 1.15, 0, 1);
      enemy.root.scale.setScalar(Math.max(0.001, 1 - t));
      enemy.root.position.y = -t * 0.7;
      enemy.rig.update(dt);
      if (enemy.dummy) {
        if (enemy.deadTimer > 1.5) {
          enemy.alive = true;
          enemy.hp = enemy.maxHp;
          enemy.dotTimer = enemy.dotDps = enemy.airborneVelY = 0;
          enemy.stunTimer = enemy.staggerTimer = 0;
          enemy.knockVel.set(0, 0, 0);
          enemy.state = 'dummy';
          enemy.deadTimer = 0;
          enemy.root.visible = true;
          enemy.root.scale.setScalar(1);
          enemy.root.position.set(enemy.pos.x, 0, enemy.pos.z);
          enemy.pos.y = 0;
          enemy.prevPos.copy(enemy.pos);
          enemy.rig.play('Idle', 0.2);
          this.vfx.spawnShockwave(enemy.pos, 0x5fd8ff, 2.2, 0.45, 0, 0.3);
          this.vfx.spawnFlash(enemy.pos, 0x5fd8ff, 0.4, 1.6, 0.25);
        }
      } else if (enemy.deadTimer > 1.2) {
        enemy.active = false;
        enemy.state = 'inactive';
        enemy.root.visible = false;
      }
      return;
    }

    if (!enemy.alive) return;

    // Air juggling: launched scouts hang in the air and fall back under gravity.
    if (enemy.pos.y > 0 || enemy.airborneVelY !== 0) {
      enemy.pos.y += enemy.airborneVelY * dt;
      enemy.airborneVelY -= 22 * dt;
      if (enemy.pos.y <= 0) {
        enemy.pos.y = 0;
        enemy.airborneVelY = 0;
      }
    }

    if (enemy.dotTimer > 0) {
      const tick = enemy.dotDps * Math.min(dt, enemy.dotTimer);
      enemy.dotTimer = Math.max(0, enemy.dotTimer - dt);
      if (enemy.dotTimer === 0) enemy.dotDps = 0;
      if (tick >= enemy.hp) {
        const result = enemy.takeDamage(tick, 'fire', { knockbackX: 0, knockbackZ: 0, stun: 0, crit: false, heavy: false });
        if (result.killed) {
          this.hooks.onEnemyKilled(enemy);
          this.hooks.onSound('defeat', 0.5);
        }
        return;
      }
      enemy.hp -= tick;
    }

    // Mind-control expiry (Mayur HypnoDance).
    if (enemy.controlled) {
      enemy.controlledTimer -= dt;
      if (enemy.controlledTimer <= 0) {
        enemy.controlled = false;
        enemy.controlledTimer = 0;
        enemy.state = 'chase';
        if (enemy.mindAura) enemy.mindAura.visible = false;
      }
    }

    const dx = playerPos.x - enemy.pos.x;
    const dz = playerPos.z - enemy.pos.z;
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.01 ? dx / dist : 0;
    const dirZ = dist > 0.01 ? dz / dist : 1;

    if (enemy.dummy) {
      enemy.yaw = dampAngle(enemy.yaw, Math.atan2(dirX, dirZ), 4, dt);
      if (enemy.rig.update(dt)) enemy.rig.play('Idle', 0.12);
      enemy.root.rotation.y = enemy.yaw;
      enemy.root.position.set(enemy.pos.x, enemy.pos.y, enemy.pos.z);
      return;
    }

    if (enemy.stunTimer > 0) {
      enemy.stunTimer -= dt;
      enemy.staggerTimer = Math.max(0, enemy.staggerTimer - dt);
      enemy.knockVel.multiplyScalar(Math.max(0, 1 - 5 * dt));
      enemy.pos.addScaledVector(enemy.knockVel, dt);
      enemy.rig.update(dt);
      enemy.root.position.set(enemy.pos.x, enemy.pos.y, enemy.pos.z);
      return;
    }

    if (enemy.staggerTimer > 0) {
      enemy.staggerTimer -= dt;
      enemy.pos.x += enemy.knockVel.x * dt;
      enemy.pos.z += enemy.knockVel.z * dt;
      enemy.knockVel.multiplyScalar(Math.max(0, 1 - 6.5 * dt));
      enemy.rig.update(dt);
      this.keepInArena(enemy);
      this.applyTransform(enemy);
      return;
    }

    if (enemy.controlled) {
      const hostile = this.nearestHostileScout(enemy);
      if (hostile) {
        this.updateControlled(enemy, dt, hostile);
        return;
      }
      // No hostile scout left: hold position under mind control.
      enemy.rig.update(dt);
      this.keepInArena(enemy);
      this.applyTransform(enemy);
      return;
    }

    switch (enemy.state) {
      case 'patrol': {
        enemy.orbitAngle += dt * 0.55;
        const tx = enemy.anchor.x + Math.cos(enemy.orbitAngle) * 1.9;
        const tz = enemy.anchor.z + Math.sin(enemy.orbitAngle) * 1.9;
        const mdx = tx - enemy.pos.x;
        const mdz = tz - enemy.pos.z;
        const md = Math.hypot(mdx, mdz);
        if (md > 0.15) {
          enemy.pos.x += (mdx / md) * 1.5 * dt;
          enemy.pos.z += (mdz / md) * 1.5 * dt;
          enemy.yaw = dampAngle(enemy.yaw, Math.atan2(mdx, mdz), 8, dt);
        }
        enemy.rig.play('Run', 0.25, false, 0.65);
        if (playerAlive && dist < 17) enemy.state = 'chase';
        break;
      }
      case 'chase': {
        enemy.pos.x += dirX * 4.2 * dt;
        enemy.pos.z += dirZ * 4.2 * dt;
        enemy.yaw = dampAngle(enemy.yaw, Math.atan2(dirX, dirZ), 9, dt);
        enemy.rig.play('Run', 0.2, false, 1.05);
        if (playerAlive && dist < 2.3) {
          enemy.state = 'telegraph';
          enemy.timer = 0.72;
          enemy.rig.play('Attack1', 0.12, true, 1, 0.72);
          this.vfx.spawnTelegraph(enemy.pos, STRIKE_RADIUS, 0.72, 0xff4f6d);
        } else if (!playerAlive || dist > 24) {
          enemy.state = 'patrol';
        }
        break;
      }
      case 'telegraph': {
        enemy.timer -= dt;
        enemy.yaw = dampAngle(enemy.yaw, Math.atan2(dirX, dirZ), 11, dt);
        if (enemy.timer <= 0) {
          enemy.state = 'strike';
          enemy.timer = 0.2;
          enemy.rig.play('Attack2', 0.08, true, 1, 0.35);
          if (playerAlive && Math.abs(playerPos.y - enemy.pos.y) < 1.45) {
            this.combat.damagePlayerInRadius(enemy.pos, STRIKE_RADIUS, STRIKE_DAMAGE, 'shadow', 6, 0xff4f6d);
          }
          this.hooks.onSound('swing', 0.5);
        }
        break;
      }
      case 'strike':
      case 'recover': {
        enemy.timer -= dt;
        if (enemy.timer <= 0) enemy.state = 'chase';
        break;
      }
      default:
        enemy.state = 'chase';
        break;
    }

    // Soft separation between squad members.
    for (const other of this.enemies) {
      if (other === enemy || !other.active || !other.alive) continue;
      const ox = enemy.pos.x - other.pos.x;
      const oz = enemy.pos.z - other.pos.z;
      const od = Math.hypot(ox, oz);
      if (od > 0.01 && od < 1.15) {
        const push = ((1.15 - od) / od) * 0.5;
        enemy.pos.x += ox * push;
        enemy.pos.z += oz * push;
      }
    }

    enemy.rig.update(dt);
    this.keepInArena(enemy);
    this.applyTransform(enemy);
  }

  /** Mind-controlled scout AI: hunts and strikes other demon scouts. */
  private updateControlled(enemy: EnemyRuntime, dt: number, hostile: EnemyRuntime): void {
    if (!enemy.rig) return;
    const dx = hostile.pos.x - enemy.pos.x;
    const dz = hostile.pos.z - enemy.pos.z;
    const dist = Math.hypot(dx, dz) || 0.01;
    const dirX = dx / dist;
    const dirZ = dz / dist;
    enemy.yaw = dampAngle(enemy.yaw, Math.atan2(dirX, dirZ), 9, dt);
    if (enemy.state === 'telegraph') {
      enemy.timer -= dt;
      if (enemy.timer <= 0) {
        enemy.state = 'recover';
        enemy.timer = 0.5;
        this.vfx.spawnShockwave(enemy.pos, 0x36f0d0, 2.3, 0.35, 0, 0.3);
        this.vfx.spawnParticles(enemy.pos, 0x36f0d0, 10, 5, 0.4, 0.8);
        hostile.takeDamage(24, 'shadow', {
          knockbackX: dirX * 6,
          knockbackZ: dirZ * 6,
          stun: 0.6,
          crit: false,
          heavy: false,
        });
        this.vfx.spawnImpact(new THREE.Vector3(hostile.pos.x, hostile.pos.y, hostile.pos.z), 0x36f0d0, false);
        this.hooks.onSound('hit', 0.6);
      }
    } else if (enemy.state === 'recover') {
      enemy.timer -= dt;
      if (enemy.timer <= 0) enemy.state = 'idle';
      enemy.rig.play('Idle', 0.2);
    } else if (dist > 2.1) {
      enemy.state = 'chase';
      enemy.pos.x += dirX * 5.2 * dt;
      enemy.pos.z += dirZ * 5.2 * dt;
      enemy.rig.play('Run', 0.2, false, 1.15);
    } else {
      enemy.state = 'telegraph';
      enemy.timer = 0.5;
      enemy.rig.play('Attack1', 0.1, true, 1, 0.5);
      this.vfx.spawnTelegraph(enemy.pos, 2.4, 0.5, 0x36f0d0);
    }
    enemy.rig.update(dt);
    this.keepInArena(enemy);
    this.applyTransform(enemy);
  }

  private keepInArena(enemy: EnemyRuntime): void {
    const maxR = this.city.arenaRadius - 1.2;
    const r = Math.hypot(enemy.pos.x, enemy.pos.z);
    if (r > maxR) {
      const k = maxR / r;
      enemy.pos.x *= k;
      enemy.pos.z *= k;
    }
    if (enemy.pos.y < 0) enemy.pos.y = 0;
  }

  private applyTransform(enemy: EnemyRuntime): void {
    if (!enemy.root) return;
    enemy.root.position.set(enemy.pos.x, enemy.pos.y, enemy.pos.z);
    enemy.root.rotation.set(0, enemy.yaw, 0);
  }

  syncRender(alpha: number, cameraPos: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    const a = clamp(alpha, 0, 1);
    for (const enemy of this.all) {
      if (!enemy.active || !enemy.root) continue;
      enemy.root.position.set(
        enemy.prevPos.x + (enemy.pos.x - enemy.prevPos.x) * a,
        enemy.root.position.y,
        enemy.prevPos.z + (enemy.pos.z - enemy.prevPos.z) * a,
      );
      let dyaw = enemy.yaw - enemy.prevYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      enemy.root.rotation.y = enemy.prevYaw + dyaw * a;
      if (!enemy.dummy && enemy.alive) this.applyLod(enemy, cameraPos);
    }
    void camera;
  }

  getStates(): { id: number; state: string; hp: number; alive: boolean; x: number; z: number; controlled: boolean; airborne: boolean }[] {
    const out: { id: number; state: string; hp: number; alive: boolean; x: number; z: number; controlled: boolean; airborne: boolean }[] = [];
    for (const enemy of this.all) {
      if (!enemy.active) continue;
      out.push({
        id: enemy.targetId,
        state: enemy.state,
        hp: Math.round(enemy.hp),
        alive: enemy.alive,
        x: Number(enemy.pos.x.toFixed(2)),
        z: Number(enemy.pos.z.toFixed(2)),
        controlled: enemy.controlled,
        airborne: enemy.pos.y > 0.3,
      });
    }
    return out;
  }

  get dungeonWeaknessMultiplier(): number {
    return WEAKNESS_MULTIPLIER;
  }
}

function findSkinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((obj) => {
    const candidate = obj as THREE.Object3D & { isSkinnedMesh?: boolean; geometry?: THREE.BufferGeometry };
    if (!found && candidate.isSkinnedMesh && candidate.geometry) found = obj as THREE.SkinnedMesh;
  });
  return found;
}
